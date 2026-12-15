// The teacher's curriculum screen: browse, run an activity, mark progress, and edit.
import { h, type Child } from "../ui/dom.ts";
import { burst } from "../ui/fx.ts";
import * as M from "../models.ts";
import { createLlmRegistry } from "../ai/llm.ts";
import { builtinSubjects, preK } from "./builtin.ts";
import { setCurriculum } from "./placement.ts";
import { areaForecast } from "./forecast-view.ts";
import { extractSubject, replaceSubject, subjectsIn, subjectStart } from "./subjects.ts";
import {
  addArea, curriculaOf, curriculumFor, hasActivity, emptyCurriculum, makesLoop, finish, mark, newActivity, parseCurriculum, places, removeSkill,
  bandKey, bandOf, bandsOf, bandTitle, LEVEL_LIST, LEVEL_SHORT, LEVEL_TITLE, safeColor, saveSkill, statusOf,
  type BlockDoc, type CourseDoc, type CurriculumDoc, type Kid, type Level, type SkillPlace, type Status,
} from "./model.ts";
import { approxAge, EARLY_LEVELS, SCHOOL_LEVELS, type Band } from "./levels.ts";
import { actions, currentKid, currentModalKey, download, fail, field, modal, pickJson, state, store, toast } from "./ui.ts";
import { href, linkClick, navigate, withSkill } from "./router.ts";

export const llm = createLlmRegistry({ storage: localStorage });

function save(doc: CurriculumDoc): void {
  try { store.saveCurriculum(doc); } catch (e) { fail(e); }
  state.render();
}

function editorRoute(curriculumId?: string, areaId?: string) {
  return {
    screen: "editor" as const,
    ...(state.trackKidId ? { kidId: state.trackKidId } : {}),
    ...(curriculumId ? { curriculumId } : {}),
    ...(curriculumId && areaId ? { areaId } : {}),
  };
}

function show(doc: CurriculumDoc): void {
  state.curriculumId = doc.id;
  state.areaId = "";
  navigate(editorRoute(doc.id), { scroll: false });
}

// ---- Running a skill ----

export function openSkill(docId: string, skillId: string, kidId: string): void {
  const r = state.route;
  const needDoc = !(r.screen === "editor" && r.curriculumId === docId);
  navigate(withSkill(r, skillId, needDoc ? docId : undefined, kidId || undefined), { scroll: false });
}

export function showSkillModal(docId: string, skillId: string, kidId: string): void {
  const data = store.data();
  const doc = (docId ? data.curriculums.find((c) => c.id === docId) : undefined)
    ?? data.curriculums.find((c) => c.skills.some((s) => s.id === skillId));
  const place = doc && places(doc).find((p) => p.skill.id === skillId);
  if (!doc || !place) return;
  const key = `skill:${doc.id}:${skillId}:${kidId}`;
  if (currentModalKey() === key) return;
  const kid = data.kids.find((k) => k.id === kidId) ?? null;
  const { skill, lesson, course } = place;
  const byId = new Map(doc.skills.map((s) => [s.id, s]));
  const clearSkillParam = () => {
    if ("skillId" in state.route && state.route.skillId) {
      navigate(withSkill(state.route, undefined), { replace: true, scroll: false });
    }
  };

  modal(`${skill.icon} ${skill.title}`, (body, close) => {
    body.append(h("div", { class: "muted" }, `${course.icon} ${course.title} · ${bandTitle(place)}`));
    const needs = skill.requires.map((r) => byId.get(r)).filter((s) => !!s);
    if (needs.length) {
      body.append(h("div", { class: "muted" }, "Builds on: " + needs.map((s) => (kid && statusOf(kid, s.id) === "mastered" ? "✓ " : "") + s.title).join(" · ")));
    }
    for (const block of lesson.blocks) body.append(activityCard(block));
    if (!lesson.blocks.length) body.append(h("div", { class: "empty" }, "🚧 Coming soon. Add your own activity with Edit."));

    if (kid) {
      const current = statusOf(kid, skill.id);
      const set = (status: Status | null, e: Event) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        mark(kid, skill.id, status);
        try { store.saveKid(kid); } catch (err) { return fail(err); }
        if (status === "mastered") burst(r.left + r.width / 2, r.top);
        close();
        state.render();
        toast(status === "mastered" ? `⭐ ${kid.name} has got it` : status ? "Marked as practicing" : "Cleared");
      };
      body.append(h("div", { class: "mark-row" },
        h("span", { class: "muted" }, `For ${kid.name}:`),
        h("button", { class: "btn ghost" + (current === "practicing" ? " picked" : ""), onclick: (e: Event) => set("practicing", e) }, "◐ Practicing"),
        h("button", { class: "btn" + (current === "mastered" ? " picked" : ""), onclick: (e: Event) => set("mastered", e) }, "⭐ They've got it"),
        h("button", { class: "btn ghost", onclick: () => {
          finish(kid, place);
          try { store.saveKid(kid); } catch (err) { return fail(err); }
          close();
          state.render();
          toast("Counted for today");
        } }, "✓ Did it today"),
        current ? h("button", { class: "btn ghost sm", onclick: (e: Event) => set(null, e) }, "Clear") : null,
      ));
    }
    body.append(actions(
      h("button", { class: "btn ghost", onclick: () => editSkill(doc, place, undefined, undefined, clearSkillParam) }, "✎ Edit"),
      h("button", { class: "btn ghost", onclick: close }, "Close"),
    ));
  }, { key, onClose: clearSkillParam });
}

