// CurriculumProvider that fetches curriculums from any remote HTTPS JSON URL and caches them offline.

import * as M from "../models.ts";
import type { Curriculum, CurriculumProvider, CurriculumSummary, ExportResult, FetchLike, StorageLike } from "../types.ts";
import { defaultStorage } from "./registry.ts";

const SOURCES_KEY = "school:v2:curriculums:url-sources";
const CACHE_PREFIX = "school:v2:curriculums:url-cache:";

interface UrlSource {
  id: string;
  url: string;
  fetchedAt: string;
}

export class UrlCurriculumProvider implements CurriculumProvider {
  readonly id = "url-curriculum";
  readonly name = "Remote URL Curriculums";
  readonly description = "Connect to a curriculum JSON hosted at any URL (GitHub, R2, website) and cache it offline.";
  readonly capabilities = {
    readOnly: true,
    supportsImport: true,
    supportsExport: true,
    supportsRemoteUrl: true,
  };
  private _storage: StorageLike;
  private _fetch: FetchLike;

  constructor({ storage = defaultStorage(), fetchImpl = globalThis.fetch?.bind(globalThis) as FetchLike }: { storage?: StorageLike; fetchImpl?: FetchLike } = {}) {
    this._storage = storage;
    this._fetch = fetchImpl;
  }

  private _readSources(): UrlSource[] {
    try {
      const raw = this._storage.getItem(SOURCES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  private _writeSources(list: UrlSource[]): void {
    this._storage.setItem(SOURCES_KEY, JSON.stringify(list));
  }

  async connectUrl(url: string): Promise<Curriculum> {
    const cleanUrl = String(url || "").trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      throw new Error("Please enter a valid http:// or https:// URL.");
    }
    const res = await this._fetch(cleanUrl, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`Could not fetch curriculum (${res.status}).`);
    const raw = await res.json();
    const cur = M.normalizeCurriculum(raw);
    this._storage.setItem(CACHE_PREFIX + cur.id, JSON.stringify(cur));
    const sources = this._readSources().filter((s) => s.id !== cur.id);
    sources.push({ id: cur.id, url: cleanUrl, fetchedAt: new Date().toISOString() });
    this._writeSources(sources);
    return cur;
  }

  async refreshCurriculum(curriculumId: string): Promise<Curriculum> {
    const src = this._readSources().find((s) => s.id === curriculumId);
    if (!src) throw new Error(`No URL source registered for "${curriculumId}".`);
    return this.connectUrl(src.url);
  }

  async listCurriculums(): Promise<CurriculumSummary[]> {
    const sources = this._readSources();
    const out: CurriculumSummary[] = [];
    for (const src of sources) {
      const cur = await this.loadCurriculum(src.id);
      if (cur) {
        out.push({
          id: cur.id,
          name: cur.name,
          description: cur.description,
          subjectCount: cur.subjects.length,
          nodeCount: cur.subjects.reduce((n, s) => n + s.nodes.length, 0),
          templateCount: cur.templates.length,
          updatedAt: cur.updatedAt,
          url: src.url,
          providerId: this.id,
        });
      }
    }
    return out;
  }

  async loadCurriculum(curriculumId: string): Promise<Curriculum | null> {
    const raw = this._storage.getItem(CACHE_PREFIX + curriculumId);
    if (!raw) return null;
    try {
      return M.normalizeCurriculum(JSON.parse(raw));
    } catch (_) {
      return null;
    }
  }

  async saveCurriculum(curriculum: Curriculum): Promise<Curriculum> {
    const normalized = M.normalizeCurriculum(curriculum);
    normalized.updatedAt = new Date().toISOString();
    this._storage.setItem(CACHE_PREFIX + normalized.id, JSON.stringify(normalized));
    return normalized;
  }

  async deleteCurriculum(curriculumId: string): Promise<void> {
    this._storage.removeItem(CACHE_PREFIX + curriculumId);
    this._writeSources(this._readSources().filter((s) => s.id !== curriculumId));
  }

  async importCurriculum(rawOrUrl: unknown): Promise<Curriculum> {
    if (typeof rawOrUrl === "string") return this.connectUrl(rawOrUrl);
    return this.saveCurriculum(M.normalizeCurriculum(rawOrUrl));
  }

  async exportCurriculum(curriculumId: string): Promise<ExportResult<Record<string, unknown>>> {
    const cur = await this.loadCurriculum(curriculumId);
    if (!cur) throw new Error(`Curriculum "${curriculumId}" not found.`);
    return {
      filename: `school-curriculum-${M.slugify(cur.name)}.json`,
      data: M.exportCurriculumFile(cur),
    };
  }
}
