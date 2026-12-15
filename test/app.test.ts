import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import "./setup.ts";
import { preK } from "../src/app/builtin.ts";
import { forecast, trajectory, lessonsByWeek } from "../src/app/forecast.ts";
import { bandOrder } from "../src/app/levels.ts";
import { addArea, emptyCurriculum, makesLoop, mark, choices, classroomDay, assess, finish, hasActivity, progressToGoal, layoutTree, weekPlan, parseCurriculum, places, removeSkill, saveSkill, newActivity, type CurriculumDoc, type Kid } from "../src/app/model.ts";
import { createStore } from "../src/app/store.ts";
import { createBackends } from "../src/app/backends/index.ts";
import { FIRESTORE_RULES, parseFirebaseSnippet } from "../src/app/backends/firebase.ts";
import { adopt, sync } from "../src/app/sync.ts";
import { makeConnectLink, parseConnectInput } from "../src/app/connect.ts";
import { encodeQr } from "../src/ui/qr.ts";

const kid = (): Kid => ({ id: "k", name: "Test", birthdate: "2023-06-01", avatar: "", color: "#000000", curriculumId: "educate-prek", progress: {}, log: [] });

function memory() {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() };
}

/** Areas with something to do in them yet. */
const withActivities = (doc: CurriculumDoc) => doc.courses.filter((c) => places(doc).some((p) => p.course.id === c.id && hasActivity(p))).length;

test("built-in pre-K is complete and consistent", () => {
  const doc = parseCurriculum(JSON.parse(JSON.stringify(preK())));
  const all = places(doc);
  assert.equal(all.length, doc.skills.length, "every skill is placed");
  const stage = new Map(all.map((p) => [p.skill.id, bandOrder(p)]));
  for (const p of all) {
    // Ages 3 to 5 have activities; K and up is the skill map so far, with none yet (coming soon).
    if (p.level.startsWith("age")) assert.ok(p.lesson.blocks[0].data.instructions && p.lesson.blocks[0].data.checklist.length, p.skill.id);
    else assert.ok(!hasActivity(p), p.skill.id + " has no activity yet");
    for (const r of p.skill.requires) {
      assert.ok(stage.has(r), `${p.skill.id} needs missing ${r}`);
      assert.ok(stage.get(r)! <= bandOrder(p), `${p.skill.id} needs a later skill ${r}`);
      assert.ok(!makesLoop(doc, p.skill.id, r), `loop at ${p.skill.id}`);
    }
  }
  for (const c of doc.courses.filter((c) => all.some((p) => p.course.id === c.id && p.level.startsWith("age")))) for (const l of ["age3", "age4", "age5"]) assert.ok(all.some((p) => p.course.id === c.id && p.level === l && p.step === 0), `${c.title} ${l}`);
});

test("a day splits into what must be done and what can be chosen", () => {
  const doc = preK(), k = kid();
  k.goal = { perDay: 3, daysPerWeek: 5 };
  const move = doc.courses.find((c) => c.id === "prek-move")!;
  move.days = [0, 1];
  const [sunday, monday, tuesday] = weekPlan(doc, k, "2026-12-13");
  assert.deepEqual([sunday.must.map((p) => p.course), sunday.pick, sunday.options.length], [[move], 0, 0]);
  assert.deepEqual([monday.must.map((p) => p.course), monday.pick, monday.options.length], [[move], 2, withActivities(doc) - 1]);
  assert.deepEqual([tuesday.must.length, tuesday.pick], [0, 3]);

  finish(k, monday.options[0], new Date(2026, 11, 14, 10));
  const after = weekPlan(doc, k, "2026-12-14")[1];
  assert.equal(after.pick, 1);
  assert.ok(!after.options.some((p) => p.course === monday.options[0].course));
});