function activityCard(block: BlockDoc) {
  if (block.type !== "offlineTask") return h("div", { class: "activity muted" }, `This "${block.type}" part is coming soon. It is kept as it is.`);
  const d = block.data;
  return h("div", { class: "activity" },
    h("p", { class: "how" }, d.instructions),
    d.materials ? h("p", null, h("b", null, "Gather: "), String(d.materials)) : null,
    d.checklist.length ? h("div", null, h("b", null, "They've got it when:"), h("ul", null, d.checklist.map((c: string) => h("li", null, c)))) : null,
  );
}

// ---- Editing a skill ----

/** The ladder as a pick list, grouped so sixteen levels stay easy to scroll on a phone. */
function levelOptions(): HTMLElement[] {
  const group = (label: string, ids: Level[]) => h("optgroup", { label }, ids.map((id) => h("option", { value: id }, LEVEL_TITLE[id])));
  return [
    group("Before school (by age)", EARLY_LEVELS),
    group("School", SCHOOL_LEVELS),
    group("After school", ["undergrad", "grad", "phd"]),
  ];
}

function editSkill(doc: CurriculumDoc, place: SkillPlace | null, courseId?: string, band: Band = { level: "age3", step: 0 }, onClose?: () => void): void {
  if (!doc.courses.length) return toast("Add an area first");
  const skill = place?.skill;
  const blocks: BlockDoc[] = structuredClone(place?.lesson.blocks ?? [newActivity()]);
  const requires = new Set(skill?.requires ?? []);

  modal(skill ? "Edit skill" : "New skill", (body, close) => {
    const title = h("input", { value: skill?.title ?? "", maxlength: 120, placeholder: "e.g. Knows left and right" });
    const icon = h("input", { value: skill?.icon ?? "⭐", maxlength: 8, class: "icon-input" });
    const area = h("select", { value: place?.course.id ?? courseId ?? doc.courses[0].id }, doc.courses.map((c) => h("option", { value: c.id }, c.title)));
    const level = h("select", { value: place?.level ?? band.level }, levelOptions());
    // A step only comes from a file that uses them; it is kept while the skill stays on its level.
    const chosen = (): Band => ({ level: level.value as Level, step: level.value === place?.level ? place.step : level.value === band.level ? band.step : 0 });

    const list = h("div", { class: "editor-blocks" });
    const draw = () => list.replaceChildren(...blocks.map((b, i) => {
      if (b.type !== "offlineTask") return activityCard(b);
      const how = h("textarea", { value: b.data.instructions, rows: 4, oninput: () => { b.data.instructions = how.value; } });
      const gather = h("input", { value: b.data.materials ?? "", oninput: () => { b.data.materials = gather.value; } });
      const got = h("textarea", { value: b.data.checklist.join("\n"), rows: 3, oninput: () => { b.data.checklist = got.value.split("\n").map((x) => x.trim()).filter(Boolean); } });
      return h("fieldset", { class: "activity" },
        h("legend", null, `Activity ${i + 1}`),
        field("What to do together", how),
        field("What to gather", gather),
        field("They've got it when (one per line)", got),
        h("button", { class: "btn danger sm", onclick: () => { blocks.splice(i, 1); draw(); } }, "Remove activity"),
      );
    }));
    draw();

    const ask = h("button", { class: "btn ghost", onclick: async () => {
      const name = title.value.trim();
      if (!name) return toast("Give the skill a title first");
      ask.disabled = true;
      ask.textContent = "✨ Thinking…";
      try {
        const course = doc.courses.find((c) => c.id === area.value)!;
        // No child's name or details are sent, only an approximate age.
        const draft = await llm.personalize({
          person: M.createPerson({ name: "the child", ageYears: approxAge(chosen()) }),
          subject: { id: course.id, name: course.title, color: course.color, description: course.summary, nodes: [] },
          node: { id: skill?.id ?? "new", title: name, description: blocks.map((b) => b.data?.instructions ?? "").join("\n"), prerequisites: [], branch: "", publicFloor: null },
          prompt: `Suggest one new, short, playful activity for this ${bandTitle(chosen())} skill, done with a parent at home with everyday things. Different from the description given. Add a safety note if anything could choke, cut or drown.`,
        });
        blocks.push(newActivity({
          instructions: draft.activities.join("\n") || draft.notes,
          materials: draft.materials.join(", "),
          checklist: draft.assessment ? [draft.assessment] : [],
        }));
        draw();
        toast("Added a suggestion. Check it before saving.");
      } catch (e) { fail(e); }
      ask.disabled = false;
      ask.textContent = "✨ Suggest an activity";
    } }, "✨ Suggest an activity");

    const needs = h("div", { class: "check-list" }, places(doc)
      .filter((p) => p.skill.id !== skill?.id && !(skill && makesLoop(doc, skill.id, p.skill.id)))
      .map((p) => {
        const box = h("input", { type: "checkbox", checked: requires.has(p.skill.id), onchange: () => { box.checked ? requires.add(p.skill.id) : requires.delete(p.skill.id); } });
        return h("label", null, box, `${p.course.icon} ${p.skill.title}`);
      }));

    body.append(
      field("Title", title),
      field("Picture (emoji)", icon),
      field("Area", area),
      field("Level", level),
      list,
      actions(h("button", { class: "btn ghost", onclick: () => { blocks.push(newActivity()); draw(); } }, "+ Activity"), ask),
      h("details", null, h("summary", null, "Builds on other skills"), needs),
      actions(
        h("button", { class: "btn", onclick: () => {
          if (!title.value.trim()) { title.focus(); return toast("Give the skill a title"); }
          saveSkill(doc, skill?.id ?? null, {
            title: title.value.trim(), icon: icon.value.trim() || "⭐", requires: [...requires],
            courseId: area.value, level: chosen().level, step: chosen().step || undefined,
            blocks: blocks.filter((b) => b.type !== "offlineTask" || b.data.instructions.trim()),
          });
          close();
          save(doc);
          toast("Saved");
        } }, "Save"),
        h("button", { class: "btn ghost", onclick: close }, "Cancel"),
        skill ? h("button", { class: "btn danger", onclick: () => {
          if (!confirm(`Delete "${skill.title}" from this curriculum?`)) return;
          removeSkill(doc, skill.id);
          close();
          save(doc);
        } }, "Delete skill") : null,
      ),
    );
  }, { onClose });
}

