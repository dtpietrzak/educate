// CurriculumProvider backed by Firebase Firestore REST.

import * as M from "../models.ts";
import type { Curriculum, CurriculumProvider, CurriculumSummary, ExportResult, FetchLike, StorageLike } from "../types.ts";
import { defaultStorage } from "./registry.ts";
import { readFirebaseConfig, readFirebaseSession } from "./firebase-person-provider.ts";

export class FirebaseCurriculumProvider implements CurriculumProvider {
  readonly id = "firebase-curriculum";
  readonly name = "Firebase Curriculums";
  readonly description = "Stores and syncs curriculums in your Firebase Firestore project.";
  readonly capabilities = {
    readOnly: false,
    supportsImport: true,
    supportsExport: true,
    supportsRemoteUrl: false,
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

  private _docUrl(uid: string, curriculumId: string | null = null): string {
    const { projectId } = readFirebaseConfig(this._storage);
    if (!projectId) throw new Error("Firebase is not configured.");
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/users/${encodeURIComponent(uid)}/curriculums`;
    return curriculumId ? `${base}/${encodeURIComponent(curriculumId)}` : base;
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

  private _parseDoc(doc: any): Curriculum | null {
    const raw = doc?.fields?.payloadJson?.stringValue;
    return raw ? M.normalizeCurriculum(JSON.parse(raw)) : null;
  }

  async listCurriculums(): Promise<CurriculumSummary[]> {
    const s = readFirebaseSession(this._storage);
    if (!s || !s.uid) return [];
    const data = await this._firestore(this._docUrl(s.uid));
    if (!data || !Array.isArray(data.documents)) return [];
    const out: CurriculumSummary[] = [];
    for (const doc of data.documents) {
      try {
        const cur = this._parseDoc(doc);
        if (cur) {
          out.push({
            id: cur.id,
            name: cur.name,
            description: cur.description,
            subjectCount: cur.subjects.length,
            nodeCount: cur.subjects.reduce((n, sub) => n + sub.nodes.length, 0),
            templateCount: cur.templates.length,
            updatedAt: cur.updatedAt,
            providerId: this.id,
          });
        }
      } catch (_) { /* skip malformed */ }
    }
    return out;
  }

  async loadCurriculum(curriculumId: string): Promise<Curriculum | null> {
    const s = readFirebaseSession(this._storage);
    if (!s || !s.uid) return null;
    const doc = await this._firestore(this._docUrl(s.uid, curriculumId));
    return doc ? this._parseDoc(doc) : null;
  }

  async saveCurriculum(curriculum: Curriculum): Promise<Curriculum> {
    const s = readFirebaseSession(this._storage);
    if (!s || !s.uid) throw new Error("Please sign in to Firebase first.");
    const normalized = M.normalizeCurriculum(curriculum);
    normalized.updatedAt = new Date().toISOString();
    await this._firestore(this._docUrl(s.uid, normalized.id), {
      method: "PATCH",
      body: JSON.stringify({
        fields: {
          name: { stringValue: normalized.name },
          updatedAt: { stringValue: normalized.updatedAt },
          payloadJson: { stringValue: JSON.stringify(normalized) },
        },
      }),
    });
    return normalized;
  }

  async deleteCurriculum(curriculumId: string): Promise<void> {
    const s = readFirebaseSession(this._storage);
    if (!s || !s.uid) throw new Error("Please sign in to Firebase first.");
    await this._firestore(this._docUrl(s.uid, curriculumId), { method: "DELETE" });
  }

  async importCurriculum(raw: unknown): Promise<Curriculum> {
    return this.saveCurriculum(M.normalizeCurriculum(raw));
  }

  async exportCurriculum(curriculumId: string): Promise<ExportResult<Record<string, unknown>>> {
    const cur = await this.loadCurriculum(curriculumId);
    if (!cur) throw new Error(`Curriculum "${curriculumId}" not found in Firebase.`);
    return {
      filename: `school-curriculum-${M.slugify(cur.name)}.json`,
      data: M.exportCurriculumFile(cur),
    };
  }
}
