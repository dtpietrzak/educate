import test from "node:test";
import assert from "node:assert/strict";
import "./setup.ts";
import { preK } from "../src/app/builtin.ts";
import { floorLine, floorReport } from "../src/app/floor.ts";
import { choices, emptyCurriculum, levelFor, newActivity, statusOf, type BlockDoc, type CourseDoc, type CurriculumDoc, type Kid, type Level } from "../src/app/model.ts";
import {
  answerProbe, checkChoice, checkShortAnswer, dependents, latestCheck, levelsWithSkills, nearestLevel, nextLevel, pendingProbes, pickProbes, probeQuestion,
  resolveSuggestion, setSubjectLevel, setUpPlacement, startCheck, subjectPlaces, suggestionFor,
} from "../src/app/placement.ts";
import { createStore } from "../src/app/store.ts";

const TODAY = "2026-12-14";
const kid = (birthdate = ""): Kid => ({ id: "k", name: "Test", birthdate, avatar: "", color: "#000000", curriculumId: "x", progress: {}, log: [] });
const memory = () => {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() };
};

/**
 * Two subjects. Math has two areas, with skills at Around 5, K, 1st and 6th grade; reading has only
 * Up to 3. Built in code: no curriculum content is written for the app.
 */
function fixture(): CurriculumDoc {
  const doc = emptyCurriculum("Fixture");
  const area = (id: string, subject: string): CourseDoc => {
    const c: CourseDoc = { id, title: id, summary: "", icon: "x", color: "#000000", chapters: [], subject };
    doc.courses.push(c);
    return c;
  };
  const add = (course: CourseDoc, id: string, level: Level, requires: string[] = [], blocks: BlockDoc[] = [newActivity({ instructions: "Do " + id, checklist: ["Shows " + id] })], answerKey?: any) => {
    let ch = doc.chapters.find((c) => course.chapters.includes(c.id) && c.level === level);
    if (!ch) { ch = { id: course.id + "-" + level, title: level, level, lessons: [] }; doc.chapters.push(ch); course.chapters.push(ch.id); }
    doc.skills.push({ id, title: "Skill " + id, icon: "x", requires });
    doc.lessons.push({ id: id + "-l", title: id, teaches: [id], blocks, ...(answerKey ? { answerKey } : {}) });
    ch.lessons.push(id + "-l");
  };
  const a = area("math-a", "math"), b = area("math-b", "math"), r = area("read", "reading-writing");
  add(a, "a1", "age5"); add(a, "a2", "age5", ["a1"]);
  add(a, "k1", "k", ["a2"]); add(a, "k2", "k", ["k1"]); add(a, "k3", "k", ["k1"]);
  add(a, "g1a", "g1", ["k2"]); add(a, "g1b", "g1", ["k3"]);
  const choice: BlockDoc = { id: "q1", type: "choice", typeVersion: 1, required: true, points: 1, data: { prompt: "7 × 8?", options: [{ id: "x", text: "54" }, { id: "y", text: "56" }], multiple: false } };
  const short: BlockDoc = { id: "q2", type: "shortAnswer", typeVersion: 1, required: true, points: 1, data: { prompt: "Name a prime over 10" } };
  add(a, "s6", "g6", ["g1a"], [choice], { q1: { type: "choice", correct: ["y"] } });
  add(a, "s6b", "g6", ["s6"], [short], { q2: { type: "shortAnswer", accept: ["11", "13"] } });
  add(a, "s6c", "g6", ["s6"]);
  add(b, "kb1", "k"); add(b, "b6", "g6", ["kb1"]);
  add(r, "r1", "age3"); add(r, "r2", "age3", ["r1"]);
  return doc;
}

test("levels with skills, nearest level and the next one up or down are found per subject", () => {
  const doc = fixture();
  assert.deepEqual(levelsWithSkills(doc, "math"), ["age5", "k", "g1", "g6"]);
  assert.deepEqual(levelsWithSkills(doc, "reading-writing"), ["age3"]);
  const have = levelsWithSkills(doc, "math");
  assert.equal(nearestLevel(have, "g1"), "g1");
  assert.equal(nearestLevel(have, "age3"), "age5");
  assert.equal(nearestLevel(have, "g3"), "g1", "a tie goes to the lower level");
  assert.equal(nearestLevel(have, "g10"), "g6");
  assert.equal(nearestLevel([], "k"), null);
  assert.equal(nextLevel(have, "g6", -1), "g1");
  assert.equal(nextLevel(have, "g3", -1), "g1");
  assert.equal(nextLevel(have, "g6", 1), null);
  assert.equal(nextLevel(have, "age5", 1), "k");
  assert.equal(dependents(doc).get("k1"), 7, "k2, k3, g1a, g1b, s6, s6b, s6c");
});