// ---- Curriculum files ----

/**
 * The subjects in a curriculum: take one out as a file, put a subject file in (replacing that
 * subject), or bring in the built-in version. A subject can offer several curricula (such as
 * Math (traditional) and Math (integrated)); each child follows one, picked here or in Placement.
 */
function subjectsModal(doc: CurriculumDoc): void {
  modal("Subjects", (body, close) => {
    const list = subjectsIn(doc);
    const builtin = builtinSubjects();
    const kids = store.data().kids.filter((k) => k.curriculumId === doc.id);
    const useBuiltin = (incoming: CurriculumDoc) => {
      const had = list.find((s) => s.slug === incoming.subject!.slug);
      if (!confirm(had ? "Replace " + had.title + " (" + had.skills + " skills) with the built-in " + incoming.subject!.title + " (" + incoming.skills.length + " skills)? Skills already marked keep their marks." : "Add the built-in " + incoming.subject!.title + " (" + incoming.skills.length + " skills)?")) return;
      const next = structuredClone(doc);
      replaceSubject(next, incoming);
      parseCurriculum(next);
      close();
      save(next);
      toast(incoming.subject!.title + " updated");
    };
    body.append(h("p", { class: "muted" }, "Each subject is a file of its own, and some offer more than one curriculum. Export one to share or edit it, or add a subject file to replace that subject here. Skills you already marked are kept when a file keeps their ids."));
    if (list.length) {
      body.append(h("div", { class: "subject-list" }, list.map((s) => {
        const options = curriculaOf(doc, s.slug);
        const fresh = builtin.find((b) => b.subject?.slug === s.slug);
        return h("div", null,
          h("div", { class: "subject-row" },
            h("span", null, h("b", null, s.title), h("span", { class: "muted" }, " · " + s.skills + " skills" + (options.length > 1 ? " · " + options.length + " curricula" : ""))),
            h("span", { class: "mark-row" },
              fresh ? h("button", { class: "btn sm ghost", title: "Replace with the built-in version", onclick: () => useBuiltin(fresh) }, "Use built-in") : null,
              h("button", { class: "btn sm ghost", onclick: () => download(s.slug + ".json", extractSubject(doc, s.slug)) }, "Export"))),
          options.length > 1 ? h("div", { class: "curricula" },
            options.map((c) => h("div", { class: "muted small" }, h("b", null, c.title + (c.default ? " (default)" : "")), " · " + c.summary)),
            kids.map((k) => {
              const sel = h("select", { "aria-label": k.name + "'s " + s.title + " curriculum", onchange: () => {
                const kid = store.data().kids.find((x) => x.id === k.id);
                if (!kid) return;
                setCurriculum(doc, kid, s.slug, sel.value);
                try { store.saveKid(kid); } catch (e) { return fail(e); }
                toast(kid.name + " now follows " + (options.find((c) => c.id === sel.value)?.title ?? s.title));
              } }, options.map((c) => h("option", { value: c.id }, c.title)));
              sel.value = curriculumFor(doc, k, s.slug)?.id ?? "";
              return h("label", { class: "pick-row" }, h("span", null, k.avatar + " " + k.name), sel);
            })) : null);
      })));
    } else {
      body.append(h("div", { class: "empty" }, "This curriculum has no subjects of its own. You can still add a subject file."));
    }
    const missing = builtin.filter((b) => b.subject && !list.some((s) => s.slug === b.subject!.slug));
    if (missing.length && list.length) body.append(h("div", { class: "mark-row" }, missing.map((b) => h("button", { class: "btn sm ghost", onclick: () => useBuiltin(b) }, "+ Built-in " + b.subject!.title))));
    body.append(actions(
      h("button", { class: "btn", onclick: () => pickJson((raw) => {
        const incoming = parseCurriculum(raw);
        const subject = incoming.subject;
        if (!subject) throw new Error("That file is not a subject file. Use Import to add it as its own curriculum.");
        const had = subjectsIn(doc).find((s) => s.slug === subject.slug);
        const msg = had
          ? "Replace " + had.title + " (" + had.skills + " skills) with \"" + subject.title + "\" from the file (" + incoming.skills.length + " skills)?"
          : "Add the subject \"" + subject.title + "\" (" + incoming.skills.length + " skills) to this curriculum?";
        if (!confirm(msg)) return;
        const next = structuredClone(doc);
        replaceSubject(next, incoming);
        parseCurriculum(next);
        close();
        save(next);
        toast("Subject updated");
      }) }, "Add or replace from a file…"),
      h("button", { class: "btn ghost", onclick: close }, "Close"),
    ));
  });
}

