// RecordProvider backed by browser localStorage + JSON file import/export.

import * as M from "../models.ts";
import type { AccomplishmentRecord, ExportResult, RecordEntryInput, RecordProvider, StorageLike } from "../types.ts";
import { defaultStorage } from "./registry.ts";

const RECORD_PREFIX = "school:v2:record:";

export class LocalRecordProvider implements RecordProvider {
  readonly id = "local-record";
  readonly name = "Local Accomplishment Record";
  readonly description = "Stores each person's append-only accomplishment ledger in localStorage with verifiable JSON export.";
  readonly capabilities = {
    appendOnly: true,
    supportsFileExport: true,
    supportsSync: false,
  };
  private _storage: StorageLike;

  constructor(storage: StorageLike = defaultStorage()) {
    this._storage = storage;
  }

  async loadRecord(personId: string, personName = "Learner"): Promise<AccomplishmentRecord> {
    const raw = this._storage.getItem(RECORD_PREFIX + personId);
    if (!raw) return M.createEmptyRecord({ personId, personName });
    try {
      return M.normalizeRecord(JSON.parse(raw));
    } catch (_) {
      return M.createEmptyRecord({ personId, personName });
    }
  }

  async appendEntry(personId: string, personName: string, entryInput: RecordEntryInput): Promise<AccomplishmentRecord> {
    const current = await this.loadRecord(personId, personName);
    const updated = await M.appendRecordEntry(current, entryInput);
    updated.personId = personId;
    updated.personName = personName || updated.personName;
    this._storage.setItem(RECORD_PREFIX + personId, JSON.stringify(updated));
    return updated;
  }

  async importRecord(raw: unknown): Promise<AccomplishmentRecord> {
    const rec = M.normalizeRecord(raw);
    const check = await M.verifyRecordChain(rec);
    if (!check.valid) {
      throw new Error("Accomplishment Record failed integrity verification: " + check.errors[0]);
    }
    this._storage.setItem(RECORD_PREFIX + rec.personId, JSON.stringify(rec));
    return rec;
  }

  async exportRecord(personId: string, personName = "Learner"): Promise<ExportResult<AccomplishmentRecord>> {
    const rec = await this.loadRecord(personId, personName);
    return {
      filename: `school-record-${M.slugify(rec.personName || personName)}-${M.dateStr()}.json`,
      data: rec,
    };
  }

  async deleteRecord(personId: string): Promise<void> {
    this._storage.removeItem(RECORD_PREFIX + personId);
  }
}
