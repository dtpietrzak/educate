// PersonStorageProvider backed by browser localStorage + JSON file import/export.

import * as M from "../models.ts";
import type { ExportResult, PersonRecord, PersonStorageProvider, PersonSummary, StorageLike } from "../types.ts";
import { defaultStorage } from "./registry.ts";

const INDEX_KEY = "school:v2:people:index";
const PERSON_PREFIX = "school:v2:person:";
const EXPORT_META_PREFIX = "school:v2:person:export:";

export class LocalFilePersonProvider implements PersonStorageProvider {
  readonly id = "local-file";
  readonly name = "Browser + File Export";
  readonly description = "Stores each person in localStorage on this browser. Export a person's JSON file to persist or move across devices, and import it anytime to load.";
  readonly capabilities = {
    requiresAuth: false,
    supportsSync: false,
    supportsFileExport: true,
    supportsMultipleAccounts: true,
  };
  private _storage: StorageLike;

  constructor(storage: StorageLike = defaultStorage()) {
    this._storage = storage;
  }

  isConfigured(): boolean { return true; }
  getConfig(): Record<string, unknown> { return {}; }
  configure(): void {}
  getSession() { return { signedIn: true, mode: "local" }; }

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

  private _exportMeta(personId: string): { exportedAt?: string } | null {
    try {
      const raw = this._storage.getItem(EXPORT_META_PREFIX + personId);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  private _setExportMeta(personId: string, meta: { exportedAt: string }): void {
    this._storage.setItem(EXPORT_META_PREFIX + personId, JSON.stringify(meta));
  }

  async listPeople(): Promise<PersonSummary[]> {
    const ids = this._readIndex();
    const out: PersonSummary[] = [];
    for (const id of ids) {
      const person = await this.loadPerson(id);
      if (person) {
        const meta = this._exportMeta(id);
        const dirty = !meta || !meta.exportedAt || (person.updatedAt > meta.exportedAt);
        out.push({
          id: person.profile.id,
          name: person.profile.name,
          avatar: person.profile.avatar,
          color: person.profile.color,
          birthdate: person.profile.birthdate,
          ageYears: person.profile.ageYears,
          curriculumName: person.curriculumRef?.name || "",
          updatedAt: person.updatedAt,
          exportedAt: meta?.exportedAt || null,
          dirty,
        });
      }
    }
    return out;
  }

  async loadPerson(personId: string): Promise<PersonRecord | null> {
    const raw = this._storage.getItem(PERSON_PREFIX + personId);
    if (!raw) return null;
    try {
      return M.normalizePerson(JSON.parse(raw));
    } catch (_) {
      return null;
    }
  }

  async savePerson(personRecord: PersonRecord): Promise<PersonRecord> {
    const normalized = M.normalizePerson(personRecord);
    normalized.updatedAt = new Date().toISOString();
    const id = normalized.profile.id;
    this._storage.setItem(PERSON_PREFIX + id, JSON.stringify(normalized));
    const idx = this._readIndex();
    if (!idx.includes(id)) {
      idx.push(id);
      this._writeIndex(idx);
    }
    return normalized;
  }

  async deletePerson(personId: string): Promise<void> {
    this._storage.removeItem(PERSON_PREFIX + personId);
    this._storage.removeItem(EXPORT_META_PREFIX + personId);
    const idx = this._readIndex().filter((x) => x !== personId);
    this._writeIndex(idx);
  }

  async exportPerson(personId: string): Promise<ExportResult<PersonRecord>> {
    const person = await this.loadPerson(personId);
    if (!person) throw new Error(`Person "${personId}" not found.`);
    const exportedAt = new Date().toISOString();
    this._setExportMeta(personId, { exportedAt });
    return {
      filename: `school-person-${M.slugify(person.profile.name)}-${M.dateStr()}.json`,
      data: person,
    };
  }

  async importPerson(raw: unknown): Promise<PersonRecord> {
    const person = M.normalizePerson(raw);
    const saved = await this.savePerson(person);
    this._setExportMeta(saved.profile.id, { exportedAt: saved.updatedAt });
    return saved;
  }

  isDirty(personId: string, updatedAt?: string): boolean {
    const meta = this._exportMeta(personId);
    if (!meta || !meta.exportedAt) return true;
    return !updatedAt || updatedAt > meta.exportedAt;
  }
}