test("a day's goal takes different areas, then anything goes", () => {
  const doc = preK(), k = kid();
  k.goal = { perDay: 2, daysPerWeek: 2 };
  const day = (d: number) => new Date(2026, 11, d, 10); // 2026-12-13 is a Sunday
  const today = "2026-12-09";

  const first = choices(doc, k, today)[0];
  finish(k, first, day(9));
  finish(k, first, day(9));
  assert.equal(progressToGoal(k, today).today, 1, "the same activity counts once");
  const after = choices(doc, k, today);
  assert.deepEqual(after.filter((c) => c.locked).map((c) => c.course.id), [first.course.id]);
  assert.notEqual(after[0].skill.id, first.skill.id, "offers something new in that area");

  finish(k, after[1], day(9));
  assert.ok(choices(doc, k, today).every((c) => !c.locked));
  assert.equal(progressToGoal(k, today).days, 1);

  assert.ok(choices(doc, k, "2026-12-10").every((c) => !c.locked));
  assert.equal(progressToGoal(k, "2026-12-10").today, 0);
  assert.equal(progressToGoal(k, "2026-12-12").days, 1);
  assert.equal(progressToGoal(k, "2026-12-13").days, 0, "a new week starts on Sunday");
});

test("a skill with no activity is never offered to a child", () => {
  const doc = preK(), k = kid();
  const first = choices(doc, k)[0];
  first.lesson.blocks = [];
  assert.ok(!choices(doc, k).some((c) => c.skill.id === first.skill.id));
});

test("the week runs Sunday to Saturday with lessons on weekdays", () => {
  const doc = preK(), k = kid();
  k.goal = { perDay: 3, daysPerWeek: 5 };
  const sunday = weekPlan(doc, k, "2026-12-13");
  assert.deepEqual([sunday[0].date, sunday[6].date], ["2026-12-13", "2026-12-19"]);
  assert.deepEqual(sunday.map((d) => d.planned.length), [0, 3, 3, 3, 3, 3, 0]);
  for (const d of sunday.slice(1, 6)) assert.equal(new Set(d.planned.map((p) => p.course.id)).size, 3);
  assert.equal(new Set(sunday.slice(1, 3).flatMap((d) => d.planned.map((p) => p.course.id))).size, 6, "areas rotate");
  assert.equal(k.done, undefined, "planning records nothing");

  finish(k, sunday[1].planned[0], new Date(2026, 11, 15, 10));
  const tuesday = weekPlan(doc, k, "2026-12-15");
  assert.deepEqual(tuesday.map((d) => d.done.length), [0, 0, 1, 0, 0, 0, 0]);
  assert.deepEqual(tuesday.map((d) => d.planned.length), [0, 0, 2, 3, 3, 3, 0]);
});

test("an area with set days has a lesson on each of them", () => {
  const doc = preK(), k = kid();
  k.goal = { perDay: 3, daysPerWeek: 5 };
  const move = doc.courses.find((c) => c.id === "prek-move")!;
  move.days = [0, 1, 2, 3, 4, 5, 6];
  const week = weekPlan(doc, k, "2026-12-13");
  for (const d of week) assert.equal(d.planned.filter((p) => p.course === move).length, 1, d.date);
  assert.deepEqual(week.map((d) => d.planned.length), [1, 3, 3, 3, 3, 3, 1]);

  // The last place of the day is kept for it.
  const others = choices(doc, k, "2026-12-14").filter((c) => !c.due);
  finish(k, others[0], new Date(2026, 11, 14, 10));
  finish(k, others[1], new Date(2026, 11, 14, 10));
  assert.deepEqual(choices(doc, k, "2026-12-14").filter((c) => !c.locked).map((c) => c.course.id), [move.id]);

  // Learning everything doesn't end it.
  for (const p of places(doc)) if (p.course === move) mark(k, p.skill.id, "mastered");
  assert.ok(choices(doc, k, "2026-12-15").some((c) => c.course === move && c.due));

  move.days = [2];
  assert.ok(!choices(doc, k, "2026-12-14").some((c) => c.course === move), "not offered on other days");
  assert.throws(() => parseCurriculum({ ...doc, courses: [{ ...move, days: ["Mon"] }] }), /lesson days/);
});

