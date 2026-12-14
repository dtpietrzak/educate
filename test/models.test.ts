import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/models.ts";
import { sampleLifelongCurriculum } from "../src/storage/sample-curriculum.ts";

test("createPerson creates isolated person record with no hardcoded people", () => {
  const p = M.createPerson({ name: "Ada", birthdate: "2020-05-10" });
  assert.equal(p.format, "school-person");
  assert.equal(p.schemaVersion, M.PERSON_SCHEMA);
  assert.equal(p.profile.name, "Ada");
  assert.deepEqual(p.activities, []);
  assert.deepEqual(p.completions, {});
  assert.deepEqual(p.skillProgress, {});
  assert.deepEqual(p.notes, []);

  const roundTrip = M.normalizePerson(JSON.parse(JSON.stringify(p)));
  assert.equal(roundTrip.profile.id, p.profile.id);
  assert.equal(roundTrip.profile.name, "Ada");
  assert.throws(() => M.normalizePerson({}), /school-person/);
  assert.throws(() => M.normalizePerson({ format: "school-person", schemaVersion: 99, profile: {} }), /newer/);
});

test("activities, completions, reorder, delete, and streak are scoped per person", () => {
  const p = M.createPerson({ name: "Sam" });
  const a1 = { id: "a1", title: "Read", subject: "literacy", minutes: 15, days: [1, 3, 5], date: null, order: 1, notes: "" };
  const a2 = { id: "a2", title: "Math", subject: "math", minutes: 20, days: [1, 3, 5], date: null, order: 2, notes: "" };
  const once = { id: "a3", title: "Museum", subject: "science", minutes: 60, days: [], date: "2026-12-20", order: 3, notes: "" };
  p.activities.push(a1, a2, once);

  const mon = "2026-12-14";
  assert.equal(M.dow(mon), 1);
  assert.equal(M.activitiesForDay(p, mon).length, 2);
  assert.equal(M.activitiesForDay(p, "2026-12-20").length, 1);

  M.toggleDone(p, mon, "a1");
  assert.ok(M.isDone(p, mon, "a1"));
  assert.ok(M.moveActivity(p, mon, "a1", 1));
  assert.equal(M.activitiesForDay(p, mon)[1].id, "a1");

  M.setSkillStatus(p, "math-counting", "mastered", "2026-12-13");
  p.notes.push({ id: "n1", date: "2026-12-12", subject: "math", text: "Great focus", createdAt: "" });
  assert.deepEqual(M.streak(p, "2026-12-14"), { current: 3, longest: 3, total: 3 });
  assert.equal(M.activitiesDoneLast7(p, "2026-12-14"), 1);

  M.deleteActivity(p, "a1");
  assert.equal(p.completions[mon], undefined);
});

test("branching math skill tree: roots, prerequisites, unlocked frontier, and converging DAG", () => {
  const cur = sampleLifelongCurriculum();
  const math = cur.subjects.find((s) => s.id === "math")!;
  const tree = M.buildSubjectTree(math);

  assert.deepEqual(tree.roots.map((n) => n.id), ["math-counting"]);
  assert.ok(tree.branches.includes("Statistics Track"));
  assert.ok(tree.branches.includes("Linear Algebra Track"));
  assert.ok(tree.branches.includes("Calculus Track"));

  const person = M.createPerson({ name: "Learner" });

  let st = M.subjectTreeStatus(person, cur, "math")!;
  assert.deepEqual(st.unlocked.map((n) => n.id), ["math-counting"]);

  for (const id of ["math-counting", "math-arithmetic", "math-fractions", "math-algebra"]) {
    M.setSkillStatus(person, id, "mastered", "2026-12-13");
  }
  st = M.subjectTreeStatus(person, cur, "math")!;
  const unlockedIds = st.unlocked.map((n) => n.id);
  assert.ok(unlockedIds.includes("math-geometry"));
  assert.ok(unlockedIds.includes("math-stats"));
  assert.ok(unlockedIds.includes("math-linalg"));
  assert.ok(!unlockedIds.includes("math-calc-1"));

  M.setSkillStatus(person, "math-geometry", "mastered", "2026-12-13");
  st = M.subjectTreeStatus(person, cur, "math")!;
  assert.ok(st.unlocked.map((n) => n.id).includes("math-calc-1"));

  M.setSkillStatus(person, "math-stats", "mastered", "2026-12-13");
  M.setSkillStatus(person, "math-linalg", "mastered", "2026-12-13");
  M.setSkillStatus(person, "math-calc-1", "mastered", "2026-12-13");
  st = M.subjectTreeStatus(person, cur, "math")!;
  assert.ok(st.unlocked.map((n) => n.id).includes("math-ml-foundations"));
});

