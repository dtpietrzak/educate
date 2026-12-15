// The K-12 math tree and its two curricula, Math (traditional) and Math (integrated).
import test from "node:test";
import assert from "node:assert/strict";
import { curriculumFiles, rawSubjects } from "./setup.ts";
import { preK } from "../src/app/builtin.ts";
import { bandOrder, SCHOOL_LEVELS } from "../src/app/levels.ts";
import {
  activeCourseIds, choiceGroups, chosenCourse, curriculaOf, curriculumFor, kidPlaces, mark, parseCurriculum, places, type CurriculumDoc, type Kid,
} from "../src/app/model.ts";
import { latestCheck, masterWithPrerequisites, setChoice, setCurriculum, setUpPlacement, subjectPlaces } from "../src/app/placement.ts";
import { floorReport } from "../src/app/floor.ts";
import { bundleSubjects, extractSubject, replaceSubject } from "../src/app/subjects.ts";

const TODAY = "2026-12-14";
const TRAD = "math-traditional", INT = "math-integrated";
const kid = (birthdate: string, curriculum?: string): Kid => ({
  id: "k", name: "Test", birthdate, avatar: "", color: "#000000", curriculumId: "educate-prek", progress: {}, log: [],
  ...(curriculum ? { placement: { math: { level: "k", checks: [], curriculum } } } : {}),
});
const math = (doc: CurriculumDoc) => places(doc).filter((p) => p.course.subject === "math");
const raw = (name: string) => rawSubjects[curriculumFiles.indexOf("math/" + name + ".json")] as CurriculumDoc;