test("a 12-year-old and a 3-year-old both get 3 questions per subject at the level for their age", () => {
  const doc = fixture();
  const older = kid("2014-03-01"); // 12
  const made = setUpPlacement(doc, older, TODAY);
  assert.equal(made.length, 2);
  assert.equal(older.placement!.math.level, "g6");
  const math = latestCheck(older, "math")!;
  assert.deepEqual([math.wanted, math.level, math.date], ["g6", "g6", TODAY]);
  assert.equal(math.probes.length, 3);
  // Keystones first, and one from each area before a second from any.
  assert.deepEqual(math.probes.map((p) => p.skillId), ["s6", "b6", "s6b"]);
  // Reading only has Up to 3 so far: the nearest level with skills is used, and it is recorded.
  const reading = latestCheck(older, "reading-writing")!;
  assert.deepEqual([reading.wanted, reading.level, reading.probes.map((p) => p.skillId)], ["g6", "age3", ["r1", "r2"]]);
  assert.equal(pendingProbes(doc, older).length, 5);

  const young = kid("2023-06-01"); // 3
  setUpPlacement(doc, young, TODAY);
  assert.deepEqual([young.placement!.math.level, latestCheck(young, "math")!.level], ["age3", "age5"]);
  assert.deepEqual(latestCheck(young, "math")!.probes.map((p) => p.skillId), ["a1", "a2"]);
  assert.deepEqual(latestCheck(young, "reading-writing")!.probes.map((p) => p.skillId), ["r1", "r2"]);
  // Already placed subjects are kept unless asked to start again.
  assert.equal(setUpPlacement(doc, young, TODAY).length, 0);
  assert.equal(setUpPlacement(doc, young, TODAY, true).length, 2);
  assert.equal(young.placement!.math.checks[0].resolved, "dismissed", "an unanswered check is set aside, not deleted");
});

test("the 3 skills skip what is mastered and prefer keystones", () => {
  const doc = fixture();
  const k = kid("2020-06-01");
  assert.deepEqual(pickProbes(doc, k, "math", "k"), ["k1", "kb1", "k2"]);
  k.progress.k1 = { status: "mastered", date: TODAY };
  assert.deepEqual(pickProbes(doc, k, "math", "k"), ["k2", "kb1", "k3"]);
  for (const id of ["k2", "k3", "kb1"]) k.progress[id] = { status: "mastered", date: TODAY };
  assert.deepEqual(pickProbes(doc, k, "math", "k"), []);
});

test("questions come from the lesson: choice is checked by the key, short answers by the key or a person, activities by the parent", () => {
  const doc = fixture();
  const at = (id: string) => subjectPlaces(doc, "math").find((p) => p.skill.id === id)!;
  const q1 = probeQuestion(at("s6"));
  assert.equal(q1.kind, "choice");
  assert.ok(q1.kind === "choice" && q1.correct?.[0] === "y" && q1.options.length === 2);
  assert.equal(checkChoice(["y"], ["y"]), true);
  assert.equal(checkChoice(["y"], ["x"]), false);
  assert.equal(checkChoice(["a", "b"], ["b", "a"]), true);
  assert.equal(checkChoice(["a", "b"], ["a"]), false);
  const q2 = probeQuestion(at("s6b"));
  assert.ok(q2.kind === "shortAnswer" && q2.accept!.includes("13"));
  assert.equal(checkShortAnswer(["13"], " 13. "), true);
  assert.equal(checkShortAnswer(["Thirteen"], "thirteen"), true);
  assert.equal(checkShortAnswer(["13"], "17"), null, "no match: a person decides");
  assert.equal(checkShortAnswer(null, "17"), null);
  const q3 = probeQuestion(at("s6c"));
  assert.deepEqual(q3, { kind: "ask", instructions: "Do s6c", checklist: ["Shows s6c"] });
  // A choice block without a key is still asked; the parent marks it.
  const noKey = structuredClone(at("s6"));
  delete noKey.lesson.answerKey;
  const q4 = probeQuestion(noKey);
  assert.ok(q4.kind === "choice" && q4.correct === null);
});

