import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/models.ts";
import { createMemoryStorage } from "../src/storage/registry.ts";
import { createLlmRegistry, parseLlmJson } from "../src/ai/llm.ts";
import type { FetchLike, SkillNode, Subject } from "../src/types.ts";

test("LLM personalization API works with OpenAI-compat, Gemini, and Anthropic", async () => {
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
      assert.ok(!url.includes("key="), "Gemini API key should not be in URL query string");
      assert.equal((opts.headers as Record<string, string>)["x-goog-api-key"], "gem-key");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{
            content: {
              parts: [
                { thought: true, text: "Let me plan a playful LEGO fraction activity..." },
                { text: sampleJson },
              ],
            },
          }],
        }),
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

  const llm = createLlmRegistry({ storage, fetchImpl: mockFetch });
  const person = M.createPerson({ name: "Leo", ageYears: 8 });
  const node: SkillNode = { id: "frac-1", title: "Fractions", description: "", prerequisites: [], branch: "", publicFloor: null };
  const subject: Subject = { id: "math", name: "Math", color: "#2563eb", description: "", nodes: [node] };

  llm.saveConfig({
    providerId: "openai-compat",
    defaultContext: "Loves LEGO",
    providers: { "openai-compat": { baseUrl: "https://api.openai.com/v1", apiKey: "sk-test", model: "gpt-4o-mini" } },
  });
  const res1 = await llm.personalize({ person, subject, node, prompt: "Use LEGO" });
  assert.equal(res1.title, "LEGO Fractions Lab");
  assert.equal(res1.providerId, "openai-compat");
  assert.equal(res1.model, "gpt-4o-mini");

  llm.saveConfig({
    providerId: "gemini",
    providers: { gemini: { apiKey: "gem-key", model: "gemini-2.5-flash" } },
  });
  const res2 = await llm.personalize({ person, subject, node, prompt: "Use LEGO" });
  assert.equal(res2.title, "LEGO Fractions Lab");
  assert.equal(res2.providerId, "gemini");

  llm.saveConfig({
    providerId: "anthropic",
    providers: { anthropic: { apiKey: "ant-key", model: "claude-sonnet-4-20250514" } },
  });
  const res3 = await llm.personalize({ person, subject, node, prompt: "Use LEGO" });
  assert.equal(res3.title, "LEGO Fractions Lab");
  assert.equal(res3.providerId, "anthropic");

  assert.throws(() => parseLlmJson("hello world"), /did not contain JSON/);
  const withFence = JSON.stringify({ title: "Code", activities: ["Run:\n```js\n1 + 1\n```"] });
  assert.deepEqual(parseLlmJson(withFence), { title: "Code", activities: ["Run:\n```js\n1 + 1\n```"] });
});
