import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import * as S from "../public/store.js";
import * as DB from "../public/db.js";

test("default state has two placeholder kids and only 3 placeholder skills", () => {
  const s = S.defaultState();
  assert.deepEqual(s.kids.map((k) => k.name), ["Son (5)", "Daughter (3)"]);
  assert.equal(s.curriculum.skills.length, 3);
  assert.ok(s.curriculum.skills.every((k) => k.placeholder && /PLACEHOLDER/.test(k.title)));
  const back = S.normalize(JSON.parse(JSON.stringify(s)));
  assert.equal(back.kids.length, 2);
  assert.equal(back.settings.riskWindowYears, 0.5);
  assert.equal(back.curriculum.skills[1].publicFloor.age, 5);
});

test("activities by weekday, completion toggle, reorder", () => {
  const s = S.defaultState(), kid = s.kids[0].id;
  const mon = "2026-12-14", sun = "2026-12-13";
  assert.equal(S.dow(mon), 1);
  const list = S.activitiesForDay(s, kid, mon);
  assert.equal(list.length, 2);
  assert.equal(S.activitiesForDay(s, kid, sun).length, 0);
  S.toggleDone(s, mon, list[0].id);
  assert.ok(S.isDone(s, mon, list[0].id));
  S.toggleDone(s, mon, list[0].id);
  assert.equal(Object.keys(s.completions).length, 0);
  assert.ok(S.moveActivity(s, kid, mon, list[0].id, 1));
  assert.equal(S.activitiesForDay(s, kid, mon)[1].id, list[0].id);
  assert.ok(!S.moveActivity(s, kid, mon, list[0].id, 1));
});

test("one-time activity only on its date; delete cleans completions", () => {
  const s = S.defaultState(), kid = s.kids[0].id;
  const a = { id: "x", kidId: kid, title: "Field trip", subject: "", minutes: 60, days: [], date: "2026-12-20", order: 99, notes: "" };
  s.activities.push(a);
  assert.equal(S.activitiesForDay(s, kid, "2026-12-20").length, 1);
  assert.equal(S.activitiesForDay(s, kid, "2026-12-27").length, 0);
  S.toggleDone(s, "2026-12-20", "x");
  S.deleteActivity(s, "x");
  assert.equal(s.completions["2026-12-20"], undefined);
});

test("streak counts completions, notes and skill updates", () => {
  const s = S.defaultState(), k = s.kids[0];
  S.setSkillStatus(s, k.id, "placeholder-1", "mastered", "2026-12-12");
  S.setSkillStatus(s, k.id, "placeholder-2", "practicing", "2026-12-13");
  s.notes.push({ id: "n", kidId: k.id, date: "2026-12-11", subject: "", text: "hi", createdAt: "" });
  assert.deepEqual(S.streak(s, k.id, "2026-12-13"), { current: 3, longest: 3, total: 3 });
  assert.equal(S.streak(s, k.id, "2026-12-15").current, 0);
  assert.equal(S.streak(s, k.id, "2026-12-14").current, 3);
  S.setSkillStatus(s, k.id, "placeholder-1", "not_started");
  assert.equal(S.skillStatus(s, k.id, "placeholder-1").status, "not_started");
});

test("age decimal from birthdate or fallback", () => {
  const kid = { birthdate: "2021-12-14", ageYears: 9 };
  assert.equal(S.ageOf(kid, "2026-12-13"), 4);
  assert.equal(S.ageOf(kid, "2026-12-14"), 5);
  assert.ok(Math.abs(S.ageDecimal(kid, "2027-06-14") - 5.5) < 0.01);
  assert.equal(S.ageDecimal({ ageYears: 3 }), 3);
});

// ladder: floors at ages 3, 4, 5, 7
function ladderState() {
  const s = S.defaultState();
  s.curriculum.skills = ["a", "b", "c", "d"].map((id, i) => ({ id, subject: "math", title: id, publicFloor: { age: [3, 4, 5, 7][i], grade: "", standard: "" } }));
  return s;
}
const lvl = (s, kid) => S.subjectStatus(s, kid, s.curriculum.subjects.find((x) => x.id === "math"), "2026-12-13");

test("competency ladder vs public floor: behind / at-risk / on-track / ahead", () => {
  const s = ladderState(), kid = { id: s.kids[0].id, ageYears: 5 }; // floor expects a,b,c mastered at 5
  let r = lvl(s, kid);
  assert.equal(r.level, "behind"); assert.equal(r.overdue.length, 3); assert.equal(r.expectedPos, 3); assert.equal(r.position, 0);
  S.setSkillStatus(s, kid.id, "a", "mastered"); S.setSkillStatus(s, kid.id, "b", "mastered");
  r = lvl(s, kid); assert.equal(r.level, "behind"); assert.equal(r.position, 2); assert.deepEqual(r.overdue.map((x) => x.id), ["c"]);
  S.setSkillStatus(s, kid.id, "c", "mastered");
  r = lvl(s, kid); assert.equal(r.position, 3); assert.equal(r.level, "ahead"); // next skill (d) is due at 7, well past the 0.5y window
  assert.equal(lvl(s, { ...kid, ageYears: 6.75 }).level, "at-risk"); // d due in 0.25y, not started
  S.setSkillStatus(s, kid.id, "d", "practicing");
  assert.equal(lvl(s, { ...kid, ageYears: 6.75 }).level, "on-track"); // being practiced
  S.setSkillStatus(s, kid.id, "d", "mastered");
  assert.equal(lvl(s, kid).level, "ahead");
  assert.equal(S.progress(s, { id: kid.id, ageYears: 5 }).length, 1); // only subjects with skills
});

