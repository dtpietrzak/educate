// Pluggable LLM / Agent Personalization API (zero external dependencies).

import * as M from "../models.ts";
import type {
  FetchLike,
  LlmPersonalizeRequest,
  LlmProvider,
  LlmStoredConfig,
  PersonalizationDraft,
  PersonRecord,
  SkillNode,
  StorageLike,
  Subject,
} from "../types.ts";
import { ProviderRegistry, defaultStorage } from "../storage/registry.ts";

const LLM_CONFIG_KEY = "educate:v2:llm:config";

export function readLlmConfig(storage: StorageLike = defaultStorage()): LlmStoredConfig {
  try {
    const raw = storage.getItem(LLM_CONFIG_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? parsed : { providerId: "openai-compat", defaultContext: "", providers: {} };
  } catch (_) {
    return { providerId: "openai-compat", defaultContext: "", providers: {} };
  }
}

export function writeLlmConfig(cfg: Partial<LlmStoredConfig>, storage: StorageLike = defaultStorage()): LlmStoredConfig {
  const clean: LlmStoredConfig = {
    providerId: String(cfg?.providerId || "openai-compat"),
    defaultContext: String(cfg?.defaultContext || "").trim(),
    providers: cfg?.providers && typeof cfg.providers === "object" ? cfg.providers : {},
  };
  storage.setItem(LLM_CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

export function buildPersonalizationPrompt({
  person,
  subject,
  node,
  prompt = "",
  defaultContext = "",
}: {
  person: PersonRecord;
  subject: Subject;
  node: SkillNode;
  prompt?: string;
  defaultContext?: string;
}): { system: string; user: string } {
  const age = person ? M.ageOf(person.profile) : null;
  const system = [
    "You are an expert curriculum designer helping personalize a single competency/lesson node from a lifelong skill tree.",
    "Return ONLY valid JSON (no prose outside JSON) with this exact shape:",
    '{"title":"string","objectives":["string"],"activities":["string"],"materials":["string"],"assessment":"string","notes":"string"}',
    "Keep it practical, engaging, and tailored to the learner.",
  ].join("\n");

  const user = JSON.stringify({
    learner: {
      name: person?.profile?.name || "Learner",
      ageYears: age,
    },
    subject: {
      id: subject?.id || "",
      name: subject?.name || "",
    },
    skillNode: {
      id: node.id,
      title: node.title,
      description: node.description || "",
      branch: node.branch || "",
      prerequisites: node.prerequisites || [],
      publicFloor: node.publicFloor || null,
    },
    learnerContext: defaultContext || "",
    personalizationRequest: prompt || "Create an engaging, tailored lesson plan for this skill.",
  }, null, 2);

  return { system, user };
}

export function parseLlmJson(text: unknown): Record<string, unknown> {
  const s = String(text || "").trim();
  try {
    const direct = JSON.parse(s);
    if (direct && typeof direct === "object" && !Array.isArray(direct)) return direct;
  } catch { /* fall through to fence/brace extraction */ }
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : s;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("LLM response did not contain JSON.");
  return JSON.parse(candidate.slice(start, end + 1));
}

export class OpenAICompatLlmProvider implements LlmProvider {
  readonly id = "openai-compat";
  readonly name = "OpenAI / Compatible";
  readonly description = "Works with OpenAI, OpenRouter, Groq, Ollama (localhost:11434/v1), LM Studio, or any OpenAI-compatible endpoint.";
  readonly defaultConfig = { baseUrl: "https://api.openai.com/v1", apiKey: "", model: "gpt-4o-mini" };
  private _fetch: FetchLike;

  constructor(fetchImpl: FetchLike = globalThis.fetch?.bind(globalThis) as FetchLike) {
    this._fetch = fetchImpl;
  }

  async personalizeNode({ person, subject, node, prompt, defaultContext, config }: LlmPersonalizeRequest): Promise<PersonalizationDraft | null> {
    const baseUrl = String(config?.baseUrl || this.defaultConfig.baseUrl).replace(/\/+$/, "");
    const model = String(config?.model || this.defaultConfig.model).trim();
    const apiKey = String(config?.apiKey || "").trim();
    if (!baseUrl || !model) throw new Error("Configure Base URL and Model in Settings → AI / LLM Hookup.");

    const { system, user } = buildPersonalizationPrompt({ person, subject, node, prompt, defaultContext });
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const res = await this._fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.7,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `LLM request failed (${res.status})`);
    const content = data?.choices?.[0]?.message?.content;
    const parsed = parseLlmJson(content);
    return M.normalizePersonalization({
      ...parsed,
      prompt,
      providerId: this.id,
      model,
      generatedAt: new Date().toISOString(),
    });
  }
}

export class GeminiLlmProvider implements LlmProvider {
  readonly id = "gemini";
  readonly name = "Google Gemini";
  readonly description = "Direct Gemini REST API (generativelanguage.googleapis.com).";
  readonly defaultConfig = { baseUrl: "https://generativelanguage.googleapis.com/v1beta", apiKey: "", model: "gemini-2.5-flash" };
  private _fetch: FetchLike;

  constructor(fetchImpl: FetchLike = globalThis.fetch?.bind(globalThis) as FetchLike) {
    this._fetch = fetchImpl;
  }

  async personalizeNode({ person, subject, node, prompt, defaultContext, config }: LlmPersonalizeRequest): Promise<PersonalizationDraft | null> {
    const baseUrl = String(config?.baseUrl || this.defaultConfig.baseUrl).replace(/\/+$/, "");
    const model = String(config?.model || this.defaultConfig.model).trim();
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey || !model) throw new Error("Configure Gemini API Key and Model in Settings → AI / LLM Hookup.");

    const { system, user } = buildPersonalizationPrompt({ person, subject, node, prompt, defaultContext });
    const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
    const res = await this._fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Gemini request failed (${res.status})`);
    const parts: any[] = data?.candidates?.[0]?.content?.parts ?? [];
    const content = parts.filter((p) => !p?.thought && typeof p?.text === "string").map((p) => p.text).join("");
    const parsed = parseLlmJson(content);
    return M.normalizePersonalization({
      ...parsed,
      prompt,
      providerId: this.id,
      model,
      generatedAt: new Date().toISOString(),
    });
  }
}

export class AnthropicLlmProvider implements LlmProvider {
  readonly id = "anthropic";
  readonly name = "Anthropic Claude";
  readonly description = "Direct Anthropic Messages API (requires browser-access enabled key or proxy URL).";
  readonly defaultConfig = { baseUrl: "https://api.anthropic.com/v1", apiKey: "", model: "claude-sonnet-4-20250514" };
  private _fetch: FetchLike;

  constructor(fetchImpl: FetchLike = globalThis.fetch?.bind(globalThis) as FetchLike) {
    this._fetch = fetchImpl;
  }

  async personalizeNode({ person, subject, node, prompt, defaultContext, config }: LlmPersonalizeRequest): Promise<PersonalizationDraft | null> {
    const baseUrl = String(config?.baseUrl || this.defaultConfig.baseUrl).replace(/\/+$/, "");
    const model = String(config?.model || this.defaultConfig.model).trim();
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey || !model) throw new Error("Configure Anthropic API Key and Model in Settings → AI / LLM Hookup.");

    const { system, user } = buildPersonalizationPrompt({ person, subject, node, prompt, defaultContext });
    const res = await this._fetch(`${baseUrl}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model,
        max_tokens: 1400,
        system,
        messages: [{ role: "user", content: user }],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Anthropic request failed (${res.status})`);
    const content = data?.content?.find((b: any) => b.type === "text")?.text;
    const parsed = parseLlmJson(content);
    return M.normalizePersonalization({
      ...parsed,
      prompt,
      providerId: this.id,
      model,
      generatedAt: new Date().toISOString(),
    });
  }
}

export function createLlmRegistry({ storage = defaultStorage(), fetchImpl }: { storage?: StorageLike; fetchImpl?: FetchLike } = {}) {
  const registry = new ProviderRegistry<LlmProvider>("llm", ["personalizeNode"]);
  registry.register(new OpenAICompatLlmProvider(fetchImpl));
  registry.register(new GeminiLlmProvider(fetchImpl));
  registry.register(new AnthropicLlmProvider(fetchImpl));

  const saved = readLlmConfig(storage);
  if (saved.providerId && registry.get(saved.providerId)) {
    registry.setActive(saved.providerId);
  }

  return {
    registry,
    getConfig: (): LlmStoredConfig => readLlmConfig(storage),
    saveConfig: (cfg: Partial<LlmStoredConfig>): LlmStoredConfig => {
      const clean = writeLlmConfig(cfg, storage);
      if (clean.providerId && registry.get(clean.providerId)) registry.setActive(clean.providerId);
      return clean;
    },
    async personalize({ person, subject, node, prompt }: { person: PersonRecord; subject: Subject; node: SkillNode; prompt: string }): Promise<PersonalizationDraft> {
      const cfg = readLlmConfig(storage);
      const prov = registry.getActive();
      if (!prov) throw new Error("No LLM provider selected.");
      const provCfg = { ...(prov.defaultConfig || {}), ...(cfg.providers?.[prov.id] || {}) };
      const res = await prov.personalizeNode({
        person,
        subject,
        node,
        prompt,
        defaultContext: cfg.defaultContext || "",
        config: provCfg,
      });
      if (!res) throw new Error("LLM returned an empty personalization.");
      return res;
    },
  };
}