test("a forecast starts from assumptions and follows the record", () => {
  const doc = preK(), k = kid();
  k.goal = { perDay: 3, daysPerWeek: 5 };
  const today = "2026-12-14";
  const start = forecast(doc, k, today);
  assert.deepEqual(start.grades.map((g) => g.band), [{ level: "age3", step: 0 }, { level: "age4", step: 0 }, { level: "age5", step: 0 }]);
  assert.ok(start.grades[0].weeks! > 0 && start.grades[0].weeks! < start.grades[1].weeks! && start.grades[1].weeks! < start.grades[2].weeks!);
  const move = start.areas.find((a) => a.course.id === "prek-move")!;
  assert.deepEqual([move.grades.length, move.perWeek > 0], [0, true], "keeping active has no finish date");

  // More days for an area brings its own date closer and pushes the rest back.
  const math = doc.courses.find((c) => c.id === "prek-math")!;
  const mathAt = (f: typeof start) => f.areas.find((a) => a.course.id === math.id)!.grades[2].weeks!;
  math.days = [0, 1, 2, 3, 4, 5, 6];
  const daily = forecast(doc, k, today);
  assert.ok(mathAt(daily) < mathAt(start));
  delete math.days;

  // Two weeks of learning a skill in one lesson, on the goal every school day.
  const skills = places(doc).filter((p) => p.course.id !== "prek-move" && p.level === "age3");
  let i = 0;
  for (const date of [30, 31, 32, 33, 34, 37, 38, 39, 40, 41]) {
    for (let n = 0; n < 3; n++, i++) {
      const when = new Date(2026, 10, date, 10); // 30 November on
      finish(k, skills[i], when);
      mark(k, skills[i].skill.id, "mastered", when);
    }
  }
  const quick = forecast(doc, k, today);
  assert.equal(quick.basis.learned, 30);
  assert.ok(quick.basis.perSkill < 2);
  assert.ok(Math.abs(quick.basis.pace - 1) < 0.01);
  assert.ok(quick.grades[2].weeks! < start.grades[2].weeks! / 2);

  // Then nothing for a month: the pace drops, so it all moves out.
  const slow = forecast(doc, k, "2027-01-11");
  assert.ok(slow.basis.pace < 0.6 && slow.grades[2].weeks! > quick.grades[2].weeks!);

  k.goal = { perDay: 1, daysPerWeek: 1 };
  for (const c of doc.courses) if (c.id !== math.id) c.days = [1];
  assert.equal(forecast(doc, k, today).areas.find((a) => a.course.id === math.id)!.grades.at(-1)!.weeks, null, "no room");
});

test("skills can be added, moved and removed", () => {
  const doc = preK(), a = doc.courses[0].id, b = doc.courses[1].id;
  const edit = { title: "New", icon: "x", requires: [], courseId: a, level: "age3" as const, blocks: [newActivity({ instructions: "do" })] };
  const id = saveSkill(doc, null, edit);
  saveSkill(doc, id, { ...edit, courseId: b, level: "age5", step: 2 });
  const hits = places(doc).filter((p) => p.skill.id === id);
  assert.deepEqual([hits.length, hits[0].course.id, hits[0].level, hits[0].step], [1, b, "age5", 2]);
  removeSkill(doc, id);
  assert.ok(!places(doc).some((p) => p.skill.id === id));
});

test("a tree runs from young to old, left to right, without overlaps", () => {
  const doc = preK();
  for (const course of doc.courses) {
    const { nodes, bands } = layoutTree(doc, course.id);
    assert.equal(nodes.length, places(doc).filter((p) => p.course.id === course.id).length);
    assert.equal(new Set(nodes.map((n) => `${n.col},${n.row}`)).size, nodes.length);
    const at = new Map(nodes.map((n) => [n.skill.id, n]));
    for (const n of nodes) {
      const band = bands.find((b) => b.level === n.level && b.step === n.step)!;
      assert.ok(n.col >= band.start && n.col < band.start + band.span);
      for (const r of n.skill.requires) if (at.has(r)) assert.ok(at.get(r)!.col < n.col, `${r} before ${n.skill.id}`);
    }
  }
});

test("bad curriculum files are refused", () => {
  assert.throws(() => parseCurriculum({ format: "nope" }));
  assert.throws(() => parseCurriculum({ ...preK(), skills: [{ id: 1 }] }));
  const dupDays = preK();
  dupDays.courses[0].days = [1, 1];
  assert.throws(() => parseCurriculum(dupDays), /lesson days/);
  const looped = preK();
  looped.skills[0].requires = [looped.skills[1].id];
  looped.skills[1].requires = [looped.skills[0].id];
  assert.throws(() => parseCurriculum(looped), /loop/);
});

