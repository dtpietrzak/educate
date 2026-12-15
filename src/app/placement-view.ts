// Placement screens: a child's starting level in each subject, the day-one questions, and the
// suggestions that follow. The rules are in placement.ts; this only shows them.
import { h, type Child } from "../ui/dom.ts";
import * as M from "../models.ts";
import { EARLY_LEVELS, isLevel, LEVEL_LIST, LEVEL_TITLE, levelForAge, SCHOOL_LEVELS, type Level } from "./levels.ts";
import { choiceGroups, chosenCourse, curriculaOf, curriculumFor, places, type CurriculumDoc, type Kid, type PlacementCheck } from "./model.ts";
import {
  answerProbe, checkChoice, checkShortAnswer, latestCheck, levelsWithSkills, pendingProbes, probeQuestion, resolveSuggestion,
  setChoice, setCurriculum, setSubjectLevel, setUpPlacement, startCheck, subjectsOf, suggestionFor, suggestions, type Suggestion,
} from "./placement.ts";
import { actions, fail, field, modal, state, store, toast } from "./ui.ts";

const kidById = (id: string) => store.data().kids.find((k) => k.id === id) ?? null;
const docFor = (kid: Kid) => store.data().curriculums.find((c) => c.id === kid.curriculumId) ?? null;

function save(kid: Kid): boolean {
  try { store.saveKid(kid); } catch (e) { fail(e); return false; }
  state.render();
  return true;
}

