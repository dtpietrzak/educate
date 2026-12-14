// RecordProvider backed by Firebase Firestore REST.

import * as M from "../models.ts";
import type { AccomplishmentRecord, ExportResult, FetchLike, RecordEntryInput, RecordProvider, StorageLike } from "../types.ts";
import { defaultStorage } from "./registry.ts";
import { readFirebaseConfig, readFirebaseSession } from "./firebase-person-provider.ts";

export class FirebaseRecordProvider implements RecordProvider {
  readonly id = "firebase-record";
  readonly name = "Firebase Accomplishment Record";
  readonly description = "Syncs each person's immutable accomplishment ledger to Cloud Firestore.";
  readonly capabilities = {
    appendOnly: true,
    supportsFileExport: true,
    supportsSync: true,
  };
  private _storage: StorageLike;
  private _fetch: FetchLike;

  constructor({ storage = defaultStorage(), fetchImpl = globalThis.fetch?.bind(globalThis) as FetchLike }: { storage?: StorageLike; fetchImpl?: FetchLike } = {}) {
    this._storage = storage;
    this._fetch = fetchImpl;
  }

  isConfigured(): boolean {
    const c = readFirebaseConfig(this._storage);
    const s = readFirebaseSession(this._storage);
    return Boolean(c.apiKey && c.projectId && s && s.uid && s.idToken);
  }

  private _docUrl(uid: string, personId: string): string {
    const { projectId } = readFirebaseConfig(this._storage);
    if (!projectId) throw new Error("Firebase is not configured.");
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/users/${encodeURIComponent(uid)}/records/${encodeURIComponent(personId)}`;
  }

  private async _firestore(url: string, options: RequestInit = {}): Promise<any> {
    const s = readFirebaseSession(this._storage);
    if (!s || !s.uid || !s.idToken) throw new Error("Please sign in to Firebase first.");
    const res = await this._fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${s.idToken}`,
        ...(options.headers || {}),
      },
    });
    if (res.status === 404) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Firestore error (${res.status})`);
    return data;
  }

  async loadRecord(personId: string, personName = "Learner"): Promise<AccomplishmentRecord> {
    const s = readFirebaseSession(this._storage);
    if (!s || !s.uid) return M.createEmptyRecord({ personId, personName });
    const doc = await this._firestore(this._docUrl(s.uid, personId));
    const raw = doc?.fields?.payloadJson?.stringValue;
    return raw ? M.normalizeRecord(JSON.parse(raw)) : M.createEmptyRecord({ personId, personName });
  }

  private async _write(personId: string, rec: AccomplishmentRecord): Promise<AccomplishmentRecord> {
    const s = readFirebaseSession(this._storage);
    if (!s || !s.uid) throw new Error("Please sign in to Firebase first.");
    await this._firestore(this._docUrl(s.uid, personId), {
      method: "PATCH",
      body: JSON.stringify({
        fields: {
          personName: { stringValue: rec.personName },
          entryCount: { integerValue: String(rec.entries.length) },
          updatedAt: { stringValue: rec.updatedAt },
          payloadJson: { stringValue: JSON.stringify(rec) },
        },
      }),
    });
    return rec;
  }

  async appendEntry(personId: string, personName: string, entryInput: RecordEntryInput): Promise<AccomplishmentRecord> {
    const current = await this.loadRecord(personId, personName);
    const updated = await M.appendRecordEntry(current, entryInput);
    updated.personId = personId;
    updated.personName = personName || updated.personName;
    return this._write(personId, updated);
  }

  async importRecord(raw: unknown): Promise<AccomplishmentRecord> {
    const rec = M.normalizeRecord(raw);
    const check = await M.verifyRecordChain(rec);
    if (!check.valid) {
      throw new Error("Accomplishment Record failed integrity verification: " + check.errors[0]);
    }
    return this._write(rec.personId, rec);
  }

  async exportRecord(personId: string, personName = "Learner"): Promise<ExportResult<AccomplishmentRecord>> {
    const rec = await this.loadRecord(personId, personName);
    return {
      filename: `school-record-${M.slugify(rec.personName || personName)}-${M.dateStr()}.json`,
      data: rec,
    };
  }

  async deleteRecord(personId: string): Promise<void> {
    const s = readFirebaseSession(this._storage);
    if (!s || !s.uid) return;
    await this._firestore(this._docUrl(s.uid, personId), { method: "DELETE" });
  }
}