test("device account: password, recovery code and backup", async () => {
  const storage = memory();
  const device = createBackends({ storage, fetch }).list[0];
  const { recoveryCode } = await device.register("T", "pass-one");
  assert.ok(await device.verify("pass-one"));
  assert.ok(!(await device.verify("nope")));
  assert.equal(device.recover.kind, "code");
  if (device.recover.kind !== "code") return;
  assert.ok(!(await device.recover.reset("0000", "x")));
  assert.ok(await device.recover.reset(recoveryCode!.toUpperCase(), "pass-two"));
  assert.ok(await device.verify("pass-two"));
  const store = createStore(storage);
  store.saveCurriculum(preK());
  store.saveKid(kid());
  const backup = store.backup();
  const other = createStore(memory());
  assert.deepEqual(other.restore(JSON.parse(JSON.stringify(backup))), { kids: 1, curriculums: 1 });
});

/** Stands in for Firebase Auth and Firestore. */
function fakeFirebase() {
  const docs = new Map<string, unknown>();
  const handoffs = new Map<string, any>();
  const users = new Map<string, string>();
  let offline = false;
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const fetcher = (async (input: any, init: any = {}) => {
    if (offline) throw new TypeError("offline");
    const url = new URL(String(input));
    const body = init.body ? JSON.parse(init.body) : {};
    if (url.hostname === "identitytoolkit.googleapis.com") {
      if (url.pathname.endsWith(":signUp")) users.set(body.email, body.password);
      else if (users.get(body.email) !== body.password) return reply(400, { error: { message: "INVALID_LOGIN_CREDENTIALS" } });
      return reply(200, { localId: "u1", idToken: "t", refreshToken: "r", expiresIn: "3600" });
    }
    if (url.hostname === "securetoken.googleapis.com") {
      if (body.refresh_token !== "r") return reply(400, { error: { message: "INVALID_REFRESH_TOKEN" } });
      return reply(200, { user_id: "u1", id_token: "t", refresh_token: "r", expires_in: "3600" });
    }
    if (url.pathname.includes("/handoffs/")) {
      const code = decodeURIComponent(url.pathname.split("/").pop()!);
      if (init.method === "PATCH") {
        assert.equal(init.headers?.Authorization, "Bearer t");
        handoffs.set(code, body.fields);
        return reply(200, {});
      }
      const existing = handoffs.get(code);
      if (!existing) return reply(404, {});
      if (Date.parse(existing.expires?.timestampValue ?? "") <= Date.now()) return reply(403, {});
      if (init.method === "DELETE") { handoffs.delete(code); return reply(200, {}); }
      return reply(200, { name: "x/" + code, fields: existing });
    }
    assert.equal(init.headers.Authorization, "Bearer t");
    if (url.pathname.endsWith("/link/space")) return reply(404, {});
    if (init.method === "PATCH") { docs.set(decodeURIComponent(url.pathname.split("/").pop()!), body.fields); return reply(200, {}); }
    return reply(200, { documents: [...docs].map(([k, fields]) => ({ name: "x/" + k, fields })) });
  }) as typeof fetch;
  return { fetch: fetcher, docs, handoffs, goOffline: () => (offline = true) };
}

test("firebase: two devices share an account, merge progress and pass on deletions", async () => {
  const cloud = fakeFirebase();
  const device = () => {
    const storage = memory();
    const backend = createBackends({ storage, fetch: cloud.fetch }).list[1];
    backend.setup!.save({ apiKey: "k", projectId: "p" });
    const store = createStore(storage);
    return { backend, store, sync: () => sync(store, backend.remote!) };
  };
  const a = device(), b = device();
  await a.backend.register("t@example.test", "secret-1");
  a.store.saveCurriculum(preK(), true);
  a.store.saveKid(kid());
  await a.sync();

  await b.backend.signIn!("t@example.test", "secret-1");
  await b.sync();
  assert.equal(b.store.data().kids.length, 1);
  assert.equal(b.store.data().curriculums[0].skills.length, preK().skills.length);

  // Each device marks a different skill before either has synced.
  const ka = a.store.data().kids[0], kb = b.store.data().kids[0];
  mark(ka, "one", "mastered", new Date("2026-01-01T10:00:00Z"));
  mark(kb, "two", "practicing", new Date("2026-01-01T11:00:00Z"));
  finish(ka, places(preK())[0], new Date(2026, 0, 1, 10));
  finish(kb, places(preK())[1], new Date(2026, 0, 1, 11));
  a.store.saveKid(ka); b.store.saveKid(kb);
  await a.sync(); await b.sync(); await a.sync();
  assert.deepEqual(Object.keys(a.store.data().kids[0].progress).sort(), ["one", "two"]);
  assert.equal(a.store.data().kids[0].done!.length, 2);
  assert.equal(await a.sync(), false, "settles");

  await new Promise((r) => setTimeout(r, 5));
  b.store.deleteKid("k");
  await b.sync(); await a.sync();
  assert.equal(a.store.data().kids.length, 0);

  assert.ok(!(await a.backend.verify("wrong-password")));
  cloud.goOffline();
  assert.ok(await a.backend.verify("secret-1"), "unlocks offline");
  assert.ok(!(await a.backend.verify("wrong-password")));
});

