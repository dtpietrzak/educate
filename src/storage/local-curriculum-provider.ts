// CurriculumProvider backed by browser localStorage + JSON file import/export.

import * as M from "../models.ts";
import type { Curriculum, CurriculumProvider, CurriculumSummary, ExportResult, StorageLike } from "../types.ts";
import { defaultStorage } from "./registry.ts";

const INDEX_KEY = "school:v2:curriculums:index";
const CUR_PREFIX = "school:v2:curriculum:";

export class LocalCurriculumProvider implements CurriculumProvider {
  readonly id = "local-curriculum";
  readonly name = "Local Curriculums";
  readonly description = "Stores custom and imported curriculums in this browser, with JSON file import & export.";
  readonly capabilities = {
    readOnly: false,
    supportsImport: true,
    supportsExport: true,
    supportsRemoteUrl: false,
  };
  private _storage: StorageLike;

  constructor(storage: StorageLike = defaultStorage()) {
    this._storage = storage;
  }

  private _readIndex(): string[] {
    try {
      const raw = this._storage.getItem(INDEX_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  private _writeIndex(list: string[]): void {
    this._storage.setItem(INDEX_KEY, JSON.stringify(list));
  }

  async listCurriculums(): Promise<CurriculumSummary[]> {
    const ids = this._readIndex();
    const out: CurriculumSummary[] = [];
    for (const id of ids) {
      const cur = await this.loadCurriculum(id);
      if (cur) {
        out.push({
          id: cur.id,
          name: cur.name,
          description: cur.description,
          subjectCount: cur.subjects.length,
          nodeCount: cur.subjects.reduce((n, s) => n + s.nodes.length, 0),
          templateCount: cur.templates.length,
          updatedAt: cur.updatedAt,
          providerId: this.id,
        });
      }
    }
    return out;
  }

  async loadCurriculum(curriculumId: string): Promise<Curriculum | null> {
    const raw = this._storage.getItem(CUR_PREFIX + curriculumId);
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
    this._storage.setItem(CUR_PREFIX + normalized.id, JSON.stringify(normalized));
    const idx = this._readIndex();
    if (!idx.includes(normalized.id)) {
      idx.push(normalized.id);
      this._writeIndex(idx);
    }
    return normalized;
  }

  async deleteCurriculum(curriculumId: string): Promise<void> {
    this._storage.removeItem(CUR_PREFIX + curriculumId);
    const idx = this._readIndex().filter((x) => x !== curriculumId);
    this._writeIndex(idx);
  }

  async importCurriculum(raw: unknown): Promise<Curriculum> {
    const normalized = M.normalizeCurriculum(raw);
    return this.saveCurriculum(normalized);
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
