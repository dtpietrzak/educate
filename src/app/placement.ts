// Placement: where a child starts in each subject. Pure: no DOM, storage or network.
//
// A child's real age gives a first guess at a level in every subject (levelForAge). Day one is three
// placement questions per subject at that level, next to the day's normal work. The questions come
// from the curriculum itself, so this works the same for a 3-year-old as for a 12-year-old, and for
// any subject file added later:
// - the three skills are picked at that level, keystones first (the skills most others build on);
// - a skill's question is a choice or short-answer block from its lesson when it has one, or else
//   the parent is asked "Can they do this?" next to the activity's checklist;
// - a pass marks the skill mastered, and everything it builds on with it.
// Once all three are answered, all wrong suggests moving the subject down a level, all right offers
// an optional check one level up, and a mix means stay. These are only suggestions: nothing moves
// until the parent accepts. A level never locks a skill either way; it only orders what comes first.
import * as M from "../models.ts";
import { LEVEL_TITLE, levelForAge, levelRank, type Level } from "./levels.ts";
import {
  activeCourseIds, choiceGroups, curriculaOf, curriculumFor, kidPlaces, mark, places, statusOf, subjectKey, type BlockDoc, type CourseDoc, type CurriculumDoc, type Kid, type PlacementCheck, type Probe, type SkillPlace, type SubjectPlacement,
} from "./model.ts";
import { subjectTitle } from "./subjects.ts";

export const PROBES_PER_CHECK = 3;

export interface SubjectInfo { key: string; title: string; courses: CourseDoc[] }

/** The subjects in a curriculum, in the order their areas appear. An area with no subject is its own. */
export function subjectsOf(doc: CurriculumDoc): SubjectInfo[] {
  const out = new Map<string, SubjectInfo>();
  for (const c of doc.courses) {
    const key = subjectKey(c);
    const s = out.get(key) ?? { key, title: c.subject ? subjectTitle(doc, c.subject) : c.title, courses: [] };
    s.courses.push(c);
    out.set(key, s);
  }
  return [...out.values()];
}

/**
 * Skills in a subject, in curriculum order. Areas that keep going (such as staying active) have
 * nothing to place. With a child, only the curriculum they follow in it and, of alternatives such as
 * the 4th-year courses, the one they take (see activeCourseIds).
 */
export function subjectPlaces(doc: CurriculumDoc, key: string, kid?: Kid | null): SkillPlace[] {
  const active = kid ? activeCourseIds(doc, kid) : null;
  return places(doc).filter((p) => subjectKey(p.course) === key && !p.course.ongoing && (!active || active.has(p.course.id)));
}

/** The levels that have skills in a subject (for a child, in what they follow), along the ladder. */
export function levelsWithSkills(doc: CurriculumDoc, key: string, kid?: Kid | null): Level[] {
  const have = new Set(subjectPlaces(doc, key, kid).map((p) => p.level));
  return [...have].sort((a, b) => levelRank(a) - levelRank(b));
}

/** The level with skills closest to the one wanted; on a tie, the lower one. Null when there are none. */
export function nearestLevel(have: Level[], wanted: Level): Level | null {
  let best: Level | null = null;
  for (const l of have) {
    const d = Math.abs(levelRank(l) - levelRank(wanted));
    if (best == null || d < Math.abs(levelRank(best) - levelRank(wanted)) || (d === Math.abs(levelRank(best) - levelRank(wanted)) && levelRank(l) < levelRank(best))) best = l;
  }
  return best;
}

/** The next level with skills above (1) or below (-1) one, or null at the end of what is written. */
export function nextLevel(have: Level[], from: Level, dir: 1 | -1): Level | null {
  const list = dir > 0 ? have : [...have].reverse();
  return list.find((l) => (levelRank(l) - levelRank(from)) * dir > 0) ?? null;
}

/** How many skills build on each skill, directly or further along. The keystones have the most. */
export function dependents(doc: CurriculumDoc): Map<string, number> {
  const users = new Map<string, string[]>();
  for (const s of doc.skills) for (const r of s.requires) users.set(r, [...(users.get(r) ?? []), s.id]);
  const out = new Map<string, number>();
  for (const s of doc.skills) {
    const seen = new Set<string>();
    const stack = [...(users.get(s.id) ?? [])];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      stack.push(...(users.get(id) ?? []));
    }
    out.set(s.id, seen.size);
  }
  return out;
}

/**
 * Up to three skills to ask about at a level: not yet mastered, not asked before in this subject if
 * that can be helped, keystones first, and from different areas where possible.
 */