test("firebase config can be pasted", () => {
  assert.deepEqual(parseFirebaseSnippet('const firebaseConfig = { apiKey: "abc", authDomain: "x", projectId: "p1" };'), { apiKey: "abc", projectId: "p1" });
});

test("a classroom stays together until a child needs more practice", () => {
  const doc = preK();
  const a = { ...kid(), id: "a" }, b = { ...kid(), id: "b", birthdate: "2021-01-01" };
  const today = "2026-12-09", now = new Date(2026, 11, 9, 10);
  const day = () => classroomDay(doc, [a, b], today);

  const before = day();
  assert.equal(before.lessons.length, 3, "the daily goal");
  assert.ok(before.lessons.every((l) => !l.split && l.kids.length === 2));
  assert.equal(before.lessons.length + before.more.length, withActivities(doc));
  assert.deepEqual(classroomDay(doc, [], today).lessons, []);

  // Marking keeps today's subjects and tasks in place.
  const task = before.lessons[0].kids[0].place;
  assess(a, task, "mastered", now);
  assess(b, task, "practicing", now);
  assess(b, task, "practicing", now);
  assert.deepEqual([b.done!.length, b.log.length], [1, 1], "tapping twice records once");
  const after = day();
  assert.deepEqual(after.lessons.map((l) => l.course.id), before.lessons.map((l) => l.course.id));
  assert.deepEqual(after.lessons[0].kids.map((t) => [t.status, t.done]), [["mastered", true], ["practicing", true]]);
  assert.ok(!after.lessons[0].split);

  // Next time the subject comes up, one has moved on and the other hasn't.
  const later = classroomDay(doc, [a, b], "2026-12-10", [task.course.id]).lessons.find((l) => l.course === task.course)!;
  assert.ok(later.split);
  assert.equal(later.kids[1].place.skill.id, task.skill.id);
  assert.notEqual(later.kids[0].place.skill.id, task.skill.id);

  // A subject set for today is a must, and one added by hand is included.
  doc.courses.at(-1)!.days = [3];
  assert.equal(day().lessons.filter((l) => l.must).length, 1);
  const extra = day().more[0];
  assert.ok(classroomDay(doc, [a, b], today, [extra.id]).lessons.some((l) => l.course === extra));
});

test("classrooms are kept, synced, backed up and deleted", async () => {
  const cloud = fakeFirebase();
  const device = () => {
    const storage = memory();
    const backend = createBackends({ storage, fetch: cloud.fetch }).list[1];
    backend.setup!.save({ apiKey: "k", projectId: "p" });
    const store = createStore(storage);
    return { backend, store, sync: () => sync(store, backend.remote!) };
  };
  const a = device(), b = device();
  await a.backend.register("t@example.test", "secret-1");
  a.store.saveKid({ ...kid(), done: [] });
  a.store.saveClassroom({ id: "r", name: "Morning", kidIds: ["k"], curriculumId: "educate-prek" });
  await a.sync();
  await b.backend.signIn!("t@example.test", "secret-1");
  await b.sync();
  assert.deepEqual(b.store.data().classrooms.map((r) => r.name), ["Morning"]);
  assert.equal(await b.sync(), false, "settles");

  const other = createStore(memory());
  other.restore(JSON.parse(JSON.stringify(b.store.backup())));
  assert.deepEqual(other.data().classrooms[0].kidIds, ["k"]);

  await new Promise((r) => setTimeout(r, 5));
  b.store.deleteClassroom("r");
  await b.sync(); await a.sync();
  assert.equal(a.store.data().classrooms.length, 0);
  assert.equal(a.store.data().kids.length, 1, "children stay");

  a.store.setAway("2026-12-09", ["k"]);
  assert.deepEqual([a.store.away("2026-12-09"), a.store.away("2026-12-10")], [["k"], []]);
});