function nameModal(heading: string, label: string, start: string, done: (value: string) => void): void {
  modal(heading, (body, close) => {
    const input = h("input", { value: start, maxlength: 80 });
    body.append(field(label, input), actions(
      h("button", { class: "btn", onclick: () => { if (!input.value.trim()) return toast("Give it a name"); close(); done(input.value.trim()); } }, "OK"),
      h("button", { class: "btn ghost", onclick: close }, "Cancel"),
    ));
  });
}

function areaModal(doc: CurriculumDoc): void {
  modal("New area", (body, close) => {
    const title = h("input", { maxlength: 60, placeholder: "e.g. Spanish" });
    const icon = h("input", { value: "🌟", maxlength: 8 });
    const color = h("select", null, M.COLORS.map((c, i) => h("option", { value: c }, ["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Purple", "Pink", "Brown", "Gray"][i])));
    body.append(field("Name", title), field("Picture (emoji)", icon), field("Color", color), actions(
      h("button", { class: "btn", onclick: () => {
        if (!title.value.trim()) return toast("Give it a name");
        const created = addArea(doc, title.value.trim(), icon.value.trim() || "🌟", color.value);
        state.areaId = created.id;
        close();
        save(doc);
        navigate(editorRoute(doc.id, created.id), { replace: true, scroll: false });
      } }, "Add area"),
      h("button", { class: "btn ghost", onclick: close }, "Cancel"),
    ));
  });
}