export function pickProbes(doc: CurriculumDoc, kid: Kid, key: string, level: Level, n = PROBES_PER_CHECK): string[] {
  const asked = new Set((kid.placement?.[key]?.checks ?? []).flatMap((c) => c.probes.map((p) => p.skillId)));
  const deps = dependents(doc);
  const here = subjectPlaces(doc, key, kid).filter((p) => p.level === level && statusOf(kid, p.skill.id) !== "mastered");
  const order = (list: SkillPlace[]) => list.map((p, i) => ({ p, i })).sort((a, b) => (deps.get(b.p.skill.id) ?? 0) - (deps.get(a.p.skill.id) ?? 0) || a.i - b.i).map((x) => x.p);
  const ranked = [...order(here.filter((p) => !asked.has(p.skill.id))), ...order(here.filter((p) => asked.has(p.skill.id)))];
  const out: SkillPlace[] = [];
  const areas = new Set<string>();
  // First one from each area, then fill up with the best left.
  for (const p of ranked) if (out.length < n && !areas.has(p.course.id)) { out.push(p); areas.add(p.course.id); }
  for (const p of ranked) if (out.length < n && !out.includes(p)) out.push(p);
  return out.map((p) => p.skill.id);
}

/** Starts a check of three questions in a subject at (or nearest to) a level. Null when the subject has no skills. */
export function startCheck(doc: CurriculumDoc, kid: Kid, key: string, wanted: Level, today = M.dateStr()): PlacementCheck | null {
  const level = nearestLevel(levelsWithSkills(doc, key, kid), wanted);
  if (!level) return null;
  const placement = ((kid.placement ??= {})[key] ??= { level: wanted, checks: [] });
  const check: PlacementCheck = { id: M.uid(), date: today, wanted, level, probes: pickProbes(doc, kid, key, level).map((skillId) => ({ skillId })) };
  placement.checks.push(check);
  return check;
}

/**
 * Day one: every subject starts at the level for the child's real age, with a check of three
 * questions there. A subject that already has a placement keeps it unless `fresh` is set (placing an
 * existing child again). Returns the checks made.
 */
export function setUpPlacement(doc: CurriculumDoc, kid: Kid, today = M.dateStr(), fresh = false): PlacementCheck[] {
  const start = levelForAge(kid.birthdate, today);
  const made: PlacementCheck[] = [];
  for (const s of subjectsOf(doc)) {
    if (!levelsWithSkills(doc, s.key, kid).length) continue;
    const had = kid.placement?.[s.key];
    if (had && !fresh) continue;
    // Anything unanswered from before is set aside, not deleted.
    for (const c of had?.checks ?? []) if (!c.resolved) c.resolved = "dismissed";
    // The curriculum and choices stay; a subject with several curricula starts on its default.
    const curriculum = had?.curriculum ?? curriculumFor(doc, kid, s.key)?.id;
    (kid.placement ??= {})[s.key] = { level: start, checks: had?.checks ?? [], ...(curriculum ? { curriculum } : {}), ...(had?.choices ? { choices: had.choices } : {}) };
    const check = startCheck(doc, kid, s.key, start, today);
    if (check) made.push(check);
  }
  return made;
}

/** The newest check in a subject. */
export const latestCheck = (kid: Kid, key: string): PlacementCheck | undefined => kid.placement?.[key]?.checks.at(-1);

/** Every question still to answer, subject by subject. Only the newest check of a subject counts. */
export function pendingProbes(doc: CurriculumDoc, kid: Kid): { key: string; check: PlacementCheck; probe: Probe }[] {
  const out: { key: string; check: PlacementCheck; probe: Probe }[] = [];
  for (const s of subjectsOf(doc)) {
    const check = latestCheck(kid, s.key);
    if (!check || check.resolved) continue;
    for (const probe of check.probes) if (!probe.result) out.push({ key: s.key, check, probe });
  }
  return out;
}

// ---- Questions ----

export type ProbeQuestion =
  | { kind: "choice"; block: BlockDoc; prompt: string; options: { id: string; text: string }[]; multiple: boolean; correct: string[] | null }
  | { kind: "shortAnswer"; block: BlockDoc; prompt: string; accept: string[] | null }
  | { kind: "ask"; instructions: string; checklist: string[] };

/** What a lesson's answer key says about one block, if it has a key. */
function keyFor(p: SkillPlace, blockId: string): any {
  const k: any = p.lesson.answerKey;
  return k && typeof k === "object" ? k[blockId] : undefined;
}

/**
 * The question for a skill: its lesson's first choice block, else its first short-answer block, else
 * "Can they do this?" with the activity's checklist. Choice is checked against the answer key when the
 * lesson has one; without a key the parent marks it.
 */
