import test from "node:test";
import assert from "node:assert/strict";
import "./setup.ts";
import { rawSubjects } from "./setup.ts";
import { preK } from "../src/app/builtin.ts";
import { bandOrder, bandTitle, compareBands, gradeFor, LEVEL_LIST, LEVEL_TITLE, levelForGrade, positionFor } from "../src/app/levels.ts";
import { forecast } from "../src/app/forecast.ts";
import { addArea, bandsOf, choices, emptyCurriculum, layoutTree, mark, migrateStages, parseCurriculum, places, saveSkill, newActivity, type CurriculumDoc, type Kid } from "../src/app/model.ts";
import { createStore } from "../src/app/store.ts";

const kid = (birthdate = ""): Kid => ({ id: "k", name: "Test", birthdate, avatar: "", color: "#000000", curriculumId: "x", progress: {}, log: [] });
const memory = () => {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() };
};
/** Turns a current document back into what the app saved before levels: chapters named by age. */
const asOld = (doc: CurriculumDoc) => ({
  ...structuredClone(doc),
  chapters: doc.chapters.map(({ level, step, ...c }) => ({ ...c, stage: step })),
});

test("the ladder runs Pre-K, K, 1st to 12th grade, undergrad, grad, PhD", () => {
  assert.deepEqual(LEVEL_LIST, ["prek", "k", ...Array.from({ length: 12 }, (_, i) => "g" + (i + 1)), "undergrad", "grad", "phd"]);
  assert.equal(LEVEL_LIST.length, 17);
  assert.deepEqual(LEVEL_LIST.map((l) => LEVEL_TITLE[l]).filter((_, i) => [0, 1, 2, 3, 4, 12, 13, 14, 15, 16].includes(i)),
    ["Pre-K", "Kindergarten", "1st grade", "2nd grade", "3rd grade", "11th grade", "12th grade", "Undergrad", "Grad", "PhD"]);
  assert.deepEqual(["g2", "prek", "phd", "k"].map((l) => ({ level: l as any, step: 0 })).sort(compareBands).map((b) => b.level), ["prek", "k", "g2", "phd"]);
  assert.equal(bandTitle({ level: "prek", step: 3 }), "Pre-K · Around 3");
  assert.equal(bandTitle({ level: "prek", step: 5 }), "Pre-K · Ready for K");
  assert.equal(bandTitle({ level: "g3", step: 0 }), "3rd grade");
  assert.ok(bandOrder({ level: "prek", step: 5 }) < bandOrder({ level: "k", step: 0 }));
});

test("age maps to grade the usual US way: K at 5 by the cutoff, then a grade a year", () => {
  const on = (born: string, today: string) => gradeFor(born, today);
  assert.equal(on("2021-06-01", "2026-12-14"), 0, "5 by August 1: kindergarten");
  assert.equal(on("2021-08-01", "2026-12-14"), 0, "turning 5 on the cutoff counts");
  assert.equal(on("2021-08-02", "2026-12-14"), -1, "turning 5 a day later waits a year");
  assert.equal(on("2020-07-31", "2026-12-14"), 1, "6 by August 1: first grade");
  assert.equal(on("2014-03-01", "2026-12-14"), 7, "12 in March: 7th grade");
  // The school year turns over on the cutoff.
  assert.equal(on("2021-06-01", "2026-07-31"), -1);
  assert.equal(on("2021-06-01", "2026-08-01"), 0);
  assert.equal(gradeFor("", "2026-12-14"), null);
  assert.deepEqual([-3, -1, 0, 1, 6, 12, 13, 20].map(levelForGrade), ["prek", "prek", "k", "g1", "g6", "g12", "g12", "g12"]);
});

test("a child's usual place is Pre-K by age, then their grade, and never past 12th", () => {
  const today = "2026-12-14";
  assert.deepEqual(positionFor(undefined, today), { level: "prek", step: 3 });
  assert.deepEqual(positionFor("2023-06-01", today), { level: "prek", step: 3 });
  assert.deepEqual(positionFor("2022-06-01", today), { level: "prek", step: 4 });
  assert.deepEqual(positionFor("2021-09-01", today), { level: "prek", step: 5 });
  assert.deepEqual(positionFor("2021-06-01", today), { level: "k", step: 0 });
  assert.deepEqual(positionFor("2013-06-01", today), { level: "g8", step: 0 });
  assert.deepEqual(positionFor("1990-01-01", today), { level: "g12", step: 0 });
});

test("old numeric stages 3, 4 and 5 become Pre-K, keeping the number as the step", () => {
  const files = rawSubjects.map((r) => parseCurriculum(structuredClone(r)));
  for (const f of files) {
    const old = asOld(f);
    assert.ok(old.chapters.every((c: any) => [3, 4, 5].includes(c.stage) && c.level === undefined));
    const copy = structuredClone(old);
    const migrated = parseCurriculum(old);
    assert.deepEqual(old, copy, "the input is not changed");
    assert.deepEqual(migrated, f, f.subject!.slug + " reads the same as the new file");
    for (const c of migrated.chapters) assert.ok(c.level === "prek" && [3, 4, 5].includes(c.step!) && !("stage" in c));
  }
  // The joined built-in, as an old install saved it.
  const saved = asOld(preK());
  const doc = parseCurriculum(saved);
  assert.deepEqual(places(doc).map((p) => [p.skill.id, p.level, p.step]), places(preK()).map((p) => [p.skill.id, p.level, p.step]));
  assert.deepEqual(doc.skills.map((s) => s.id), preK().skills.map((s) => s.id), "skill ids are untouched");
  // Already on the ladder: handed back as it is.
  const now = preK();
  assert.equal(migrateStages(now), now);
});