test("passing a probe marks the skill and everything under it mastered; a miss changes no marks", () => {
  const doc = fixture();
  const k = kid("2014-03-01");
  setUpPlacement(doc, k, TODAY);
  const check = latestCheck(k, "math")!;
  answerProbe(doc, k, "math", check.id, "s6b", "right", "key", "13");
  for (const id of ["s6b", "s6", "g1a", "k2", "k1", "a2", "a1"]) assert.equal(statusOf(k, id), "mastered", id);
  for (const id of ["k3", "g1b", "s6c", "kb1", "b6"]) assert.equal(statusOf(k, id), null, id);
  assert.deepEqual(check.probes.find((p) => p.skillId === "s6b"), { skillId: "s6b", result: "right", by: "key", answer: "13", at: check.probes.find((p) => p.skillId === "s6b")!.at });
  const marks = k.log.length;
  answerProbe(doc, k, "math", check.id, "b6", "wrong", "parent");
  assert.equal(statusOf(k, "b6"), null);
  assert.equal(k.log.length, marks);
});

test("all wrong suggests a level down; nothing moves until the parent accepts", () => {
  const doc = fixture();
  const k = kid("2014-03-01");
  setUpPlacement(doc, k, TODAY);
  const check = latestCheck(k, "math")!;
  answerProbe(doc, k, "math", check.id, check.probes[0].skillId, "wrong", "parent");
  assert.equal(suggestionFor(doc, k, "math"), null, "not until all 3 are answered");
  for (const p of check.probes.slice(1)) answerProbe(doc, k, "math", check.id, p.skillId, "wrong", "parent");
  const s = suggestionFor(doc, k, "math")!;
  assert.deepEqual([s.kind, s.to], ["down", "g1"]);
  assert.equal(k.placement!.math.level, "g6", "only a suggestion");
  resolveSuggestion(doc, k, s, "accept", TODAY);
  assert.equal(k.placement!.math.level, "g1");
  assert.equal(check.resolved, "down");
  const next = latestCheck(k, "math")!;
  assert.deepEqual([next.level, next.probes.map((p) => p.skillId)], ["g1", ["g1a", "g1b"]]);
  // Dismissing leaves everything where it was.
  for (const p of next.probes) answerProbe(doc, k, "math", next.id, p.skillId, "wrong", "parent");
  resolveSuggestion(doc, k, suggestionFor(doc, k, "math")!, "dismiss", TODAY);
  assert.deepEqual([k.placement!.math.level, next.resolved, suggestionFor(doc, k, "math")], ["g1", "dismissed", null]);
});

test("all right offers an optional check a level up, and passing it offers the move up", () => {
  const doc = fixture();
  const k = kid("2020-06-01"); // 6: K
  setUpPlacement(doc, k, TODAY);
  assert.equal(k.placement!.math.level, "k");
  const check = latestCheck(k, "math")!;
  for (const p of check.probes) answerProbe(doc, k, "math", check.id, p.skillId, "right", "parent");
  const s = suggestionFor(doc, k, "math")!;
  assert.deepEqual([s.kind, s.to, s.moveTo], ["up", "g1", null]);
  resolveSuggestion(doc, k, s, "accept", TODAY);
  assert.equal(k.placement!.math.level, "k", "the check up is only a check");
  const up = latestCheck(k, "math")!;
  assert.equal(up.level, "g1");
  for (const p of up.probes) answerProbe(doc, k, "math", up.id, p.skillId, "right", "parent");
  const s2 = suggestionFor(doc, k, "math")!;
  assert.deepEqual([s2.kind, s2.to, s2.moveTo], ["up", "g6", "g1"]);
  resolveSuggestion(doc, k, s2, "moveOnly", TODAY);
  assert.deepEqual([k.placement!.math.level, up.resolved], ["g1", "moved-up"]);
  // The child's choices follow the subject's own level; reading still follows their age.
  assert.equal(levelFor(k, TODAY, "math").level, "g1");
  assert.equal(levelFor(k, TODAY, "reading-writing").level, "k");
});