test("math is two curricula that share everything up to 8th grade and the 4th-year courses", () => {
  assert.deepEqual([raw("shared").shared, raw("traditional").variant, raw("traditional").default, raw("integrated").variant], [true, "traditional", true, "integrated"]);
  const doc = preK();
  assert.deepEqual(curriculaOf(doc, "math").map((c) => [c.id, c.title, !!c.default]), [[TRAD, "Math (traditional)", true], [INT, "Math (integrated)", false]]);
  assert.ok(curriculaOf(doc, "math").every((c) => c.summary.length > 20));
  assert.equal(curriculumFor(doc, kid("2015-01-01"), "math")?.id, TRAD, "traditional is the default");
  assert.equal(curriculumFor(doc, kid("2015-01-01"), "art"), undefined, "a subject with one file has nothing to choose");
  const own = (id: string) => doc.courses.filter((c) => c.curricula?.includes(id)).map((c) => c.id);
  assert.deepEqual(own(TRAD), ["math-alg1", "math-geometry", "math-alg2"]);
  assert.deepEqual(own(INT), ["math-int1", "math-int2", "math-int3"]);
  // High school after the shared K-8 areas, and the 4th-year courses after both.
  const order = doc.courses.filter((c) => c.subject === "math").map((c) => c.id);
  assert.ok(order.indexOf("math-sp") < order.indexOf("math-alg1") && order.indexOf("math-int3") < order.indexOf("math-precalc"));
  // Each shared skill is written once, so a child who switches keeps every mark.
  const ids = math(doc).map((p) => p.skill.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("every level from K to 12th grade has math skills in both curricula, roughly one per cluster", () => {
  const doc = preK();
  for (const id of [TRAD, INT]) {
    const mine = kidPlaces(doc, kid("2015-01-01", id)).filter((p) => p.course.subject === "math");
    for (const level of SCHOOL_LEVELS) {
      const n = mine.filter((p) => p.level === level).length;
      assert.ok(n >= 12 && n <= 60, id + " " + level + ": " + n + " skills");
    }
    const hs = (l: string) => new Set(mine.filter((p) => p.level === l).map((p) => p.course.id));
    assert.deepEqual([...hs("g9")], [id === TRAD ? "math-alg1" : "math-int1"]);
    assert.deepEqual([...hs("g11")], [id === TRAD ? "math-alg2" : "math-int3"]);
  }
});

test("the math tree has no loops, every prerequisite resolves and comes no later than the skill", () => {
  const doc = parseCurriculum(JSON.parse(JSON.stringify(preK()))); // refuses loops
  const at = new Map(places(doc).map((p) => [p.skill.id, p]));
  for (const p of math(doc)) for (const r of p.skill.requires) {
    assert.ok(at.has(r), p.skill.id + " needs missing " + r);
    assert.ok(bandOrder(at.get(r)!) <= bandOrder(p), p.skill.id + " needs a later skill " + r);
  }
  // K skills build on the age 3 to 5 ones where they fit.
  assert.ok(math(doc).filter((p) => p.level === "k").some((p) => p.skill.requires.some((r) => at.get(r)?.level === "age5")));
});

test("each curriculum stands on its own: a prerequisite outside it is only ever the other curriculum's version", () => {
  const doc = preK();
  for (const [id, other] of [[TRAD, INT], [INT, TRAD]]) {
    const mine = new Set(kidPlaces(doc, kid("2015-01-01", id)).map((p) => p.skill.id));
    const theirs = new Set(places(doc).filter((p) => p.course.curricula?.includes(other)).map((p) => p.skill.id));
    for (const p of places(doc).filter((p) => mine.has(p.skill.id))) {
      const outside = p.skill.requires.filter((r) => !mine.has(r));
      assert.ok(outside.every((r) => theirs.has(r)), p.skill.id + " needs " + outside.join(", "));
      if (outside.length) assert.ok(p.skill.requires.some((r) => mine.has(r)), p.skill.id + " still builds on something in " + id);
    }
  }
});

test("every K-12 math skill names the Indiana or Tennessee standards it comes from", () => {
  for (const p of math(preK())) {
    if (p.level.startsWith("age")) { assert.equal(p.skill.standards, undefined); continue; }
    assert.ok(p.skill.standards?.length, p.skill.id + " has standards");
    for (const s of p.skill.standards!) assert.match(s, /^(IN|TN) [0-9A-Z]+(\.[0-9A-Za-z]+)+$/, p.skill.id);
  }
  const doc = preK();
  assert.throws(() => parseCurriculum({ ...doc, skills: [{ ...doc.skills[0], standards: "IN K.NS.1" }, ...doc.skills.slice(1)] }));
});

test("the 4th-year courses are alternatives: one counts, picked or else the one with most learned", () => {
  const doc = preK();
  const k = kid("2008-10-01"); // 12th grade in 2026-27
  const [g] = choiceGroups(doc, k);
  assert.deepEqual([g.group, g.title, g.courses.map((c) => c.id)], ["math-fourth", "4th-year course", ["math-precalc", "math-calc", "math-stats", "math-qr", "math-finite"]]);
  assert.ok(places(doc).filter((p) => g.courses.includes(p.course)).every((p) => p.level === "g12"));
  assert.equal(chosenCourse(doc, k, g).id, "math-precalc", "the first when nothing is learned");
  mark(k, "math-stat-design", "mastered");
  assert.equal(chosenCourse(doc, k, g).id, "math-stats", "else the one with most learned");
  setChoice(doc, k, "math-fourth", "math-calc", TODAY);
  assert.equal(chosenCourse(doc, k, g).id, "math-calc", "a pick wins");
  const active = activeCourseIds(doc, k);
  assert.ok(active.has("math-calc") && !active.has("math-precalc") && !active.has("math-stats"));
  setChoice(doc, k, "math-fourth", null, TODAY);
  assert.equal(k.placement?.math.choices, undefined);
});

test("the floor counts only the curriculum a child follows, and one 4th-year course", () => {
  const doc = preK();
  const count = (id: string) => places(doc).filter((p) => p.course.id === id).length;
  const k8 = math(doc).filter((p) => !p.course.curricula && !p.course.choice && !p.level.startsWith("age")).length;
  const ninth = (id?: string) => floorReport(doc, kid("2012-03-01", id), TODAY)!.subjects.find((s) => s.key === "math")!;
  const t = ninth();
  assert.equal(floorReport(doc, kid("2012-03-01"), TODAY)!.grade, 9);
  assert.deepEqual([t.title, t.total], ["Math (traditional)", k8 + count("math-alg1")]);
  const i = ninth(INT);
  assert.deepEqual([i.title, i.total], ["Math (integrated)", k8 + count("math-int1")]);
  // 12th grade: both other high school years, and the 4th-year course picked.
  const senior = kid("2008-10-01");
  setChoice(doc, senior, "math-fourth", "math-stats", TODAY);
  const s = floorReport(doc, senior, TODAY)!.subjects.find((x) => x.key === "math")!;
  assert.equal(s.total, k8 + count("math-alg1") + count("math-geometry") + count("math-alg2") + count("math-stats"));
  assert.deepEqual(s.choices, ["4th-year course: Statistics"]);
});

test("placement asks from the child's own curriculum, and switching keeps marks and swaps open questions", () => {
  const doc = preK();
  const k = kid("2010-03-01"); // 10th grade by age
  setUpPlacement(doc, k, TODAY);
  assert.equal(k.placement!.math.curriculum, TRAD, "the default is stored");
  const geometry = new Set(places(doc).filter((p) => p.course.id === "math-geometry").map((p) => p.skill.id));
  const first = latestCheck(k, "math")!;
  assert.equal(first.level, "g10");
  assert.ok(first.probes.every((p) => geometry.has(p.skillId)));
  mark(k, "math-g8-pythag", "mastered");
  setCurriculum(doc, k, "math", INT, TODAY);
  assert.equal(first.resolved, "dismissed");
  const int2 = new Set(places(doc).filter((p) => p.course.id === "math-int2").map((p) => p.skill.id));
  assert.ok(latestCheck(k, "math")!.probes.every((p) => int2.has(p.skillId)));
  assert.equal(k.progress["math-g8-pythag"].status, "mastered", "shared skills keep their marks");
  assert.ok(subjectPlaces(doc, "math", k).every((p) => !p.course.curricula || p.course.curricula.includes(INT)));
  setCurriculum(doc, k, "math", "math-nope", TODAY);
  assert.equal(k.placement!.math.curriculum, INT, "an unknown curriculum is ignored");
});

test("passing a skill marks what it builds on only inside the child's curriculum", () => {
  const doc = preK();
  const t = kid("2008-10-01", TRAD);
  masterWithPrerequisites(doc, t, "math-pre-functions");
  assert.ok(t.progress["math-a2-inverse"] && !t.progress["math-m3-build"]);
  const i = kid("2008-10-01", INT);
  masterWithPrerequisites(doc, i, "math-pre-functions");
  assert.ok(i.progress["math-m3-build"] && !i.progress["math-a2-inverse"]);
});

test("the curricula survive export, import and replacing the subject", () => {
  const doc = preK();
  const out = extractSubject(doc, "math");
  assert.deepEqual(out.subject?.curricula?.map((c) => c.id), [TRAD, INT]);
  const again = parseCurriculum(JSON.parse(JSON.stringify(out)));
  const copy = structuredClone(doc);
  replaceSubject(copy, again);
  assert.deepEqual(copy.subjects, doc.subjects);
  assert.deepEqual(copy.courses.map((c) => [c.id, c.curricula]), doc.courses.map((c) => [c.id, c.curricula]));
  // Two files of one subject can't use the same id.
  const files = rawSubjects.map((r) => parseCurriculum(structuredClone(r)));
  const trad = files.find((f) => f.id === TRAD)!;
  trad.skills[0].id = "math-k-count100";
  assert.throws(() => bundleSubjects(files), /same skill id|use the skill id/);
});