test("the forecast charts run from the record to the forecast's end", () => {
  const doc = preK();
  const k = kid();
  const today = "2026-10-05";
  const skills = places(doc).filter(hasActivity);
  mark(k, skills[0].skill.id, "mastered", new Date("2026-09-07T12:00:00"));
  finish(k, skills[1], new Date("2026-10-05T12:00:00"));
  const f = forecast(doc, k, today);
  const path = trajectory(doc, k, f, today);
  assert.equal(path.past[0].week, -4);
  assert.equal(path.past.at(-1)!.skills, 1);
  assert.equal(path.ahead[0].skills, 1);
  assert.ok(path.ahead.every((p, i) => !i || p.skills >= path.ahead[i - 1].skills), "never goes down");
  assert.ok(Math.abs(path.ahead.at(-1)!.skills - path.total) < 1e-6, "ends with everything learned");
  assert.equal(path.milestones.length, f.grades.length);

  const weeks = lessonsByWeek(k, today);
  assert.equal(weeks.length, 8);
  assert.equal(weeks.at(-1)!.lessons, 1);
});

test("sync recovers from a damaged remote document instead of crashing", async () => {
  const cloud = fakeFirebase();
  const storage = memory();
  const backend = createBackends({ storage, fetch: cloud.fetch }).list[1];
  backend.setup!.save({ apiKey: "k", projectId: "p" });
  const store = createStore(storage);
  await backend.register("t@example.test", "secret-1");
  store.saveKid(kid());
  store.saveCurriculum(preK(), true);
  // Seed a corrupted remote doc under the same key as the local kid.
  cloud.docs.set("kid-k", { json: { stringValue: "{not valid json" } });

  await sync(store, backend.remote!);
  const repaired = JSON.parse((cloud.docs.get("kid-k") as any).json.stringValue);
  assert.equal(repaired.id, "k");
  assert.ok(cloud.docs.has("cur-educate-prek"), "continues uploading remaining docs");
});

test("forecast ignores empty areas when allocating weekly slots", () => {
  const doc = emptyCurriculum("Test");
  const real = addArea(doc, "Real", "📘", "#2563eb");
  saveSkill(doc, null, { title: "Skill 1", icon: "1️⃣", requires: [], courseId: real.id, level: "age3", blocks: [newActivity({ instructions: "Do it" })] });
  const emptySet = addArea(doc, "Empty Set", "⏳", "#999999");
  emptySet.days = [1, 2, 3, 4, 5];
  const emptyOngoing = addArea(doc, "Empty Ongoing", "🎵", "#999999");
  emptyOngoing.ongoing = true;

  const f = forecast(doc, { ...kid(), goal: { perDay: 1, daysPerWeek: 5 } }, "2026-10-05");
  const byId = new Map(f.areas.map((a) => [a.course.id, a]));
  assert.equal(byId.get(emptySet.id)!.perWeek, 0);
  assert.equal(byId.get(emptyOngoing.id)!.perWeek, 0);
  assert.equal(byId.get(real.id)!.perWeek, 5, "real area gets all 5 weekly slots");
  assert.ok(byId.get(real.id)!.grades[0].weeks! > 0);
});

test("restore replaces an existing child's progress instead of merging newer local marks", () => {
  const store = createStore(memory());
  const k = kid();
  mark(k, "s1", "mastered", new Date("2026-01-01T10:00:00Z"));
  store.saveKid(k);
  const snap = JSON.parse(JSON.stringify(store.backup()));

  // Make a newer local mark after the backup was taken.
  const current = store.data().kids[0];
  mark(current, "s2", "mastered", new Date("2026-02-01T10:00:00Z"));
  store.saveKid(current);
  assert.deepEqual(Object.keys(store.data().kids[0].progress).sort(), ["s1", "s2"]);

  // Restoring the backup should replace the child's progress back to s1 only.
  store.restore(snap);
  assert.deepEqual(Object.keys(store.data().kids[0].progress), ["s1"]);
});

