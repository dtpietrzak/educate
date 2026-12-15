import test from "node:test";
import assert from "node:assert/strict";
import "./setup.ts";
import { rawSubjects } from "./setup.ts";
import { preK } from "../src/app/builtin.ts";
import { ageInMonths, approxAge, bandOrder, bandTitle, compareBands, gradeFor, gradeYear, kindergartenYear, LEVEL_ICON, LEVEL_LIST, LEVEL_TITLE, levelForAge, levelForGrade, positionFor, SCHOOL_CUTOFF } from "../src/app/levels.ts";
import { forecast } from "../src/app/forecast.ts";
import { addArea, bandsOf, choices, emptyCurriculum, layoutTree, mark, migrateStages, parseCurriculum, places, saveSkill, newActivity, type CurriculumDoc, type Kid } from "../src/app/model.ts";
import { createStore } from "../src/app/store.ts";

const kid = (birthdate = ""): Kid => ({ id: "k", name: "Test", birthdate, avatar: "", color: "#000000", curriculumId: "x", progress: {}, log: [] });
const memory = () => {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() };
};
const AGE: Record<string, number> = { age3: 3, age4: 4, age5: 5 };
/** Turns a current document back into what the app saved before levels: chapters named by age. */
const asOld = (doc: CurriculumDoc) => ({
  ...structuredClone(doc),
  chapters: doc.chapters.map(({ level, step, ...c }) => ({ ...c, stage: AGE[level] })),
});
/** Only the ages 3 to 5 part of a document: all that the old saved copies and files had. */
const early = (doc: CurriculumDoc): CurriculumDoc => {
  const d = structuredClone(doc);
  d.chapters = d.chapters.filter((c) => c.level.startsWith("age"));
  const chapters = new Set(d.chapters.map((c) => c.id));
  d.courses = d.courses.map((c) => ({ ...c, chapters: c.chapters.filter((id) => chapters.has(id)) })).filter((c) => c.chapters.length);
  const lessons = new Set(d.chapters.flatMap((c) => c.lessons));
  d.lessons = d.lessons.filter((l) => lessons.has(l.id));
  const skills = new Set(d.lessons.flatMap((l) => l.teaches));
  d.skills = d.skills.filter((sk) => skills.has(sk.id));
  return d;
};
/** Turns a current document back into what commit 3926f82 saved: one "prek" level with steps 3, 4 and 5. */
const asPrek = (doc: CurriculumDoc) => ({
  ...structuredClone(doc),
  chapters: doc.chapters.map(({ level, step, ...c }) => ({ ...c, level: "prek", step: AGE[level] })),
});

test("the ladder runs Up to 3, Around 4, Around 5, K, 1st to 12th grade, undergrad, grad, PhD", () => {
  assert.deepEqual(LEVEL_LIST, ["age3", "age4", "age5", "k", ...Array.from({ length: 12 }, (_, i) => "g" + (i + 1)), "undergrad", "grad", "phd"]);
  assert.equal(LEVEL_LIST.length, 19);
  assert.deepEqual(LEVEL_LIST.slice(0, 5).map((l) => LEVEL_TITLE[l]), ["Up to 3", "Around 4", "Around 5", "Kindergarten", "1st grade"]);
  assert.deepEqual(LEVEL_LIST.slice(-5).map((l) => LEVEL_TITLE[l]), ["11th grade", "12th grade", "Undergrad", "Grad", "PhD"]);
  assert.deepEqual(["age3", "age4", "age5"].map((l) => LEVEL_ICON[l as "age3"]), ["🌙", "🪐", "🌟"]);
  assert.deepEqual(["g2", "age5", "phd", "k", "age3"].map((l) => ({ level: l as any, step: 0 })).sort(compareBands).map((b) => b.level), ["age3", "age5", "k", "g2", "phd"]);
  assert.equal(bandTitle({ level: "age3", step: 0 }), "Up to 3");
  assert.equal(bandTitle({ level: "age5", step: 0 }), "Around 5");
  assert.equal(bandTitle({ level: "g3", step: 2 }), "3rd grade · Step 2");
  assert.ok(bandOrder({ level: "age5", step: 9 }) < bandOrder({ level: "k", step: 0 }));
  assert.deepEqual(["age3", "age4", "age5", "k", "g1", "g12", "undergrad"].map((l) => approxAge({ level: l as any, step: 0 })), [3, 4, 5, 5, 6, 17, 19]);
});

