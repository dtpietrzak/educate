import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/models.ts";
import { createMemoryStorage } from "../src/storage/registry.ts";
import { createStorageContext } from "../src/storage/index.ts";
import { sampleLifelongCurriculum } from "../src/storage/sample-curriculum.ts";
import type { FetchLike } from "../src/types.ts";

test("LocalFilePersonProvider stores people separately, tracks dirty export state, and round-trips JSON", async () => {
  const storage = createMemoryStorage();
  const { providers } = createStorageContext({ storage });
  const lp = providers.localPerson;

  assert.deepEqual(await lp.listPeople(), []);

  const p1 = M.createPerson({ name: "Jordan", ageYears: 8 });
  const p2 = M.createPerson({ name: "Maya", ageYears: 5 });
  await lp.savePerson(p1);
  await lp.savePerson(p2);

  let list = await lp.listPeople();
  assert.equal(list.length, 2);
  assert.ok(list.every((x) => x.dirty === true));

  const exported = await lp.exportPerson(p1.profile.id);
  assert.match(exported.filename, /^school-person-jordan-\d{4}-\d{2}-\d{2}\.json$/);
  list = await lp.listPeople();
  assert.equal(list.find((x) => x.id === p1.profile.id)!.dirty, false);
  assert.equal(list.find((x) => x.id === p2.profile.id)!.dirty, true);

  const otherStorage = createMemoryStorage();
  const otherCtx = createStorageContext({ storage: otherStorage });
  const imported = await otherCtx.providers.localPerson.importPerson(JSON.parse(JSON.stringify(exported.data)));
  assert.equal(imported.profile.name, "Jordan");
  const otherList = await otherCtx.providers.localPerson.listPeople();
  assert.equal(otherList.length, 1);
  assert.equal(otherList[0].dirty, false);

  await lp.deletePerson(p2.profile.id);
  assert.equal((await lp.listPeople()).length, 1);
});

test("LocalCurriculumProvider stores curriculums completely separate from people", async () => {
  const storage = createMemoryStorage();
  const ctx = createStorageContext({ storage });
  const lc = ctx.providers.localCurriculum;

  assert.deepEqual(await lc.listCurriculums(), []);
  const saved = await lc.importCurriculum(sampleLifelongCurriculum());
  assert.equal(saved.id, "sample-lifelong-paths");

  const list = await lc.listCurriculums();
  assert.equal(list.length, 1);
  assert.equal(list[0].subjectCount, 3);
  assert.ok(list[0].nodeCount >= 20);

  const exp = await lc.exportCurriculum(saved.id);
  assert.equal(exp.data.format, "school-curriculum");
  assert.equal(exp.data.version, 3);

  await lc.deleteCurriculum(saved.id);
  assert.deepEqual(await lc.listCurriculums(), []);
});

test("UrlCurriculumProvider fetches, validates, and caches remote curriculum JSON", async () => {
  const storage = createMemoryStorage();
  const sample = sampleLifelongCurriculum();
  const mockFetch: FetchLike = async (url) => {
    assert.equal(url, "https://example.org/cur.json");
    return { ok: true, status: 200, json: async () => sample };
  };
  const ctx = createStorageContext({ storage, fetchImpl: mockFetch });
  const cur = await ctx.providers.urlCurriculum.connectUrl("https://example.org/cur.json");
  assert.equal(cur.name, sample.name);

  const all = await ctx.listAllCurriculums();
  assert.equal(all.length, 1);
  assert.equal(all[0].providerId, "url-curriculum");
});

test("FirebasePersonProvider & FirebaseCurriculumProvider authenticate and sync via REST API", async () => {
  const storage = createMemoryStorage();
  const firestoreDb = new Map<string, any>();

  const mockFetch: FetchLike = async (url, opts = {}) => {
    if (url.includes("identitytoolkit.googleapis.com")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          localId: "uid-123",
          email: "parent@example.com",
          idToken: "tok-abc",
          refreshToken: "ref-xyz",
          expiresIn: "3600",
        }),
      };
    }
    if (url.includes("firestore.googleapis.com")) {
      assert.equal((opts.headers as Record<string, string>).Authorization, "Bearer tok-abc");
      const method = opts.method || "GET";
      if (method === "PATCH") {
        const body = JSON.parse(opts.body as string);
        firestoreDb.set(url, { name: url, fields: body.fields });
        return { ok: true, status: 200, json: async () => ({ name: url, fields: body.fields }) };
      }
      if (method === "DELETE") {
        firestoreDb.delete(url);
        return { ok: true, status: 200, json: async () => ({}) };
      }
      if (firestoreDb.has(url)) {
        return { ok: true, status: 200, json: async () => firestoreDb.get(url) };
      }
      const prefix = url + "/";
      const docs = [...firestoreDb.entries()].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v);
      return { ok: true, status: 200, json: async () => ({ documents: docs }) };
    }
    throw new Error("Unexpected URL: " + url);
  };

  const ctx = createStorageContext({ storage, fetchImpl: mockFetch });
  const fb = ctx.providers.firebasePerson;
  const fbCur = ctx.providers.firebaseCurriculum;

  fb.configure({ apiKey: "test-key", projectId: "test-proj" });
  assert.ok(fb.isConfigured());

  const sess = await fb.signIn({ email: "parent@example.com", password: "secret" });
  assert.equal(sess.signedIn, true);
  assert.equal(sess.uid, "uid-123");

  const person = M.createPerson({ name: "Cloud Learner" });
  await fb.savePerson(person);
  const people = await fb.listPeople();
  assert.equal(people.length, 1);
  assert.equal(people[0].name, "Cloud Learner");

  const loaded = await fb.loadPerson(person.profile.id);
  assert.equal(loaded!.profile.name, "Cloud Learner");

  assert.ok(fbCur.isConfigured());
  await fbCur.saveCurriculum(sampleLifelongCurriculum());
  const curs = await fbCur.listCurriculums();
  assert.equal(curs.length, 1);
  assert.equal(curs[0].id, "sample-lifelong-paths");

  await fb.deletePerson(person.profile.id);
  assert.equal((await fb.listPeople()).length, 0);
  await fb.signOut();
  assert.equal(fb.getSession().signedIn, false);
});

test("registries allow anyone to register custom person & curriculum providers", async () => {
  const storage = createMemoryStorage();
  const { personRegistry, curriculumRegistry } = createStorageContext({ storage });

  assert.throws(() => personRegistry.register({ id: "broken" } as any), /missing required method/);

  const mem = new Map<string, any>();
  personRegistry.register({
    id: "custom-memory",
    name: "Custom Memory",
    description: "In-memory plugin",
    async listPeople() { return [...mem.values()].map((p) => ({ id: p.profile.id, name: p.profile.name })); },
    async loadPerson(id) { return mem.get(id) || null; },
    async savePerson(p) { mem.set(p.profile.id, p); return p; },
    async deletePerson(id) { mem.delete(id); },
    async exportPerson(id) { return { filename: "custom.json", data: mem.get(id) }; },
    async importPerson(raw) { const p = M.normalizePerson(raw); mem.set(p.profile.id, p); return p; },
  });

  personRegistry.setActive("custom-memory");
  assert.equal(personRegistry.getActiveId(), "custom-memory");
  const p = M.createPerson({ name: "Plugin User" });
  await personRegistry.getActive()!.savePerson(p);
  assert.equal((await personRegistry.getActive()!.listPeople())[0].name, "Plugin User");

  assert.ok(curriculumRegistry.list().length >= 3);
});
