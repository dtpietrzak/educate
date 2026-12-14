// The teacher's curriculum screen: browse, run an activity, mark progress, and edit.
import { h, type Child } from "../ui/dom.ts";
import { burst } from "../ui/fx.ts";
import * as M from "../models.ts";
import { createLlmRegistry } from "../ai/llm.ts";
import { preK } from "./prek.ts";
import {
  addArea, emptyCurriculum, makesLoop, mark, newActivity, parseCurriculum, places, removeSkill,
  safeColor, saveSkill, statusOf, STAGE_LIST, STAGE_TITLE,
  type BlockDoc, type CurriculumDoc, type Kid, type SkillPlace, type Stage, type Status,
} from "./model.ts";
import { actions, avatar, download, fail, field, modal, pickJson, state, store, toast } from "./ui.ts";

export const llm = createLlmRegistry({ storage: localStorage });

function save(doc: CurriculumDoc): void {
  try { store.saveCurriculum(doc); } catch (e) { fail(e); }
  state.render();
}

function show(doc: CurriculumDoc): void {
  state.curriculumId = doc.id;
  state.areaId = "";
}

// ---- Running a skill ----

export function openSkill(docId: string, skillId: string, kidId: string): void {
  const data = store.data();
  const doc = data.curriculums.find((c) => c.id === docId);
  const place = doc && places(doc).find((p) => p.skill.id === skillId);
  if (!doc || !place) return;
  const kid = data.kids.find((k) => k.id === kidId) ?? null;
  const { skill, lesson, course, stage } = place;
  const byId = new Map(doc.skills.map((s) => [s.id, s]));

  modal(`${skill.icon} ${skill.title}`, (body, close) => {
    body.append(h("div", { class: "muted" }, `${course.icon} ${course.title} · ${STAGE_TITLE[stage]}`));
    const needs = skill.requires.map((r) => byId.get(r)).filter((s) => !!s);
    if (needs.length) {
      body.append(h("div", { class: "muted" }, "Builds on: " + needs.map((s) => (kid && statusOf(kid, s.id) === "mastered" ? "✓ " : "") + s.title).join(" · ")));
    }
    for (const block of lesson.blocks) body.append(activityCard(block));
    if (!lesson.blocks.length) body.append(h("div", { class: "empty" }, "No activity yet. Add one with Edit."));

    if (kid) {
      const current = statusOf(kid, skill.id);
      const set = (status: Status | null, e: Event) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        mark(kid, skill.id, status);
        try { store.saveKid(kid); } catch (err) { return fail(err); }
        if (status === "mastered") burst(r.left + r.width / 2, r.top);
        close();
        state.render();
        toast(status === "mastered" ? `⭐ ${kid.name} has got it` : status ? "Marked as practising" : "Cleared");
      };
      body.append(h("div", { class: "mark-row" },
        h("span", { class: "muted" }, `For ${kid.name}:`),
        h("button", { class: "btn ghost" + (current === "practicing" ? " picked" : ""), onclick: (e: Event) => set("practicing", e) }, "◐ Practising"),
        h("button", { class: "btn" + (current === "mastered" ? " picked" : ""), onclick: (e: Event) => set("mastered", e) }, "⭐ They've got it"),
        current ? h("button", { class: "btn ghost sm", onclick: (e: Event) => set(null, e) }, "Clear") : null,
      ));
    }
    body.append(actions(
      h("button", { class: "btn ghost", onclick: () => editSkill(doc, place) }, "✎ Edit"),
      h("button", { class: "btn ghost", onclick: close }, "Close"),
    ));
  });
}

function activityCard(block: BlockDoc) {
  if (block.type !== "offlineTask") return h("div", { class: "activity muted" }, `This "${block.type}" part isn't supported yet. It is kept as it is.`);
  const d = block.data;
  return h("div", { class: "activity" },
    h("p", { class: "how" }, d.instructions),
    d.materials ? h("p", null, h("b", null, "Gather: "), String(d.materials)) : null,
    d.checklist.length ? h("div", null, h("b", null, "They've got it when:"), h("ul", null, d.checklist.map((c: string) => h("li", null, c)))) : null,
  );
}

// ---- Editing a skill ----