/** Which weekdays an area has a lesson, whether it has an end, and what that means for the dates. */
function lessonDays(doc: CurriculumDoc, course: CourseDoc): Child {
  const days = course.days ?? [];
  const set = (next: number[]) => {
    if (next.length) course.days = next.sort();
    else delete course.days;
    save(doc);
  };
  const chip = (label: string, name: string, on: boolean, next: number[]) =>
    h("button", { class: "chip" + (on ? " on" : ""), "aria-label": name, "aria-pressed": String(on), onclick: () => set(next) }, label);
  const keeps = h("input", { type: "checkbox", checked: !!course.ongoing, onchange: () => {
    if (keeps.checked) course.ongoing = true;
    else delete course.ongoing;
    save(doc);
  } });
  // 2026-01-04 was a Sunday.
  const dayName = (n: number, weekday: "short" | "long") => new Date(2026, 0, 4 + n).toLocaleDateString(undefined, { weekday });
  return h("section", { class: "lesson-days" },
    h("h3", null, "Lesson days"),
    h("div", { class: "chips" },
      [0, 1, 2, 3, 4, 5, 6].map((n) => {
        // How many areas already have a lesson that day, this one included.
        const count = doc.courses.filter((c) => c.days?.includes(n)).length;
        return chip(`${dayName(n, "short")} (${count})`, `${dayName(n, "long")}, ${count} set`, days.includes(n), days.includes(n) ? days.filter((d) => d !== n) : [...days, n]);
      }),
      chip("Every day", "Every day", days.length === 7, days.length === 7 ? [] : [0, 1, 2, 3, 4, 5, 6])),
    h("p", { class: "muted" }, days.length
      ? `A ${course.title} lesson on each day picked.`
      : "No days picked: this area takes turns with the others."),
    h("label", { class: "ongoing" }, keeps, "Just keeps going, like staying active. No finish date."),
    areaForecast(doc, course),
  );
}

function add(doc: CurriculumDoc): void {
  try { store.saveCurriculum(doc); } catch (e) { return fail(e); }
  show(doc);
  toast(`Added "${doc.title}"`);
}

/** Which children are on this curriculum. They share it, so an edit reaches all of them. */
function usedBy(doc: CurriculumDoc, kids: Kid[]): Child {
  if (!kids.length) return null;
  const move = (kid: Kid) => {
    if (!confirm(`Put ${kid.name} on "${doc.title}"? What they have learned is kept.`)) return;
    try { store.saveKid({ ...kid, curriculumId: doc.id }); } catch (e) { return fail(e); }
    state.render();
  };
  return h("div", { class: "used-by" },
    h("span", { class: "muted" }, "Used by"),
    kids.map((kid) => {
      const on = kid.curriculumId === doc.id;
      return h("button", { class: "chip" + (on ? " on" : ""), "aria-pressed": String(on), onclick: () => (on ? toast("To move them off, tap their name on the curriculum they should use") : move(kid)) },
        (on ? "✓ " : "+ ") + kid.name);
    }),
  );
}

