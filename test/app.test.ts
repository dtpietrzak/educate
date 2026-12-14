import test from "node:test";
import assert from "node:assert/strict";
import { preK } from "../src/app/prek.ts";
import { makesLoop, mark, nextUp, parseCurriculum, places, removeSkill, saveSkill, newActivity, type Kid } from "../src/app/model.ts";
import { createStore } from "../src/app/store.ts";
import { createBackends } from "../src/app/backends/index.ts";
import { parseFirebaseSnippet } from "../src/app/backends/firebase.ts";
import { sync } from "../src/app/sync.ts";

const kid = (): Kid => ({ id: "k", name: "Test", birthdate: "2023-06-01", avatar: "", color: "#000000", curriculumId: "school-prek", progress: {}, log: [] });

function memory() {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() };
}

test("built-in pre-K is complete and consistent", () => {
  const doc = parseCurriculum(JSON.parse(JSON.stringify(preK())));
  const all = places(doc);
  assert.equal(all.length, doc.skills.length, "every skill is placed");
  const stage = new Map(all.map((p) => [p.skill.id, p.stage]));
  for (const p of all) {
    assert.ok(p.lesson.blocks[0].data.instructions && p.lesson.blocks[0].data.checklist.length, p.skill.id);
    for (const r of p.skill.requires) {
      assert.ok(stage.has(r), `${p.skill.id} needs missing ${r}`);
      assert.ok(stage.get(r)! <= p.stage, `${p.skill.id} needs a later skill ${r}`);
      assert.ok(!makesLoop(doc, p.skill.id, r), `loop at ${p.skill.id}`);
    }
  }
  for (const c of doc.courses) for (const s of [3, 4, 5]) assert.ok(all.some((p) => p.course.id === c.id && p.stage === s), `${c.title} ${s}`);
});

test("next up starts young, spreads areas and follows progress", () => {
  const doc = preK(), k = kid();
  const first = nextUp(doc, k, 3, "2026-12-13");
  assert.equal(new Set(first.map((p) => p.course.id)).size, 3);
  assert.ok(first.every((p) => p.stage === 3 && !p.skill.requires.length));
  mark(k, first[0].skill.id, "mastered");
  assert.ok(!nextUp(doc, k, 3, "2026-12-13").some((p) => p.skill.id === first[0].skill.id));
  assert.equal(k.log.length, 1);
});

test("skills can be added, moved and removed", () => {
  const doc = preK(), a = doc.courses[0].id, b = doc.courses[1].id;
  const edit = { title: "New", icon: "x", requires: [], courseId: a, stage: 3 as const, blocks: [newActivity({ instructions: "do" })] };
  const id = saveSkill(doc, null, edit);
  saveSkill(doc, id, { ...edit, courseId: b, stage: 5 });
  const hits = places(doc).filter((p) => p.skill.id === id);
  assert.deepEqual([hits.length, hits[0].course.id, hits[0].stage], [1, b, 5]);
  removeSkill(doc, id);
  assert.ok(!places(doc).some((p) => p.skill.id === id));
});

test("bad curriculum files are refused", () => {
  assert.throws(() => parseCurriculum({ format: "nope" }));
  assert.throws(() => parseCurriculum({ ...preK(), skills: [{ id: 1 }] }));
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
    assert.equal(init.headers.Authorization, "Bearer t");
    if (init.method === "PATCH") { docs.set(decodeURIComponent(url.pathname.split("/").pop()!), body.fields); return reply(200, {}); }
    return reply(200, { documents: [...docs].map(([k, fields]) => ({ name: "x/" + k, fields })) });
  }) as typeof fetch;
  return { fetch: fetcher, docs, goOffline: () => (offline = true) };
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
  a.store.saveKid(ka); b.store.saveKid(kb);
  await a.sync(); await b.sync(); await a.sync();
  assert.deepEqual(Object.keys(a.store.data().kids[0].progress).sort(), ["one", "two"]);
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