const shortDate = (d: string) => M.parseDate(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function levelPicker(value: Level, onChange: (l: Level) => void): HTMLSelectElement {
  const group = (label: string, ids: Level[]) => h("optgroup", { label }, ids.map((id) => h("option", { value: id }, LEVEL_TITLE[id])));
  const sel = h("select", { value, "aria-label": "Starting level", onchange: () => { if (isLevel(sel.value)) onChange(sel.value); } },
    group("Before school (by age)", EARLY_LEVELS), group("School", SCHOOL_LEVELS), group("After school", LEVEL_LIST.filter((l) => !EARLY_LEVELS.includes(l) && !SCHOOL_LEVELS.includes(l))));
  sel.value = value;
  return sel;
}

/** "No Around 4 skills in Math yet, so ..." when a check had to use another level. */
function nearestNote(check: PlacementCheck, title: string): Child {
  return check.level === check.wanted ? null
    : h("p", { class: "muted note" }, "No " + LEVEL_TITLE[check.wanted] + " skills in " + title + " yet, so these questions come from " + LEVEL_TITLE[check.level] + ", the nearest level that has some.");
}

function suggestionButtons(kidId: string, s: Suggestion, after: () => void): HTMLElement {
  const act = (action: "accept" | "moveOnly" | "dismiss") => () => {
    const kid = kidById(kidId);
    const doc = kid && docFor(kid);
    if (!kid || !doc) return;
    const fresh = suggestionFor(doc, kid, s.key);
    if (!fresh) return after();
    resolveSuggestion(doc, kid, fresh, action);
    if (save(kid)) {
      if (action !== "dismiss" && fresh.kind !== "stay") toast(fresh.kind === "down" ? "Moved down to " + LEVEL_TITLE[fresh.to!] + ". 3 new questions are ready." : action === "moveOnly" ? "Moved up to " + LEVEL_TITLE[fresh.moveTo!] : "3 questions at " + LEVEL_TITLE[fresh.to!] + " are ready");
      after();
    }
  };
  const btn = (label: string, action: "accept" | "moveOnly" | "dismiss", ghost = false) => h("button", { class: "btn sm" + (ghost ? " ghost" : ""), onclick: act(action) }, label);
  return h("div", { class: "suggest" },
    h("p", null, "💡 " + s.text),
    h("div", { class: "mark-row" },
      s.kind === "down" ? [btn("Move down to " + LEVEL_TITLE[s.to!], "accept"), btn("Dismiss", "dismiss", true)]
      : s.kind === "up" ? [
          s.to ? btn((s.moveTo ? "Move up to " + LEVEL_TITLE[s.moveTo] + " and try " : "Try 3 at ") + LEVEL_TITLE[s.to], "accept") : null,
          s.moveTo ? btn("Move up to " + LEVEL_TITLE[s.moveTo] + (s.to ? " only" : ""), "moveOnly", !!s.to) : null,
          btn("No thanks", "dismiss", true)]
      : btn("OK", "accept")));
}

/**
 * Which curriculum a child follows in a subject that has several (such as Math (traditional) or
 * Math (integrated)), and which area they take where there are alternatives (the 4th-year course).
 */
function curriculumPicks(doc: CurriculumDoc, kidId: string, key: string, title: string): Child {
  const kid = kidById(kidId);
  if (!kid) return null;
  const list = curriculaOf(doc, key);
  const groups = choiceGroups(doc, kid).filter((g) => g.subject === key);
  if (list.length < 2 && !groups.length) return null;
  const change = (fn: (k: Kid) => void, note: string) => {
    const k = kidById(kidId);
    if (!k) return;
    fn(k);
    if (save(k)) { toast(note); openPlacement(kidId); }
  };
  const now = curriculumFor(doc, kid, key);
  const rows: Child[] = [];
  if (list.length >= 2 && now) {
    const sel = h("select", { "aria-label": title + " curriculum", onchange: () => change((k) => setCurriculum(doc, k, key, sel.value), kid.name + " now follows " + (list.find((c) => c.id === sel.value)?.title ?? title)) },
      list.map((c) => h("option", { value: c.id }, c.title + (c.default ? " (default)" : ""))));
    sel.value = now.id;
    rows.push(h("label", { class: "pick-row" }, h("span", null, "Curriculum"), sel), h("p", { class: "muted small" }, now.summary));
  }
  for (const g of groups) {
    const picked = kid.placement?.[key]?.choices?.[g.group] ?? "";
    const sel = h("select", { "aria-label": g.title, onchange: () => change((k) => setChoice(doc, k, g.group, sel.value || null), g.title + ": " + (g.courses.find((c) => c.id === sel.value)?.title ?? "whichever has most learned")) },
      h("option", { value: "" }, picked ? "Auto (most learned)" : "Auto · " + chosenCourse(doc, kid, g).title),
      g.courses.map((c) => h("option", { value: c.id }, c.title)));
    sel.value = picked;
    rows.push(h("label", { class: "pick-row" }, h("span", null, g.title), sel));
  }
  rows.push(h("p", { class: "muted small" }, "Learned skills carry over when you switch. Only the one picked counts toward the public-school floor."));
  return h("div", { class: "pick-rows" }, rows);
}

/** The overview: each subject's starting level, its newest check and any suggestion. */
export function openPlacement(kidId: string): void {
  const kid = kidById(kidId);
  const doc = kid && docFor(kid);
  if (!kid || !doc) return toast("Pick a curriculum for this child first");
  const subjects = subjectsOf(doc).filter((s) => levelsWithSkills(doc, s.key).length);
  const byId = new Map(places(doc).map((p) => [p.skill.id, p]));
  const pending = pendingProbes(doc, kid);
  const reopen = () => openPlacement(kidId);

  modal("🧭 " + kid.name + "'s placement", (body, close) => {
    const age = levelForAge(kid.birthdate);
    body.append(h("p", { class: "muted" }, kid.birthdate
      ? "By age, " + kid.name + " would usually start at " + LEVEL_TITLE[age] + ". Each subject moves on its own from there: 3 questions a check, then a suggestion you can take or leave. Levels only set what comes first; nothing is ever locked."
      : "No birthday is set, so every subject starts at " + LEVEL_TITLE[age] + ". Add one under ✎ for a better first guess."));
    if (!kid.placement || !subjects.some((s) => kid.placement?.[s.key])) {
      body.append(actions(h("button", { class: "btn", onclick: () => {
        setUpPlacement(doc, kid);
        if (save(kid)) reopen();
      } }, "Set starting levels from age")));
    }
    if (pending.length) {
      body.append(actions(h("button", { class: "btn", onclick: () => { close(); askNext(kidId); } }, "▶ Answer " + pending.length + (pending.length === 1 ? " question" : " questions"))));
    }
    for (const s of subjects) {
      const placement = kid.placement?.[s.key];
      const check = latestCheck(kid, s.key);
      const sug = suggestionFor(doc, kid, s.key);
      const open = check && !check.resolved;
      const level = placement?.level;
      body.append(h("section", { class: "placement-subject" },
        h("div", { class: "grade-h" }, h("b", null, s.title),
          level ? levelPicker(level, (l) => { const k = kidById(kidId)!; setSubjectLevel(k, s.key, l); if (save(k)) { toast(s.title + " starts at " + LEVEL_TITLE[l]); reopen(); } }) : h("span", { class: "muted" }, "Not placed yet")),
        curriculumPicks(doc, kidId, s.key, s.title),
        check ? [
          h("p", { class: "muted" }, (open ? "Checking " : "Last check: ") + LEVEL_TITLE[check.level] + " · " + shortDate(check.date)),
          nearestNote(check, s.title),
          check.probes.length ? h("ul", { class: "probe-list" }, check.probes.map((p) => {
            const place = byId.get(p.skillId);
            return h("li", { class: p.result ?? "" }, (p.result === "right" ? "✓ " : p.result === "wrong" ? "✗ " : "• ") + (place ? place.skill.icon + " " + place.skill.title : "A removed skill"));
          })) : h("p", { class: "muted" }, "Everything at this level is already marked as learned."),
        ] : null,
        sug ? suggestionButtons(kidId, sug, reopen) : null,
        !open && level ? actions(h("button", { class: "btn ghost sm", onclick: () => {
          const k = kidById(kidId)!;
          startCheck(doc, k, s.key, k.placement![s.key].level);
          if (save(k)) reopen();
        } }, "Check " + LEVEL_TITLE[level] + " again")) : null,
      ));
    }
    if (!subjects.length) body.append(h("div", { class: "empty" }, "This curriculum has no skills to place yet."));
    body.append(actions(
      kid.placement ? h("button", { class: "btn ghost sm", onclick: () => {
        if (!confirm("Start every subject again from " + kid.name + "'s age, with new questions? Skills already marked stay marked.")) return;
        setUpPlacement(doc, kid, M.dateStr(), true);
        if (save(kid)) reopen();
      } }, "Start again from age") : null,
      h("button", { class: "btn ghost", onclick: close }, "Close")));
  }, { key: "placement:" + kidId });
}

/** One question at a time, through every one still to answer. */
export function askNext(kidId: string): void {
  const kid = kidById(kidId);
  const doc = kid && docFor(kid);
  if (!kid || !doc) return;
  const pending = pendingProbes(doc, kid);
  if (!pending.length) {
    toast("All placement questions answered");
    return openPlacement(kidId);
  }
  const { key, check, probe } = pending[0];
  const place = places(doc).find((p) => p.skill.id === probe.skillId);
  const subject = subjectsOf(doc).find((s) => s.key === key)!;
  const record = (result: "right" | "wrong", by: "key" | "parent", answer?: string) => {
    const k = kidById(kidId)!;
    answerProbe(doc, k, key, check.id, probe.skillId, result, by, answer);
    if (save(k)) askNext(kidId);
  };
  if (!place) return record("wrong", "parent");
  const q = probeQuestion(place);

  modal("🧭 " + subject.title + " · " + LEVEL_TITLE[check.level], (body, close) => {
    body.append(h("p", { class: "muted" }, pending.length + (pending.length === 1 ? " question left" : " questions left") + " · " + kid.name));
    body.append(h("h3", null, place.skill.icon + " " + place.skill.title));
    const result = h("div", { class: "q-result" });
    const parentMarks = (lead: string, answer?: string) => result.replaceChildren(
      h("p", null, lead),
      h("div", { class: "mark-row" },
        h("button", { class: "btn", onclick: () => record("right", "parent", answer) }, "✓ Right"),
        h("button", { class: "btn ghost", onclick: () => record("wrong", "parent", answer) }, "✗ Not yet")));
    const keyed = (ok: boolean, answer: string) => result.replaceChildren(
      h("p", { class: ok ? "right" : "wrong" }, ok ? "✓ Right!" : "✗ Not this time."),
      actions(h("button", { class: "btn", onclick: () => record(ok ? "right" : "wrong", "key", answer) }, "Next")));

    if (q.kind === "choice") {
      const picked = new Set<string>();
      const opts = h("div", { class: "q-options" }, q.options.map((o) => {
        const b = h("button", { class: "btn ghost", onclick: () => {
          if (!q.multiple) { picked.clear(); for (const x of opts.children) x.classList.remove("picked"); }
          picked.has(o.id) ? picked.delete(o.id) : picked.add(o.id);
          b.classList.toggle("picked", picked.has(o.id));
          if (!q.multiple) done();
        } }, o.text);
        return b;
      }));
      const done = () => {
        const answer = [...picked].join(",");
        if (!picked.size) return toast("Pick an answer");
        for (const x of opts.querySelectorAll("button")) (x as HTMLButtonElement).disabled = true;
        if (q.correct) keyed(checkChoice(q.correct, [...picked]), answer);
        else parentMarks("This question has no answer key. Was " + q.options.filter((o) => picked.has(o.id)).map((o) => '"' + o.text + '"').join(" and ") + " right?", answer);
      };
      body.append(h("p", { class: "q-prompt" }, q.prompt), opts);
      if (q.multiple) body.append(actions(h("button", { class: "btn", onclick: done }, "Check")));
      body.append(result);
    } else if (q.kind === "shortAnswer") {
      const input = h("textarea", { rows: 2, "aria-label": "Answer" });
      body.append(h("p", { class: "q-prompt" }, q.prompt), field("Answer", input),
        actions(h("button", { class: "btn", onclick: () => {
          const answer = input.value.trim();
          if (!answer) return toast("Type an answer first");
          input.disabled = true;
          if (checkShortAnswer(q.accept, answer)) return keyed(true, answer);
          parentMarks(q.accept ? "That doesn't match the answer key (" + q.accept.join(", ") + "). You decide: is it right?" : "Open answers are marked by you. Is it right?", answer);
        } }, "Check")), result);
    } else {
      body.append(h("p", { class: "q-prompt" }, "Can " + kid.name + " do this?"));
      if (q.instructions || q.checklist.length) {
        body.append(h("div", { class: "activity" },
          q.checklist.length ? h("div", null, h("b", null, "They've got it when:"), h("ul", null, q.checklist.map((c) => h("li", null, c)))) : null,
          q.instructions ? h("details", null, h("summary", null, "The activity, to try it now"), h("p", { class: "how" }, q.instructions)) : null));
      }
      body.append(h("div", { class: "mark-row" },
        h("button", { class: "btn", onclick: () => record("right", "parent") }, "✓ Yes, they can"),
        h("button", { class: "btn ghost", onclick: () => record("wrong", "parent") }, "✗ Not yet")));
    }
    body.append(h("p", { class: "muted small" }, "A right answer marks this skill as learned, and everything it builds on too. A wrong one changes nothing."),
      actions(h("button", { class: "btn ghost sm", onclick: () => { close(); } }, "Finish later")));
  }, { key: "probe:" + kidId + ":" + probe.skillId });
}

/** For a child's card: today's placement questions and any suggestions waiting. */
export function placementSummary(doc: CurriculumDoc, kid: Kid): Child {
  const pending = pendingProbes(doc, kid);
  const sugs = suggestions(doc, kid);
  if (!pending.length && !sugs.length) return null;
  const subjects = new Set(pending.map((p) => p.key)).size;
  const dayOne = kid.placement && Object.values(kid.placement).every((p) => p.checks.length <= 1);
  return h("div", { class: "placement-box" },
    h("h3", { class: "today-h" }, dayOne ? "🧭 Day one placement" : "🧭 Placement"),
    pending.length ? h("p", null, pending.length + (pending.length === 1 ? " question" : " questions") + " in " + subjects + (subjects === 1 ? " subject" : " subjects") + ", along with today's lessons.") : null,
    sugs.length ? h("p", { class: "muted" }, sugs.length + (sugs.length === 1 ? " suggestion" : " suggestions") + " to look at.") : null,
    h("div", { class: "mark-row" },
      pending.length ? h("button", { class: "btn sm", onclick: () => askNext(kid.id) }, "▶ Answer questions") : null,
      h("button", { class: "btn ghost sm", onclick: () => openPlacement(kid.id) }, sugs.length && !pending.length ? "See suggestions" : "Details")));
}