function manageBar(doc: CurriculumDoc | null, all: CurriculumDoc[], kids: Kid[]): Child {
  const pick = h("select", { "aria-label": "Curriculum", value: doc?.id ?? "", onchange: () => { show(all.find((c) => c.id === pick.value)!); } },
    all.map((c) => h("option", { value: c.id }, c.title)));
  return h("section", { class: "card" },
    h("div", { class: "manage" },
      all.length ? pick : h("div", { class: "muted" }, "No curriculums yet."),
      h("button", { class: "btn sm ghost", onclick: () => nameModal("New curriculum", "Name", "", (name) => add(emptyCurriculum(name))) }, "+ New"),
      h("button", { class: "btn sm ghost", onclick: () => pickJson((raw) => {
        const incoming = parseCurriculum(raw);
        // Never overwrite one you already have.
        if (all.some((c) => c.id === incoming.id)) Object.assign(incoming, { id: M.uid(), title: incoming.title + " (imported)" });
        add(incoming);
      }) }, "Import"),
      h("button", { class: "btn sm ghost", onclick: () => add(all.some((c) => c.id === preK().id) ? { ...preK(), id: M.uid(), title: preK().title + " (fresh copy)" } : preK()) }, "Built-in curriculum"),
      doc ? h("button", { class: "btn sm ghost", onclick: () => nameModal("Duplicate", "Name of the copy", doc.title + " copy", (name) => add({ ...structuredClone(doc), id: M.uid(), title: name })) }, "Duplicate") : null,
      doc ? h("button", { class: "btn sm ghost", onclick: () => nameModal("Rename", "Name", doc.title, (name) => { doc.title = name; save(doc); }) }, "Rename") : null,
      doc ? h("button", { class: "btn sm ghost", onclick: () => subjectsModal(doc) }, "Subjects") : null,
      doc ? h("button", { class: "btn sm ghost", onclick: () => download(`${M.slugify(doc.title)}.curriculum.json`, doc) }, "Export") : null,
      doc ? h("button", { class: "btn sm danger", onclick: () => {
        const using = [
          ...kids.filter((k) => k.curriculumId === doc.id).map((k) => k.name),
          ...store.data().classrooms.filter((r) => r.curriculumId === doc.id).map((r) => r.name),
        ];
        if (using.length) return toast(`${using.join(", ")} still ${using.length === 1 ? "uses" : "use"} it. Change that under Children.`);
        if (!confirm(`Delete "${doc.title}" and all your edits to it?`)) return;
        store.deleteCurriculum(doc.id);
        state.curriculumId = "";
        state.areaId = "";
        navigate(editorRoute(), { replace: true });
      } }, "Delete") : null,
    ),
    doc ? usedBy(doc, kids) : null,
    doc?.generated && !doc.generated.reviewedByHuman
      ? h("div", { class: "banner" },
          "Written by AI and not yet reviewed by a person. Read an activity before you run it, and change anything that doesn't suit your child. ",
          h("button", { class: "btn sm ghost", onclick: () => { doc.generated!.reviewedByHuman = true; save(doc); } }, "I've reviewed it"))
      : null,
  );
}

// ---- The screen ----