function editSkill(doc: CurriculumDoc, place: SkillPlace | null, courseId?: string, stage: Stage = 3): void {
  if (!doc.courses.length) return toast("Add an area first");
  const skill = place?.skill;
  const blocks: BlockDoc[] = structuredClone(place?.lesson.blocks ?? [newActivity()]);
  const requires = new Set(skill?.requires ?? []);

  modal(skill ? "Edit skill" : "New skill", (body, close) => {
    const title = h("input", { value: skill?.title ?? "", maxlength: 120, placeholder: "e.g. Knows left and right" });
    const icon = h("input", { value: skill?.icon ?? "⭐", maxlength: 8, class: "icon-input" });
    const area = h("select", { value: place?.course.id ?? courseId ?? doc.courses[0].id }, doc.courses.map((c) => h("option", { value: c.id }, c.title)));
    const age = h("select", { value: String(place?.stage ?? stage) }, STAGE_LIST.map((s) => h("option", { value: String(s) }, STAGE_TITLE[s])));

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
          person: M.createPerson({ name: "the child", ageYears: Number(age.value) }),
          subject: { id: course.id, name: course.title, color: course.color, description: course.summary, nodes: [] },
          node: { id: skill?.id ?? "new", title: name, description: blocks.map((b) => b.data?.instructions ?? "").join("\n"), prerequisites: [], branch: "", publicFloor: null },
          prompt: "Suggest one new, short, playful activity for this pre-kindergarten skill, done with a parent at home with everyday things. Different from the description given. Add a safety note if anything could choke, cut or drown.",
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
      h("div", { class: "pair" }, field("Picture (emoji)", icon), field("Age", age)),
      field("Area", area),
      list,
      actions(h("button", { class: "btn ghost", onclick: () => { blocks.push(newActivity()); draw(); } }, "+ Activity"), ask),
      h("details", null, h("summary", null, "Builds on other skills"), needs),
      actions(
        h("button", { class: "btn", onclick: () => {
          if (!title.value.trim()) { title.focus(); return toast("Give the skill a title"); }
          saveSkill(doc, skill?.id ?? null, {
            title: title.value.trim(), icon: icon.value.trim() || "⭐", requires: [...requires],
            courseId: area.value, stage: Number(age.value) as Stage,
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
  });
}

// ---- Curriculum files ----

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
    const color = h("select", null, M.COLORS.map((c, i) => h("option", { value: c }, ["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Purple", "Pink", "Brown", "Grey"][i])));
    body.append(field("Name", title), field("Picture (emoji)", icon), field("Colour", color), actions(
      h("button", { class: "btn", onclick: () => {
        if (!title.value.trim()) return toast("Give it a name");
        state.areaId = addArea(doc, title.value.trim(), icon.value.trim() || "🌟", color.value).id;
        close();
        save(doc);
      } }, "Add area"),
      h("button", { class: "btn ghost", onclick: close }, "Cancel"),
    ));
  });
}

function add(doc: CurriculumDoc): void {
  show(doc);
  save(doc);
  toast(`Added "${doc.title}"`);
}

function manageBar(doc: CurriculumDoc | null, all: CurriculumDoc[], kids: Kid[]): Child {
  const pick = h("select", { "aria-label": "Curriculum", value: doc?.id ?? "", onchange: () => { show(all.find((c) => c.id === pick.value)!); state.render(); } },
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
      h("button", { class: "btn sm ghost", onclick: () => add(all.some((c) => c.id === preK().id) ? { ...preK(), id: M.uid(), title: preK().title + " (fresh copy)" } : preK()) }, "Built-in Pre-K"),
      doc ? h("button", { class: "btn sm ghost", onclick: () => nameModal("Duplicate", "Name of the copy", doc.title + " copy", (name) => add({ ...structuredClone(doc), id: M.uid(), title: name })) }, "Duplicate") : null,
      doc ? h("button", { class: "btn sm ghost", onclick: () => nameModal("Rename", "Name", doc.title, (name) => { doc.title = name; save(doc); }) }, "Rename") : null,
      doc ? h("button", { class: "btn sm ghost", onclick: () => download(`${M.slugify(doc.title)}.curriculum.json`, doc) }, "Export") : null,
      doc ? h("button", { class: "btn sm danger", onclick: () => {
        const using = kids.filter((k) => k.curriculumId === doc.id).map((k) => k.name);
        if (using.length) return toast(`${using.join(", ")} still uses it. Change that under Children.`);
        if (!confirm(`Delete "${doc.title}" and all your edits to it?`)) return;
        store.deleteCurriculum(doc.id);
        state.curriculumId = "";
        state.render();
      } }, "Delete") : null,
    ),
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
  const kid = kids.find((k) => k.id === state.trackKidId) ?? kids.find((k) => k.curriculumId === doc?.id) ?? kids[0] ?? null;
  const out: Child[] = [manageBar(doc, curriculums, kids)];
  if (!doc) return out;

  const all = places(doc);
  const course = doc.courses.find((c) => c.id === state.areaId) ?? doc.courses[0] ?? null;
  const got = (list: SkillPlace[]) => list.filter((p) => statusOf(kid, p.skill.id) === "mastered").length;

  if (kids.length) {
    out.push(h("div", { class: "tracking" },
      h("span", { class: "muted" }, "Showing progress for"),
      kids.map((k) => h("button", { class: "chip" + (k.id === kid?.id ? " on" : ""), onclick: () => { state.trackKidId = k.id; state.render(); } }, avatar(k), k.name)),
      kid ? h("span", { class: "muted" }, `⭐ ${got(all)} of ${all.length}`) : null,
    ));
  }

  const results = h("div", { class: "results" });
  const columns = h("div", { class: "stages" });
  const tile = (p: SkillPlace) => {
    const st = statusOf(kid, p.skill.id);
    return h("button", { class: "skill " + (st ?? ""), style: "--area:" + safeColor(p.course.color), onclick: () => openSkill(doc.id, p.skill.id, kid?.id ?? "") },
      h("span", { class: "skill-icon" }, p.skill.icon),
      h("span", { class: "skill-title" }, p.skill.title),
      h("span", { class: "skill-state", "aria-label": st === "mastered" ? "Got it" : st ? "Practising" : "Not started" }, st === "mastered" ? "⭐" : st ? "◐" : ""),
    );
  };

  const search = h("input", { type: "search", placeholder: `Search all ${all.length} skills…`, "aria-label": "Search skills", oninput: () => {
    const q = search.value.trim().toLowerCase();
    columns.hidden = !!q;
    results.replaceChildren(...(q ? all.filter((p) => `${p.skill.title} ${p.lesson.blocks.map((b) => `${b.data?.instructions ?? ""} ${b.data?.materials ?? ""}`).join(" ")}`.toLowerCase().includes(q)).map(tile) : []));
    if (q && !results.children.length) results.append(h("div", { class: "empty" }, "Nothing matches."));
  } });

  out.push(h("div", { class: "search" }, search));
  out.push(h("div", { class: "areas" },
    doc.courses.map((c) => {
      const mine = all.filter((p) => p.course.id === c.id);
      return h("button", { class: "area" + (c.id === course?.id ? " on" : ""), style: "--area:" + safeColor(c.color), onclick: () => { state.areaId = c.id; state.render(); } },
        h("span", { class: "area-icon" }, c.icon),
        h("span", null, c.title),
        h("span", { class: "muted" }, kid ? `${got(mine)}/${mine.length}` : String(mine.length)),
        kid && mine.length ? h("i", { style: `width:${(got(mine) / mine.length) * 100}%` }) : null,
      );
    }),
    h("button", { class: "area add", onclick: () => areaModal(doc) }, "+ Area"),
  ));

  if (course) {
    columns.append(...STAGE_LIST.map((stage) => h("section", { class: "stage" },
      h("h3", null, STAGE_TITLE[stage]),
      all.filter((p) => p.course.id === course.id && p.stage === stage).map(tile),
      h("button", { class: "skill add", onclick: () => editSkill(doc, null, course.id, stage) }, "+ Skill"),
    )));
    out.push(course.summary ? h("p", { class: "muted area-summary" }, course.summary) : null, columns, results);
  } else {
    out.push(h("div", { class: "empty" }, "This curriculum is empty. Add an area to begin."));
  }
  return out;
}