test("joining a shared space keeps theirs and adds what is only yours", async () => {
  const docs = new Map<string, string>();
  const remote = {
    list: async () => [...docs].map(([key, json]) => ({ key, json })),
    put: async (key: string, json: string) => void docs.set(key, json),
  };
  const theirs = createStore(memory());
  theirs.saveCurriculum(preK(), true);
  theirs.saveKid({ ...kid(), id: "theirs" });
  await sync(theirs, remote);

  const mine = createStore(memory());
  mine.saveCurriculum({ ...preK(), title: "My copy" });
  mine.saveKid({ ...kid(), id: "mine" });
  await adopt(mine, remote, "shared");
  assert.equal(mine.data().owner, "shared");
  assert.deepEqual(mine.data().kids.map((k) => k.id).sort(), ["mine", "theirs"]);
  assert.deepEqual(mine.data().curriculums.map((c) => c.title), [preK().title]);
  await sync(theirs, remote);
  assert.equal(theirs.data().kids.length, 2);
});

test("the rules shown in the app match firestore.rules", () => {
  assert.equal(FIRESTORE_RULES, readFileSync(new URL("../firestore.rules", import.meta.url), "utf8").trimEnd());
});

test("leaving a child's account asks for the password unless the device setting turns it off", () => {
  const storage = memory();
  const store = createStore(storage);
  assert.equal(store.prefs().requirePasswordToLeaveKid, true, "on by default");
  store.setPref("requirePasswordToLeaveKid", false);
  assert.equal(store.prefs().requirePasswordToLeaveKid, false);
  assert.equal(createStore(storage).prefs().requirePasswordToLeaveKid, false, "kept across reloads");
  store.setKidMode("k");
  store.setPref("requirePasswordToLeaveKid", true);
  assert.equal(store.prefs().requirePasswordToLeaveKid, true);
  assert.equal(store.kidMode(), "k", "changing the setting doesn't leave the child's screen");
  storage.setItem("educate:t1:prefs", "{broken");
  assert.equal(store.prefs().requirePasswordToLeaveKid, true, "damaged setting falls back to asking");
});

test("connect links round-trip from URLs, hashes, pasted messages, and raw JSON", () => {
  const payload = {
    backend: "firebase",
    values: { apiKey: "AIzaSyTestKey123", projectId: "my-family-educate" },
    email: "parent@example.test",
  };
  const link = makeConnectLink("https://edu.davidp.dev/", payload);
  assert.ok(link.startsWith("https://edu.davidp.dev/#connect="));
  assert.deepEqual(parseConnectInput(link), payload);
  assert.deepEqual(parseConnectInput(link.slice("https://edu.davidp.dev/".length)), payload);
  assert.deepEqual(parseConnectInput(`Open this on your tablet: ${link} thanks!`), payload);
  assert.deepEqual(parseConnectInput(JSON.stringify(payload)), payload);

  const inviteLink = makeConnectLink("https://edu.davidp.dev", {
    backend: "firebase",
    values: { apiKey: "AIzaSyTestKey123", projectId: "my-family-educate" },
    invite: { space: "uid123", code: "abc456" },
  });
  const parsedInvite = parseConnectInput(inviteLink);
  assert.equal(parsedInvite?.email, undefined);
  assert.deepEqual(parsedInvite?.invite, { space: "uid123", code: "abc456" });

  assert.equal(parseConnectInput(""), null);
  assert.equal(parseConnectInput("not a link"), null);
  assert.equal(parseConnectInput("#connect=%ZZ"), null);
  assert.equal(parseConnectInput('{"values":{}}'), null);
});