export function curriculumView(): Child[] {
  const { curriculums, kids } = store.data();
  const doc = curriculums.find((c) => c.id === state.curriculumId) ?? curriculums[0] ?? null;
  if (doc) state.curriculumId = doc.id;
  const kid = currentKid();
  const out: Child[] = [manageBar(doc, curriculums, kids)];
  if (!doc) return out;

  const all = places(doc);
  const course = doc.courses.find((c) => c.id === state.areaId) ?? doc.courses[0] ?? null;
  const got = (list: SkillPlace[]) => list.filter((p) => statusOf(kid, p.skill.id) === "mastered").length;

  if (kid) out.push(h("p", { class: "muted" }, `⭐ ${kid.name} has ${got(all)} of ${all.length}`));

  const results = h("div", { class: "results", hidden: true });
  const columns = h("div", { class: "stages" });
  const chips = h("div", { class: "level-chips", role: "group", "aria-label": "Jump to a level" });
  const tile = (p: SkillPlace) => {
    const st = statusOf(kid, p.skill.id);
    return h("button", { class: "skill " + (st ?? ""), style: "--area:" + safeColor(p.course.color), onclick: () => openSkill(doc.id, p.skill.id, kid?.id ?? "") },
      h("span", { class: "skill-icon" }, p.skill.icon),
      h("span", { class: "skill-title" }, p.skill.title, hasActivity(p) ? null : h("small", { class: "muted" }, " · Coming soon")),
      h("span", { class: "skill-state", "aria-label": st === "mastered" ? "Got it" : st ? "Practicing" : "Not started" }, st === "mastered" ? "⭐" : st ? "◐" : ""),
    );
  };

  const areas = h("div", { class: "areas" },
    doc.courses.flatMap((c, i) => {
      const mine = all.filter((p) => p.course.id === c.id);
      const target = editorRoute(doc.id, c.id);
      const head = subjectStart(doc, i);
      return [head ? h("h3", { class: "subject-head" }, head) : null, h("a", { class: "area" + (c.id === course?.id ? " on" : ""), href: href(target), style: "--area:" + safeColor(c.color), onclick: linkClick(target, { scroll: false }) },
        h("span", { class: "area-icon" }, c.icon),
        h("span", null, c.title),
        h("span", { class: "per-week", title: "Scheduled lessons a week", "aria-label": `${c.days?.length ?? 0} scheduled a week` }, `(${c.days?.length ?? 0})`),
        h("span", { class: "muted" }, kid ? `${got(mine)}/${mine.length}` : String(mine.length)),
        kid && mine.length ? h("i", { style: `width:${(got(mine) / mine.length) * 100}%` }) : null,
      )];
    }),
    h("button", { class: "area add", onclick: () => areaModal(doc) }, "+ Area"),
  );
  const summary = course?.summary ? h("p", { class: "muted area-summary" }, course.summary) : null;
  const days = course ? lessonDays(doc, course) : null;
  const browse = [areas, summary, days, columns].filter((el): el is HTMLElement => !!el);

  const search = h("input", { type: "search", placeholder: `Search all ${all.length} skills…`, "aria-label": "Search skills", oninput: () => {
    const q = search.value.trim().toLowerCase();
    for (const el of browse) el.hidden = !!q;
    results.hidden = !q;
    results.replaceChildren(...(q ? all.filter((p) => `${p.skill.title} ${p.lesson.blocks.map((b) => `${b.data?.instructions ?? ""} ${b.data?.materials ?? ""}`).join(" ")}`.toLowerCase().includes(q)).map(tile) : []));
    if (q && !results.children.length) results.append(h("div", { class: "empty" }, "Nothing matches."));
  } });

  out.push(h("div", { class: "search" }, search), results, areas);

  if (course) {
    // Only the levels this area has skills on; a level with none is not shown.
    const mine = all.filter((p) => p.course.id === course.id);
    const sections = new Map<string, HTMLElement>();
    const bands = bandsOf(mine);
    for (const band of bands) {
      const section = h("section", { class: "stage" },
        h("h3", null, bandTitle(band)),
        mine.filter((p) => bandKey(bandOf(p)) === bandKey(band)).map(tile),
        h("button", { class: "skill add", onclick: () => editSkill(doc, null, course.id, band) }, "+ Skill"));
      sections.set(bandKey(band), section);
      columns.append(section);
    }
    if (!bands.length) columns.append(h("div", { class: "empty" }, "No skills in this area yet."));
    const levels = LEVEL_LIST.filter((l) => bands.some((b) => b.level === l));
    if (levels.length > 2) {
      chips.append(...levels.map((l) => h("button", { class: "chip", onclick: () => sections.get(bandKey(bands.find((b) => b.level === l)!))?.scrollIntoView({ behavior: "smooth", block: "start" }) }, LEVEL_SHORT[l])));
    }
    out.push(summary, days, levels.length > 2 ? chips : null, columns,
      h("button", { class: "btn ghost sm add-level", onclick: () => editSkill(doc, null, course.id, bands.at(-1) ?? { level: "age3", step: 0 }) }, "+ Skill at another level"));
  } else {
    out.push(h("div", { class: "empty" }, "This curriculum is empty. Add an area to begin."));
  }
  return out;
}
