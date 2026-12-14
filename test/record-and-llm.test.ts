import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/models.ts";
import { createMemoryStorage } from "../src/storage/registry.ts";
import { createStorageContext } from "../src/storage/index.ts";
import { parseLlmJson } from "../src/ai/llm.ts";
import { sampleLifelongCurriculum } from "../src/storage/sample-curriculum.ts";
import type { FetchLike } from "../src/types.ts";

test("Accomplishment Record: append-only SHA-256 hash chain & tamper detection", async () => {
  const cur = sampleLifelongCurriculum();
  const math = cur.subjects.find((s) => s.id === "math")!;
  const node1 = math.nodes[0];
  const node2 = math.nodes[1];

  let rec = M.createEmptyRecord({ personId: "p-1", personName: "Ada" });
  rec = await M.appendRecordEntry(rec, {
    date: "2026-12-12",
    curriculum: cur,
    subject: math,
    node: node1,
    personalization: {
      title: "Dinosaur Counting Quest",
      objectives: ["Count to 20 with toy dinosaurs"],
      activities: ["Sort dinosaurs into groups of 5"],
      materials: ["20 toy dinosaurs"],
      assessment: "Counts accurately without skipping",
      prompt: "loves dinosaurs",
      providerId: "openai-compat",
      model: "gpt-4o-mini",
    },
    evidence: "Counted 25 dinosaurs accurately!",
  });

  rec = await M.appendRecordEntry(rec, {
    date: "2026-12-13",
    curriculum: cur,
    subject: math,
    node: node2,
    evidence: "Completed mental math games",
  });

  assert.equal(rec.entries.length, 2);
  assert.equal(rec.entries[0].prevHash, "GENESIS");
  assert.equal(rec.entries[1].prevHash, rec.entries[0].hash);
  assert.ok(M.isNodeSealed(rec, node1.id));
  assert.ok(!M.isNodeSealed(rec, "math-calc-1"));

  const ok = await M.verifyRecordChain(rec);
  assert.equal(ok.valid, true);
  assert.equal(ok.checked, 2);

  const tampered = JSON.parse(JSON.stringify(rec));
  tampered.entries[0].evidence = "Changed after completion!";
  const bad = await M.verifyRecordChain(tampered);
  assert.equal(bad.valid, false);
  assert.match(bad.errors[0], /content hash mismatch/);

  const tamperedPers = JSON.parse(JSON.stringify(rec));
  tamperedPers.entries[0].personalizationSnapshot.title = "Fake Lesson";
  const badPers = await M.verifyRecordChain(tamperedPers);
  assert.equal(badPers.valid, false);
});

test("LocalRecordProvider persists, exports, and rejects tampered imports", async () => {
  const storage = createMemoryStorage();
  const { providers } = createStorageContext({ storage });
  const lr = providers.localRecord;

  const updated = await lr.appendEntry("p-1", "Ada", {
    date: "2026-12-13",
    node: { id: "m1", title: "Counting" },
    evidence: "Done!",
  });
  assert.equal(updated.entries.length, 1);

  const exp = await lr.exportRecord("p-1", "Ada");
  assert.match(exp.filename, /^school-record-ada-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(exp.data.format, "school-record");

  const other = createStorageContext({ storage: createMemoryStorage() });
  const imp = await other.providers.localRecord.importRecord(JSON.parse(JSON.stringify(exp.data)));
  assert.equal(imp.entries.length, 1);

  const bad = JSON.parse(JSON.stringify(exp.data));
  bad.entries[0].nodeSnapshot.title = "Altered";
  await assert.rejects(() => other.providers.localRecord.importRecord(bad), /integrity verification/);
});

test("LLM personalization API works with OpenAI-compat, Gemini, Anthropic, and custom agents", async () => {
  const storage = createMemoryStorage();
  const sampleJson = JSON.stringify({
    title: "LEGO Fractions Lab",
    objectives: ["Represent halves and quarters using LEGO bricks"],
    activities: ["Build fraction towers with 2x4 and 2x2 bricks"],
    materials: ["LEGO bricks"],
    assessment: "Explain why two 2x2 bricks equal one 2x4 brick",
    notes: "Keep it playful",
  });

  const mockFetch: FetchLike = async (url, opts = {}) => {
    if (url.includes("/chat/completions")) {
      assert.equal((opts.headers as Record<string, string>).Authorization, "Bearer sk-test");
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: "```json\n" + sampleJson + "\n```" } }] }),
      };
    }
    if (url.includes("generativelanguage.googleapis.com")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: sampleJson }] } }] }),
      };
    }
    if (url.includes("api.anthropic.com")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ content: [{ type: "text", text: sampleJson }] }),
      };
    }
    throw new Error("Unexpected LLM URL: " + url);
  };

  const ctx = createStorageContext({ storage, fetchImpl: mockFetch });
  const person = M.createPerson({ name: "Leo", ageYears: 8 });
  const cur = sampleLifelongCurriculum();
  const math = cur.subjects[0];
  const node = math.nodes[2];

  ctx.llm.saveConfig({
    providerId: "openai-compat",
    defaultContext: "Loves LEGO",
    providers: { "openai-compat": { baseUrl: "https://api.openai.com/v1", apiKey: "sk-test", model: "gpt-4o-mini" } },
  });
  const res1 = await ctx.llm.personalize({ person, subject: math, node, prompt: "Use LEGO" });
  assert.equal(res1.title, "LEGO Fractions Lab");
  assert.equal(res1.providerId, "openai-compat");
  assert.equal(res1.model, "gpt-4o-mini");

  ctx.llm.saveConfig({
    providerId: "gemini",
    providers: { gemini: { apiKey: "gem-key", model: "gemini-2.5-flash" } },
  });
  const res2 = await ctx.llm.personalize({ person, subject: math, node, prompt: "Use LEGO" });
  assert.equal(res2.title, "LEGO Fractions Lab");
  assert.equal(res2.providerId, "gemini");

  ctx.llm.saveConfig({
    providerId: "anthropic",
    providers: { anthropic: { apiKey: "ant-key", model: "claude-sonnet-4-20250514" } },
  });
  const res3 = await ctx.llm.personalize({ person, subject: math, node, prompt: "Use LEGO" });
  assert.equal(res3.title, "LEGO Fractions Lab");
  assert.equal(res3.providerId, "anthropic");

  person.personalizations[node.id] = res1;
  await ctx.providers.localPerson.savePerson(person);
  const expPerson = await ctx.providers.localPerson.exportPerson(person.profile.id);
  assert.ok(!JSON.stringify(expPerson.data).includes("sk-test"));

  assert.throws(() => parseLlmJson("hello world"), /did not contain JSON/);
});