test("a mix means stay, and missing everything on a check up means stay too", () => {
  const doc = fixture();
  const k = kid("2020-06-01");
  setUpPlacement(doc, k, TODAY);
  const check = latestCheck(k, "math")!;
  answerProbe(doc, k, "math", check.id, check.probes[0].skillId, "right", "parent");
  for (const p of check.probes.slice(1)) answerProbe(doc, k, "math", check.id, p.skillId, "wrong", "parent");
  const s = suggestionFor(doc, k, "math")!;
  assert.equal(s.kind, "stay");
  resolveSuggestion(doc, k, s, "accept", TODAY);
  assert.deepEqual([k.placement!.math.level, check.resolved], ["k", "stay"]);
  const up = startCheck(doc, k, "math", "g1", TODAY)!;
  for (const p of up.probes) answerProbe(doc, k, "math", up.id, p.skillId, "wrong", "parent");
  assert.equal(suggestionFor(doc, k, "math")!.kind, "stay", "not ready for 1st grade yet: stay at K, not down");
  // At the bottom of what is written, all wrong stays too.
  const y = kid("2023-06-01");
  setUpPlacement(doc, y, TODAY);
  const r = latestCheck(y, "reading-writing")!;
  for (const p of r.probes) answerProbe(doc, y, "reading-writing", r.id, p.skillId, "wrong", "parent");
  assert.equal(suggestionFor(doc, y, "reading-writing")!.kind, "stay");
});

test("placement never locks a skill: anything with its prerequisites met stays open", () => {
  const doc = fixture();
  const k = kid("2014-03-01");
  setSubjectLevel(k, "math", "age5");
  k.progress.kb1 = { status: "mastered", date: TODAY };
  // Placed at Around 5 in math, a 6th grade skill whose prerequisite is mastered is still offered.
  const open = choices(doc, k, TODAY).map((c) => c.skill.id);
  assert.ok(open.includes("b6"), open.join());
});

test("placement is kept by the store, merges and backups", () => {
  const doc = fixture();
  const store = createStore(memory());
  const k = kid("2014-03-01");
  setUpPlacement(doc, k, TODAY);
  store.saveKid(k);
  const saved = store.data().kids[0];
  assert.deepEqual(saved.placement, k.placement);
  const again = createStore(memory());
  again.restore(store.backup());
  assert.deepEqual(again.data().kids[0].placement, k.placement);
  // The built-in curriculum places an older child at their grade: math has skills through 12th grade.
  const older = kid("2014-03-01");
  setUpPlacement(preK(), older, TODAY);
  const math = latestCheck(older, "math")!;
  assert.deepEqual([math.wanted, math.level, math.probes.length], ["g6", "g6", 3]);
});

test("the public-school floor tracks each subject against the end of the grade school would have them in", () => {
  const doc = fixture();
  const k = kid("2020-09-01"); // K in 2026-27 under the August 15 cutoff
  const r = floorReport(doc, k, TODAY)!;
  assert.deepEqual([r.grade, r.level, r.start, r.deadline, r.passed], [0, "k", "2026-08-15", "2027-06-01", false]);
  assert.equal(r.daysLeft, 169);
  const math = r.subjects.find((s) => s.key === "math")!;
  assert.deepEqual([math.total, math.done, math.state, math.behindBy], [4, 0, "behind", 2], "K floor: k1, k2, k3, kb1; 121 of 290 days through");
  assert.match(floorLine(r, math), /^Behind by 2 skills · 6 months left · under 1 skill a week to finish 4 skills$/);
  assert.equal(r.subjects.find((s) => s.key === "reading-writing")!.state, "none", "levels before K are not the floor");
  for (const id of ["k1", "k2"]) k.progress[id] = { status: "mastered", date: TODAY };
  assert.equal(floorReport(doc, k, TODAY)!.subjects.find((s) => s.key === "math")!.state, "on-track");
  k.progress.k3 = { status: "mastered", date: TODAY };
  const ahead = floorReport(doc, k, TODAY)!.subjects.find((s) => s.key === "math")!;
  assert.deepEqual([ahead.state, ahead.aheadBy], ["ahead", 1]);
  k.progress.kb1 = { status: "mastered", date: TODAY };
  assert.equal(floorReport(doc, k, TODAY)!.subjects.find((s) => s.key === "math")!.state, "done");
  // Before the K year starts nothing is expected yet; in later grades the floor includes the ones before.
  const early = floorReport(doc, kid("2021-12-01"), TODAY)!;
  assert.deepEqual([early.grade, early.deadline, early.subjects.find((s) => s.key === "math")!.state], [0, "2028-06-01", "on-track"]);
  const second = floorReport(doc, kid("2018-10-01"), TODAY)!; // 2nd grade by the cutoff
  assert.deepEqual([second.grade, second.subjects.find((s) => s.key === "math")!.total], [2, 6]);
  const grown = floorReport(doc, kid("1990-01-01"), TODAY)!;
  assert.deepEqual([grown.grade, grown.passed], [12, true]);
  assert.equal(floorReport(doc, kid(""), TODAY), null);
});