test("the school calendar uses the stricter August 15 cutoff (Tennessee's): K at 5 by then, then a grade a year", () => {
  assert.deepEqual(SCHOOL_CUTOFF, { month: 8, day: 15 });
  const on = (born: string, today: string) => gradeFor(born, today);
  assert.equal(on("2021-06-01", "2026-12-14"), 0, "5 by August 15: kindergarten");
  assert.equal(on("2021-08-15", "2026-12-14"), 0, "turning 5 on the cutoff counts");
  assert.equal(on("2021-08-10", "2026-12-14"), 0, "between Indiana's and Tennessee's cutoffs: the stricter one puts them in K");
  assert.equal(on("2021-08-16", "2026-12-14"), -1, "turning 5 a day later waits a year");
  assert.equal(on("2020-08-14", "2026-12-14"), 1, "6 by August 15: first grade");
  assert.equal(on("2014-03-01", "2026-12-14"), 7, "12 in March: 7th grade");
  // The school year turns over on the cutoff.
  assert.equal(on("2021-06-01", "2026-08-14"), -1);
  assert.equal(on("2021-06-01", "2026-08-15"), 0);
  assert.equal(gradeFor("", "2026-12-14"), null);
  assert.equal(kindergartenYear("2021-08-10"), 2026);
  assert.equal(kindergartenYear("2021-08-10", { month: 8, day: 1 }), 2027, "Indiana's cutoff alone would give a year more");
  assert.deepEqual(gradeYear("2020-09-01", 0), { start: "2026-08-15", end: "2027-06-01" });
  assert.deepEqual(gradeYear("2020-09-01", 12), { start: "2038-08-15", end: "2039-06-01" });
  assert.deepEqual([-3, -1, 0, 1, 6, 12, 13, 20].map(levelForGrade), ["age5", "age5", "k", "g1", "g6", "g12", "g12", "g12"]);
});

test("a child's starting level comes from their real age in months, not the school cutoff", () => {
  const today = "2026-12-14";
  assert.equal(ageInMonths("2022-12-15", today), 47);
  assert.equal(ageInMonths("2022-12-14", today), 48);
  assert.equal(ageInMonths("2027-01-01", today), null);
  const at = (born: string | undefined) => levelForAge(born, today);
  assert.equal(at(undefined), "age3");
  assert.equal(at("2023-06-01"), "age3", "3 and a half");
  assert.equal(at("2022-12-15"), "age3", "a day short of 4");
  assert.equal(at("2022-12-14"), "age4", "4 today");
  assert.equal(at("2021-12-15"), "age4", "4 and 11 months");
  assert.equal(at("2021-06-01"), "age5", "5 and a half: Around 5, even though school would already call this K");
  assert.equal(at("2020-12-14"), "k", "6");
  assert.equal(at("2019-06-01"), "g1", "7");
  assert.equal(at("2014-03-01"), "g6", "12");
  assert.equal(at("2008-01-01"), "g12", "18");
  assert.equal(at("1990-01-01"), "g12", "never past 12th on age alone");
  assert.deepEqual(positionFor("2021-06-01", today), { level: "age5", step: 0 });
});

test("old numeric stages 3, 4 and 5 become Up to 3, Around 4 and Around 5", () => {
  const files = rawSubjects.map((r) => parseCurriculum(structuredClone(r)));
  for (const f of files) {
    const old = asOld(early(f));
    assert.ok(old.chapters.every((c: any) => [3, 4, 5].includes(c.stage) && c.level === undefined));
    const copy = structuredClone(old);
    const migrated = parseCurriculum(old);
    assert.deepEqual(old, copy, "the input is not changed");
    assert.deepEqual(migrated, early(f), f.subject!.slug + " reads the same as the new file");
    for (const c of migrated.chapters) assert.ok(["age3", "age4", "age5"].includes(c.level) && c.step === undefined && !("stage" in c));
  }
  // The joined built-in, as an old install saved it.
  const saved = asOld(early(preK()));
  const doc = parseCurriculum(saved);
  assert.deepEqual(places(doc).map((p) => [p.skill.id, p.level, p.step]), places(early(preK())).map((p) => [p.skill.id, p.level, p.step]));
  assert.deepEqual(doc.skills.map((s) => s.id), early(preK()).skills.map((s) => s.id), "skill ids are untouched");
  // Already on the ladder: handed back as it is.
  const now = preK();
  assert.equal(migrateStages(now), now);
});