export function probeQuestion(p: SkillPlace): ProbeQuestion {
  const ok = (b: BlockDoc) => b.data && typeof b.data.prompt === "string" && b.data.prompt.trim();
  const choice = p.lesson.blocks.find((b) => b.type === "choice" && ok(b) && Array.isArray(b.data.options) && b.data.options.length);
  if (choice) {
    const key = keyFor(p, choice.id);
    const correct = key?.type === "choice" && Array.isArray(key.correct) && key.correct.length ? key.correct.map(String) : null;
    return { kind: "choice", block: choice, prompt: choice.data.prompt, options: choice.data.options.map((o: any) => ({ id: String(o.id), text: String(o.text) })), multiple: !!choice.data.multiple, correct };
  }
  const short = p.lesson.blocks.find((b) => b.type === "shortAnswer" && ok(b));
  if (short) {
    const key = keyFor(p, short.id);
    const accept = key?.type === "shortAnswer" && Array.isArray(key.accept) && key.accept.length ? key.accept.map(String) : null;
    return { kind: "shortAnswer", block: short, prompt: short.data.prompt, accept };
  }
  const task = p.lesson.blocks.find((b) => b.type === "offlineTask");
  return { kind: "ask", instructions: task?.data.instructions ?? "", checklist: task?.data.checklist ?? [] };
}

/** Right when exactly the keyed options were picked. */
export function checkChoice(correct: string[], picked: string[]): boolean {
  return correct.length === picked.length && correct.every((c) => picked.includes(c));
}

const plain = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.!?]+$/, "");
/** Right when the answer matches one the key accepts, ignoring case, spacing and a final period. Null without a match: a person decides. */
export function checkShortAnswer(accept: string[] | null, answer: string): boolean | null {
  return accept && accept.some((a) => plain(a) === plain(answer)) ? true : null;
}

// ---- Answers ----

/** Marks a skill mastered along with everything it builds on, directly or further back. Returns the ids newly marked. */
export function masterWithPrerequisites(doc: CurriculumDoc, kid: Kid, skillId: string, now = new Date()): string[] {
  // Only within the child's curricula: a prerequisite in another curriculum (such as Algebra II for a
  // child on Math (integrated)) isn't theirs to mark.
  const own = new Set(kidPlaces(doc, kid).map((p) => p.skill.id));
  const byId = new Map(doc.skills.filter((s) => own.has(s.id)).map((s) => [s.id, s]));
  const marked: string[] = [];
  const seen = new Set<string>();
  const stack = [skillId];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    if (statusOf(kid, id) !== "mastered") { mark(kid, id, "mastered", now); marked.push(id); }
    stack.push(...byId.get(id)!.requires);
  }
  return marked;
}

/** Records an answer. A right one marks the skill and its prerequisites mastered; a wrong one changes no marks. */
export function answerProbe(doc: CurriculumDoc, kid: Kid, key: string, checkId: string, skillId: string, result: "right" | "wrong", by: "key" | "parent", answer?: string, now = new Date()): void {
  const check = kid.placement?.[key]?.checks.find((c) => c.id === checkId);
  const probe = check?.probes.find((p) => p.skillId === skillId);
  if (!check || !probe) return;
  Object.assign(probe, { result, by, at: now.toISOString(), ...(answer != null && answer !== "" ? { answer } : {}) });
  if (result === "right") masterWithPrerequisites(doc, kid, skillId, now);
}

// ---- Suggestions ----

export interface Suggestion {
  key: string;
  check: PlacementCheck;
  /** down: move the subject down. up: an optional check one level up. stay: keep the level. */
  kind: "down" | "up" | "stay";
  /** Where down goes, or the level the optional check is at. */
  to: Level | null;
  /** After an all-right check above the current level: the subject can also move up to it. */
  moveTo: Level | null;
  /** In plain words, for the parent. */
  text: string;
}