test("a saved copy from before levels is read as Pre-K when the app loads it", () => {
  const storage = memory();
  const store = createStore(storage);
  const old = asOld(preK());
  storage.setItem("educate:t1:data", JSON.stringify({ owner: "device", curriculums: [old], kids: [], classrooms: [], deleted: {} }));
  const [doc] = store.data().curriculums;
  assert.ok(doc.chapters.every((c) => c.level === "prek" && !("stage" in c)));
  assert.equal(places(doc).length, preK().skills.length);
  assert.equal(doc.id, "educate-prek");
  // A child's marks are by skill id, and still count.
  const k = kid();
  mark(k, "prek-math-onetwo", "mastered");
  assert.equal(places(doc).find((p) => p.skill.id === "prek-math-onetwo")?.level, "prek");
  // The stored text itself is not rewritten just by reading.
  assert.match(storage.getItem("educate:t1:data")!, /"stage"/);
  // Saving writes the new form.
  store.saveCurriculum(doc);
  assert.doesNotMatch(storage.getItem("educate:t1:data")!, /"stage"/);
  // A backup file from before levels restores too.
  const restored = createStore(memory());
  restored.restore({ format: "educate/backup", specVersion: 1, kids: [], curriculums: [old], classrooms: [] });
  assert.ok(restored.data().curriculums[0].chapters.every((c) => c.level === "prek"));
});

test("files with a stage that never existed, or a level this app doesn't know, are refused", () => {
  const base = () => structuredClone(rawSubjects[0]) as any;
  const bad = (f: (d: any) => void) => { const d = base(); f(d); assert.throws(() => parseCurriculum(d)); };
  bad((d) => { delete d.chapters[0].level; delete d.chapters[0].step; d.chapters[0].stage = 7; });
  bad((d) => { d.chapters[0].level = "g13"; });
  bad((d) => { d.chapters[0].level = 3; });
  bad((d) => { d.chapters[0].step = -1; });
  bad((d) => { d.chapters[0].step = 1.5; });
  bad((d) => { delete d.chapters[0].level; });
  const ok = base();
  ok.chapters[0].level = "g12";
  delete ok.chapters[0].step;
  assert.equal(parseCurriculum(ok).chapters[0].level, "g12");
});

test("levels with no skills are not drawn or listed", () => {
  const doc = emptyCurriculum("Ladder");
  const course = addArea(doc, "Math", "🔢", "#3a86c8");
  assert.equal(doc.chapters.length, 0, "a new area starts with no chapters");
  const add = (title: string, level: any, requires: string[] = [], step?: number) =>
    saveSkill(doc, null, { title, icon: "x", requires, courseId: course.id, level, step, blocks: [newActivity({ instructions: "do" })] });
  const a = add("Counts", "prek", [], 4);
  const b = add("Adds", "g1", [a]);
  const c = add("Limits", "g12", [b]);
  const d = add("Proofs", "undergrad", [c]);
  assert.deepEqual(bandsOf(places(doc)).map((x) => x.level), ["prek", "g1", "g12", "undergrad"]);
  assert.deepEqual(doc.chapters.map((x) => x.title), ["Around 4", "1st grade", "12th grade", "Undergrad"]);
  const { nodes, bands } = layoutTree(doc, course.id);
  assert.equal(bands.length, 4);
  assert.deepEqual(bands.map((x) => x.level), ["prek", "g1", "g12", "undergrad"]);
  assert.equal(new Set(nodes.map((n) => n.col)).size, 4);
  // A forecast has a stop for each level that has skills, along the ladder, and none for the rest.
  const f = forecast(doc, kid("2023-06-01"), "2026-12-14");
  assert.deepEqual(f.grades.map((g) => g.band.level), ["prek", "g1", "g12", "undergrad"]);
  assert.ok(f.grades.every((g, i) => i === 0 || g.weeks! >= f.grades[i - 1].weeks!));
  assert.ok(d);
});

test("levels order the path but never lock it: prerequisites decide what a child can do", () => {
  const doc = emptyCurriculum("Ladder");
  const course = addArea(doc, "Math", "🔢", "#3a86c8");
  const add = (title: string, level: any, requires: string[] = []) =>
    saveSkill(doc, null, { title, icon: "x", requires, courseId: course.id, level, blocks: [newActivity({ instructions: "do" })] });
  const k = add("K skill", "k");
  const g5 = add("5th grade skill", "g5", [k]);
  const young = kid("2023-06-01"); // 3 years old
  // Nothing before it: a 3-year-old is offered the K skill first, not blocked.
  assert.deepEqual(choices(doc, young, "2026-12-14").map((c) => c.skill.id), [k]);
  // Mastering it opens the 5th grade skill at once, whatever the child's age.
  mark(young, k, "mastered");
  assert.deepEqual(choices(doc, young, "2026-12-14").map((c) => c.skill.id), [g5]);
  // Among open skills, the earlier level comes first, even for a grown child.
  const other = add("2nd grade skill", "g2");
  const older = kid("2014-03-01");
  const open = emptyCurriculum("o");
  const area = addArea(open, "A", "x", "#000000");
  const mk = (t: string, level: any) => saveSkill(open, null, { title: t, icon: "x", requires: [], courseId: area.id, level, blocks: [newActivity({ instructions: "do" })] });
  const late = mk("late", "g9");
  const early = mk("early", "g3");
  assert.deepEqual(choices(open, older, "2026-12-14").map((c) => c.skill.id), [early]);
  assert.deepEqual(choices(open, kid("2023-06-01"), "2026-12-14").map((c) => c.skill.id), [early], "skills past the child's level are offered after the ones at or before it");
  assert.ok(late && other);
});