test("QR encoder produces valid matrices across versions and realistic connect links", () => {
  const short = encodeQr("HELLO WORLD");
  assert.equal(short.version, 1);
  assert.equal(short.size, 21);
  assert.equal(short.modules.length, 21 * 21);

  const link = makeConnectLink("https://edu.davidp.dev", {
    backend: "firebase",
    values: { apiKey: "AIzaSyD1234567890abcdefghijklmnopqrstuv", projectId: "my-family-educate" },
    email: "teacher@example.test",
  });
  const qr = encodeQr(link);
  assert.ok(qr.version >= 7 && qr.version <= 14, `expected version 7-14, got ${qr.version}`);
  assert.equal(qr.size, 17 + 4 * qr.version);

  const at = (r: number, c: number) => qr.modules[r * qr.size + c];
  // Top-left, top-right, and bottom-left finder centers and borders.
  for (const [tr, tc] of [[0, 0], [0, qr.size - 7], [qr.size - 7, 0]]) {
    assert.equal(at(tr, tc), 1);
    assert.equal(at(tr + 3, tc + 3), 1);
    assert.equal(at(tr + 1, tc + 1), 0);
  }
  // Dark module at (size - 8, 8).
  assert.equal(at(qr.size - 8, 8), 1);
  // Timing patterns alternate dark/light.
  for (let i = 8; i < qr.size - 8; i++) {
    assert.equal(at(6, i), (i & 1) === 0 ? 1 : 0);
    assert.equal(at(i, 6), (i & 1) === 0 ? 1 : 0);
  }
  // Both copies of format info must match bit-for-bit.
  for (let i = 0; i < 15; i++) {
    const c1 = i < 6 ? at(i, 8) : i < 8 ? at(i + 1, 8) : i === 8 ? at(8, 7) : at(8, 14 - i);
    const c2 = i < 8 ? at(8, qr.size - 1 - i) : at(qr.size - 15 + i, 8);
    assert.equal(c1, c2, `format bit ${i}`);
  }
  // Version info blocks (v >= 7) are transposes of each other.
  for (let i = 0; i < 18; i++) {
    const r = Math.floor(i / 3);
    const c = qr.size - 11 + (i % 3);
    assert.equal(at(r, c), at(c, r), `version bit ${i}`);
  }
  // Alignment patterns on timing row/column (v >= 7) must not be skipped.
  const mid = 6 + Math.round((qr.size - 13) / 2);
  for (const [cr, cc] of [[6, mid], [mid, 6], [mid, mid]]) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const expected = Math.max(Math.abs(dr), Math.abs(dc)) !== 1 ? 1 : 0;
        assert.equal(at(cr + dr, cc + dc), expected, `alignment (${cr + dr},${cc + dc})`);
      }
    }
  }

  assert.throws(() => encodeQr("x".repeat(500)), /too long/);
});

test("firebase: one-time login link signs in another device, fits in a QR code, and cannot be reused", async () => {
  const cloud = fakeFirebase();
  const makeDevice = () => {
    const storage = memory();
    const backend = createBackends({ storage, fetch: cloud.fetch }).list[1];
    backend.setup!.save({ apiKey: "AIzaSyD1234567890abcdefghijklmnopqrstuv", projectId: "my-family-educate" });
    const store = createStore(storage);
    return { backend, store, sync: () => sync(store, backend.remote!) };
  };
  const a = makeDevice(), b = makeDevice(), c = makeDevice();
  await a.backend.register("parent@example.test", "secret-1");
  a.store.saveKid(kid());
  await a.sync();

  // Device A creates a one-time encrypted login link.
  const login = await a.backend.handoff!.create();
  const link = makeConnectLink("https://edu.davidp.dev", {
    backend: a.backend.id,
    values: a.backend.setup!.values(),
    login,
  });
  // Fits in a QR code and round-trips through parseConnectInput.
  const qr = encodeQr(link);
  assert.ok(qr.version <= 14);
  const parsed = parseConnectInput(link);
  assert.deepEqual(parsed?.login, login);

  // Stored Firestore document is encrypted (doesn't contain raw refresh token or email).
  const stored = JSON.stringify(cloud.handoffs.get(login.code));
  assert.ok(!stored.includes("parent@example.test"));

  // Device B redeems the login link without typing a password.
  await b.backend.handoff!.redeem(parsed!.login!);
  assert.deepEqual(b.backend.account(), { id: "firebase:u1", label: "parent@example.test" });
  await b.sync();
  assert.equal(b.store.data().kids.length, 1);

  // Reusing the same link fails because it was deleted on first use.
  await assert.rejects(() => c.backend.handoff!.redeem(parsed!.login!), /already been used|expired/);

  // Tampering with the key fails decryption.
  const login2 = await a.backend.handoff!.create();
  await assert.rejects(() => c.backend.handoff!.redeem({ ...login2, key: "A".repeat(43) }), /damaged/);

  // Expired handoff is rejected.
  const login3 = await a.backend.handoff!.create();
  cloud.handoffs.get(login3.code).expires.timestampValue = new Date(Date.now() - 1000).toISOString();
  await assert.rejects(() => c.backend.handoff!.redeem(login3), /expired/);

  // Offline unlock works immediately on Device B using the password hash carried in the encrypted handoff.
  cloud.goOffline();
  assert.equal(await b.backend.verify("secret-1"), true);
  assert.equal(await b.backend.verify("wrong"), false);
});