test("Pre-K steps 3, 4 and 5 from the one-Pre-K-level files become their own age levels", () => {
  for (const f of rawSubjects.map((r) => parseCurriculum(structuredClone(r)))) {
    const old = asPrek(early(f));
    const copy = structuredClone(old);
    assert.deepEqual(parseCurriculum(old), early(f), f.subject!.slug + " reads the same as the new file");
    assert.deepEqual(old, copy, "the input is not changed");
  }
  // A "prek" chapter with no step, or one that was never used, was the year before K: Around 5.
  assert.equal((migrateStages({ chapters: [{ id: "c", title: "x", level: "prek", lessons: [] }] }) as any).chapters[0].level, "age5");
  assert.equal((migrateStages({ chapters: [{ id: "c", title: "x", level: "prek", step: 9, lessons: [] }] }) as any).chapters[0].level, "age5");
  // Old saved copies on this device, and old backups, load too.
  const storage = memory();
  storage.setItem("educate:t1:data", JSON.stringify({ owner: "device", curriculums: [asPrek(early(preK()))], kids: [], classrooms: [], deleted: {} }));
  const [doc] = createStore(storage).data().curriculums;
  assert.deepEqual(places(doc).map((p) => [p.skill.id, p.level]), places(early(preK())).map((p) => [p.skill.id, p.level]));
  const restored = createStore(memory());
  restored.restore({ format: "educate/backup", specVersion: 1, kids: [], curriculums: [asPrek(early(preK()))], classrooms: [] });
  assert.ok(restored.data().curriculums[0].chapters.every((c) => ["age3", "age4", "age5"].includes(c.level)));
});

test("a saved copy from before levels is read as the age levels when the app loads it", () => {
  const storage = memory();
  const store = createStore(storage);
  const old = asOld(early(preK()));
  storage.setItem("educate:t1:data", JSON.stringify({ owner: "device", curriculums: [old], kids: [], classrooms: [], deleted: {} }));
  const [doc] = store.data().curriculums;
  assert.ok(doc.chapters.every((c) => ["age3", "age4", "age5"].includes(c.level) && !("stage" in c)));
  assert.equal(places(doc).length, early(preK()).skills.length);
  assert.equal(doc.id, "educate-prek");
  // A child's marks are by skill id, and still count.
  const k = kid();
  mark(k, "prek-math-onetwo", "mastered");
  assert.equal(places(doc).find((p) => p.skill.id === "prek-math-onetwo")?.level, places(early(preK())).find((p) => p.skill.id === "prek-math-onetwo")?.level);
  // The stored text itself is not rewritten just by reading.
  assert.match(storage.getItem("educate:t1:data")!, /"stage"/);
  // Saving writes the new form.
  store.saveCurriculum(doc);
  assert.doesNotMatch(storage.getItem("educate:t1:data")!, /"stage"/);
  // A backup file from before levels restores too.
  const restored = createStore(memory());
  restored.restore({ format: "educate/backup", specVersion: 1, kids: [], curriculums: [old], classrooms: [] });
  assert.ok(restored.data().curriculums[0].chapters.every((c) => ["age3", "age4", "age5"].includes(c.level)));
});

test("files with a stage that never existed, or a level this app doesn't know, are refused", () => {
  const base = () => structuredClone(rawSubjects[0]) as any;
  const bad = (f: (d: any) => void) => { const d = base(); f(d); assert.throws(() => parseCurriculum(d)); };
  bad((d) => { delete d.chapters[0].level; delete d.chapters[0].step; d.chapters[0].stage = 7; });
  bad((d) => { d.chapters[0].level = "g13"; });
  bad((d) => { d.chapters[0].level = "age6"; });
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
  const a = add("Counts", "age4");
  const b = add("Adds", "g1", [a]);
  const c = add("Limits", "g12", [b]);
  const d = add("Proofs", "undergrad", [c]);
  assert.deepEqual(bandsOf(places(doc)).map((x) => x.level), ["age4", "g1", "g12", "undergrad"]);
  assert.deepEqual(doc.chapters.map((x) => x.title), ["Around 4", "1st grade", "12th grade", "Undergrad"]);
  const { nodes, bands } = layoutTree(doc, course.id);
  assert.equal(bands.length, 4);
  assert.deepEqual(bands.map((x) => x.level), ["age4", "g1", "g12", "undergrad"]);
  assert.equal(new Set(nodes.map((n) => n.col)).size, 4);
  // A forecast has a stop for each level that has skills, along the ladder, and none for the rest.
  const f = forecast(doc, kid("2023-06-01"), "2026-12-14");
  assert.deepEqual(f.grades.map((g) => g.band.level), ["age4", "g1", "g12", "undergrad"]);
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