test("curriculum validation rejects unknown prerequisites and cycles", () => {
  assert.throws(() => M.validateCurriculum({
    format: "school-curriculum",
    version: 3,
    name: "Bad ref",
    subjects: [{ id: "m", name: "M", nodes: [{ id: "n1", title: "N1", prerequisites: ["missing"] }] }],
  }), /unknown prerequisite/);

  assert.throws(() => M.validateCurriculum({
    format: "school-curriculum",
    version: 3,
    name: "Cyclic",
    subjects: [{
      id: "m",
      name: "M",
      nodes: [
        { id: "a", title: "A", prerequisites: ["b"] },
        { id: "b", title: "B", prerequisites: ["a"] },
      ],
    }],
  }), /Cycle detected/);
});

test("v2 ladder curriculum auto-upgrades to v3 linear tree", () => {
  const v2 = {
    format: "school-curriculum",
    version: 2,
    name: "Legacy Ladder",
    subjects: [{
      id: "math",
      name: "Math",
      color: "#3a86c8",
      skills: [
        { id: "m1", title: "Step 1", publicFloor: { age: 4 } },
        { id: "m2", title: "Step 2", publicFloor: { age: 5 } },
        { id: "m3", title: "Step 3", publicFloor: { age: 7 } },
      ],
    }],
  };
  const v3 = M.normalizeCurriculum(v2);
  assert.equal(v3.version, 3);
  assert.deepEqual(v3.subjects[0].nodes[0].prerequisites, []);
  assert.deepEqual(v3.subjects[0].nodes[1].prerequisites, ["m1"]);
  assert.deepEqual(v3.subjects[0].nodes[2].prerequisites, ["m2"]);
});

test("public floor status works on trees (behind / at-risk / on-track / ahead / unknown)", () => {
  const cur = M.normalizeCurriculum({
    format: "school-curriculum",
    version: 3,
    name: "Floors",
    subjects: [{
      id: "math",
      name: "Math",
      nodes: [
        { id: "a", title: "A", prerequisites: [], publicFloor: { age: 4 } },
        { id: "b", title: "B", prerequisites: ["a"], publicFloor: { age: 5 } },
        { id: "c", title: "C", prerequisites: ["b"], publicFloor: { age: 7 } },
      ],
    }],
  });

  const p = M.createPerson({ name: "Kid", ageYears: 5 });
  assert.equal(M.subjectTreeStatus(p, cur, "math", "2026-12-13")!.level, "behind");
  M.setSkillStatus(p, "a", "mastered");
  M.setSkillStatus(p, "b", "mastered");
  assert.equal(M.subjectTreeStatus(p, cur, "math", "2026-12-13")!.level, "ahead");

  p.profile.ageYears = 6.75;
  assert.equal(M.subjectTreeStatus(p, cur, "math", "2026-12-13")!.level, "at-risk");
  M.setSkillStatus(p, "c", "practicing");
  assert.equal(M.subjectTreeStatus(p, cur, "math", "2026-12-13")!.level, "on-track");

  const adult = M.createPerson({ name: "Adult" });
  assert.equal(M.subjectTreeStatus(adult, cur, "math", "2026-12-13")!.level, "unknown");
});

test("curriculum mutation helpers validate and roll back on cycle", () => {
  const cur = M.createEmptyCurriculum({ name: "Custom" });
  M.addSubject(cur, { id: "math", name: "Math" });
  const n1 = M.addNodeToSubject(cur, "math", { id: "n1", title: "Foundations" });
  const n2 = M.addNodeToSubject(cur, "math", { id: "n2", title: "Algebra", prerequisites: [n1.id] });
  assert.throws(() => M.updateNodeInCurriculum(cur, n1.id, { prerequisites: [n2.id] }), /Cycle/);
  assert.deepEqual(cur.subjects[0].nodes[0].prerequisites, []);
  M.removeNodeFromCurriculum(cur, n1.id);
  assert.deepEqual(cur.subjects[0].nodes[0].prerequisites, []);
});

test("legacy v1 school-backup migrates cleanly into separate people + curriculum", () => {
  const legacy = {
    format: "school-backup",
    schemaVersion: 1,
    kids: [{ id: "k1", name: "Alex", ageYears: 6, color: "#3a86c8", avatar: "🦊" }],
    activities: [{ id: "act1", kidId: "k1", title: "Read", subject: "lit", minutes: 15, days: [1], date: null, order: 1, notes: "" }],
    completions: { "2026-12-14": ["act1"] },
    skillProgress: { k1: { s1: { status: "mastered", date: "2026-12-14" } } },
    notes: [{ id: "n1", kidId: "k1", date: "2026-12-14", subject: "lit", text: "Nice!", createdAt: "" }],
    curriculum: {
      name: "Old Cur",
      subjects: [{ id: "lit", name: "Literacy", color: "#e4572e" }],
      skills: [{ id: "s1", subject: "lit", title: "Phonics", publicFloor: { age: 6 } }],
      templates: [],
    },
  };
  const { people, curriculum } = M.migrateLegacyBackup(legacy);
  assert.equal(people.length, 1);
  assert.equal(people[0].profile.name, "Alex");
  assert.equal(people[0].activities.length, 1);
  assert.equal(people[0].skillProgress.s1.status, "mastered");
  assert.equal(curriculum!.version, 3);
  assert.equal(curriculum!.subjects[0].nodes[0].id, "s1");
});