/** What the newest check in a subject suggests, once all its questions are answered and until the parent acts. */
export function suggestionFor(doc: CurriculumDoc, kid: Kid, key: string): Suggestion | null {
  const placement = kid.placement?.[key];
  const check = placement?.checks.at(-1);
  if (!placement || !check || check.resolved || check.probes.some((p) => !p.result)) return null;
  const have = levelsWithSkills(doc, key, kid);
  const at = check.level, current = placement.level;
  const above = levelRank(at) > levelRank(current);
  const right = check.probes.filter((p) => p.result === "right").length;
  const n = check.probes.length;
  if (n && right === 0) {
    // Not yet ready for a level above: stay where they are.
    if (above) return { key, check, kind: "stay", to: null, moveTo: null, text: "None right at " + LEVEL_TITLE[at] + " yet, so stay at " + LEVEL_TITLE[current] + "." };
    const down = nextLevel(have, at, -1);
    return down
      ? { key, check, kind: "down", to: down, moveTo: null, text: "None right at " + LEVEL_TITLE[at] + ". Move down to " + LEVEL_TITLE[down] + " and check there?" }
      : { key, check, kind: "stay", to: null, moveTo: null, text: "None right at " + LEVEL_TITLE[at] + ", and nothing is written below it yet, so stay here." };
  }
  if (right === n) {
    const up = nextLevel(have, at, 1);
    const moveTo = above ? at : null;
    const lead = n ? "All " + n + " right at " + LEVEL_TITLE[at] + "." : "Everything at " + LEVEL_TITLE[at] + " is already marked as learned.";
    if (!up && !moveTo) return { key, check, kind: "stay", to: null, moveTo: null, text: lead + " Nothing is written above it yet." };
    return { key, check, kind: "up", to: up, moveTo, text: lead + (up ? " Want to try 3 questions at " + LEVEL_TITLE[up] + "?" : "") };
  }
  return { key, check, kind: "stay", to: null, moveTo: null, text: right + " of " + n + " right at " + LEVEL_TITLE[at] + ": " + LEVEL_TITLE[current] + " fits for now." };
}

/** Every open suggestion, subject by subject. */
export function suggestions(doc: CurriculumDoc, kid: Kid): Suggestion[] {
  return subjectsOf(doc).map((s) => suggestionFor(doc, kid, s.key)).filter((x): x is Suggestion => !!x);
}

/**
 * The parent's answer to a suggestion. "accept" does what it says: down moves the subject down and
 * sets a check there; up moves up to the level just passed (if above) and sets the optional check one
 * level higher; stay just closes it. "moveOnly" moves up without another check. "dismiss" leaves
 * everything as it is.
 */
export function resolveSuggestion(doc: CurriculumDoc, kid: Kid, s: Suggestion, action: "accept" | "moveOnly" | "dismiss", today = M.dateStr()): void {
  const placement = kid.placement?.[s.key] as SubjectPlacement | undefined;
  if (!placement) return;
  const check = placement.checks.find((c) => c.id === s.check.id);
  if (!check || check.resolved) return;
  if (action === "dismiss") { check.resolved = "dismissed"; return; }
  if (s.kind === "stay") { check.resolved = "stay"; return; }
  if (s.kind === "down" && s.to) {
    check.resolved = "down";
    placement.level = s.to;
    startCheck(doc, kid, s.key, s.to, today);
    return;
  }
  if (s.kind === "up") {
    if (s.moveTo) placement.level = s.moveTo;
    if (action === "moveOnly" || !s.to) { check.resolved = "moved-up"; return; }
    check.resolved = "up";
    startCheck(doc, kid, s.key, s.to, today);
  }
}

/**
 * Switches the curriculum a child follows in a subject (such as Math (integrated)). Progress is
 * kept: the shared skills have the same ids in every curriculum. A check still open with questions
 * from the old curriculum is set aside and a new one starts at the same level.
 */
export function setCurriculum(doc: CurriculumDoc, kid: Kid, key: string, curriculumId: string, today = M.dateStr()): void {
  if (!curriculaOf(doc, key).some((c) => c.id === curriculumId)) return;
  const placement = ((kid.placement ??= {})[key] ??= { level: levelForAge(kid.birthdate, today), checks: [] });
  if (placement.curriculum === curriculumId) return;
  placement.curriculum = curriculumId;
  const open = placement.checks.at(-1);
  const mine = new Set(subjectPlaces(doc, key, kid).map((p) => p.skill.id));
  if (open && !open.resolved && open.probes.some((p) => !mine.has(p.skillId))) {
    open.resolved = "dismissed";
    startCheck(doc, kid, key, placement.level, today);
  }
}

/** Picks an area from a group of alternatives (such as the 4th-year course), or clears the pick with null. */
export function setChoice(doc: CurriculumDoc, kid: Kid, group: string, courseId: string | null, today = M.dateStr()): void {
  const g = choiceGroups(doc, kid).find((x) => x.group === group);
  if (!g || (courseId && !g.courses.some((c) => c.id === courseId))) return;
  const placement = ((kid.placement ??= {})[g.subject] ??= { level: levelForAge(kid.birthdate, today), checks: [] });
  const choices = { ...placement.choices };
  if (courseId) choices[group] = courseId; else delete choices[group];
  if (Object.keys(choices).length) placement.choices = choices; else delete placement.choices;
}

/** Sets a subject's level by hand, as the parent can at any time. */
export function setSubjectLevel(kid: Kid, key: string, level: Level): void {
  const placement = ((kid.placement ??= {})[key] ??= { level, checks: [] });
  placement.level = level;
}