test("mastering out of order: position is the consecutive prefix", () => {
  const s = ladderState(), kid = { id: s.kids[0].id, ageYears: 2 };
  S.setSkillStatus(s, kid.id, "c", "mastered");
  const r = lvl(s, kid);
  assert.equal(r.position, 0); assert.equal(r.mastered, 1); assert.equal(r.level, "ahead"); // age 2: first skill (floor 3) is not due within the 0.5y window
});

test("no floors or no age => unknown; flagged() lists problems", () => {
  const s = S.defaultState();
  s.curriculum.skills = [{ id: "x", subject: "math", title: "x", publicFloor: null }];
  assert.equal(lvl(s, { id: "k", ageYears: 5 }).level, "unknown");
  const s2 = ladderState();
  assert.equal(S.flagged(s2, { id: s2.kids[0].id, ageYears: 5 }, "2026-12-13").length, 1);
  assert.equal(lvl(s2, { id: s2.kids[0].id }).level, "unknown");
});

test("moveSkill reorders within a subject only", () => {
  const s = ladderState();
  s.curriculum.skills.splice(1, 0, { id: "o", subject: "literacy", title: "o" });
  assert.ok(S.moveSkill(s, "b", -1));
  assert.deepEqual(S.ladder(s, "math").map((x) => x.id), ["b", "a", "c", "d"]);
  assert.ok(!S.moveSkill(s, "b", -1));
});

const pack = { format: "school-curriculum", version: 2, name: "Test pack",
  subjects: [
    { id: "math", name: "Math", color: "#111", skills: [{ id: "m1", title: "Counts to 10", publicFloor: { age: 4, grade: "Pre-K" } }, { id: "m2", title: "Adds to 5", publicFloor: { age: 5 } }] },
    { id: "bible", name: "Bible", skills: [{ id: "b1", title: "Tells a story" }] }],
  templates: [{ title: "Counting game", subject: "math", minutes: 10, days: [1, 3] }] };

test("curriculum JSON merge: replaces placeholders, keeps progress, ladder order, custom skills stay last", () => {
  const s = S.defaultState(), k = s.kids[0];
  S.setSkillStatus(s, k.id, "placeholder-1", "mastered");
  s.curriculum.skills.push({ id: "custom-1", subject: "math", title: "mine", custom: true, publicFloor: null });
  const r = S.mergeCurriculum(s, pack);
  assert.equal(r.added, 3); assert.equal(r.removedPlaceholders, 3);
  assert.deepEqual(S.ladder(s, "math").map((x) => x.id), ["m1", "m2", "custom-1"]);
  assert.equal(S.ladder(s, "math")[0].publicFloor.age, 4);
  assert.equal(s.skillProgress[k.id]["placeholder-1"], undefined);
  assert.equal(s.curriculum.templates.length, 1);
  assert.ok(s.curriculum.subjects.some((x) => x.id === "bible"));
  S.setSkillStatus(s, k.id, "m1", "practicing");
  const r2 = S.mergeCurriculum(s, { ...pack, subjects: [{ ...pack.subjects[0], skills: [pack.subjects[0].skills[1], pack.subjects[0].skills[0]] }] });
  assert.equal(r2.updated, 2);
  assert.deepEqual(S.ladder(s, "math").map((x) => x.id), ["m2", "m1", "custom-1"]);
  assert.equal(S.skillStatus(s, k.id, "m1").status, "practicing");
  const exp = S.exportCurriculum(s);
  assert.doesNotThrow(() => S.validateCurriculum(exp));
  assert.throws(() => S.validateCurriculum({ format: "nope" }));
  assert.throws(() => S.validateCurriculum({ ...pack, version: 1 }), /version/);
  assert.throws(() => S.validateCurriculum({ ...pack, subjects: [{ id: "x", skills: [pack.subjects[0].skills[0], pack.subjects[0].skills[0]] }] }), /Duplicate/);
  assert.throws(() => S.validateCurriculum({ ...pack, subjects: [{ id: "x", skills: [{ id: "q", title: "q", publicFloor: { grade: "k" } }] }] }), /publicFloor/);
});

test("export/import round trip and bad input", () => {
  const s = S.defaultState();
  S.toggleDone(s, "2026-12-14", s.activities[0].id);
  s.notes.push({ id: "n1", kidId: s.kids[1].id, date: "2026-12-13", subject: "math", text: "counted!", createdAt: "x" });
  const back = S.normalize(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(back.completions, s.completions);
  assert.equal(back.notes[0].text, "counted!");
  assert.throws(() => S.normalize({}), /not a School backup/);
  assert.throws(() => S.normalize({ kids: [], schemaVersion: 99 }), /newer/);
  S.deleteKid(s, s.kids[0].id);
  assert.equal(s.activities.every((a) => a.kidId === s.kids[0].id), true);
});

test("IndexedDB persistence round trip", async () => {
  assert.equal(await DB.load(), null);
  const s = S.defaultState();
  await DB.save(s);
  const got = await DB.load();
  assert.equal(got.kids.length, 2);
  s.notes.push({ id: "z", kidId: s.kids[0].id, date: "2026-12-13", subject: "", text: "t", createdAt: "" });
  await DB.save(s);
  assert.equal((await DB.load()).notes.length, 1);
});

test("placeholder floors never flag a subject", () => {
  const s = S.defaultState();
  assert.equal(S.flagged(s, { id: s.kids[0].id, ageYears: 9 }, "2026-12-13").length, 0);
});
