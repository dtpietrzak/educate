// PersonStorageProvider backed by Firebase (Firebase Auth REST + Cloud Firestore REST).

import * as M from "../models.ts";
import type { ExportResult, FetchLike, PersonRecord, PersonStorageProvider, PersonSummary, StorageLike } from "../types.ts";
import { defaultStorage } from "./registry.ts";

const CONFIG_KEY = "school:v2:firebase:config";
const SESSION_KEY = "school:v2:firebase:session";

const AUTH_BASE = "https://identitytoolkit.googleapis.com/v1";
const TOKEN_BASE = "https://securetoken.googleapis.com/v1";

export interface FirebaseConfig {
  apiKey: string;
  projectId: string;
  authDomain: string;
}

export interface FirebaseSession {
  uid: string;
  email: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
}

export function readFirebaseConfig(storage: StorageLike = defaultStorage()): FirebaseConfig {
  try {
    const raw = storage.getItem(CONFIG_KEY);
    return raw ? JSON.parse(raw) : { apiKey: "", projectId: "", authDomain: "" };
  } catch (_) {
    return { apiKey: "", projectId: "", authDomain: "" };
  }
}

export function writeFirebaseConfig(config: Partial<FirebaseConfig>, storage: StorageLike = defaultStorage()): FirebaseConfig {
  const clean: FirebaseConfig = {
    apiKey: String(config?.apiKey || "").trim(),
    projectId: String(config?.projectId || "").trim(),
    authDomain: String(config?.authDomain || "").trim(),
  };
  storage.setItem(CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

export function readFirebaseSession(storage: StorageLike = defaultStorage()): FirebaseSession | null {
  try {
    const raw = storage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function writeFirebaseSession(session: FirebaseSession | null, storage: StorageLike = defaultStorage()): void {
  if (!session) storage.removeItem(SESSION_KEY);
  else storage.setItem(SESSION_KEY, JSON.stringify(session));
}

export class FirebasePersonProvider implements PersonStorageProvider {
  readonly id = "firebase";
  readonly name = "Firebase Cloud";
  readonly description = "Syncs each person's profile and progress to your own Firebase project (Auth + Firestore).";
  readonly capabilities = {
    requiresAuth: true,
    supportsSync: true,
    supportsFileExport: true,
    supportsMultipleAccounts: true,
  };
  private _storage: StorageLike;
  private _fetch: FetchLike;

  constructor({ storage = defaultStorage(), fetchImpl = globalThis.fetch?.bind(globalThis) as FetchLike }: { storage?: StorageLike; fetchImpl?: FetchLike } = {}) {
    this._storage = storage;
    this._fetch = fetchImpl;
  }

  getConfig(): FirebaseConfig {
    return readFirebaseConfig(this._storage);
  }

  configure(config: Partial<FirebaseConfig>): FirebaseConfig {
    return writeFirebaseConfig(config, this._storage);
  }

  isConfigured(): boolean {
    const c = this.getConfig();
    return Boolean(c.apiKey && c.projectId);
  }

  getSession(): { signedIn: boolean; email: string | null; uid: string | null; expiresAt?: number } {
    const s = readFirebaseSession(this._storage);
    if (!s || !s.uid || !s.idToken) return { signedIn: false, email: null, uid: null };
    return { signedIn: true, email: s.email || null, uid: s.uid, expiresAt: s.expiresAt || 0 };
  }

  private _requireConfig(): FirebaseConfig {
    const c = this.getConfig();
    if (!c.apiKey || !c.projectId) {
      throw new Error("Firebase is not configured yet. Add your Firebase API Key and Project ID in Settings.");
    }
    return c;
  }

  private async _authRequest(endpoint: string, body: Record<string, unknown>) {
    const { apiKey } = this._requireConfig();
    const res = await this._fetch(`${AUTH_BASE}/${endpoint}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `Firebase auth failed (${res.status})`;
      throw new Error(msg);
    }
    const session: FirebaseSession = {
      uid: data.localId,
      email: data.email || "",
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      expiresAt: Date.now() + (Number(data.expiresIn) || 3600) * 1000 - 60_000,
    };
    writeFirebaseSession(session, this._storage);
    return this.getSession();
  }

  async signIn({ email, password }: { email: string; password: string }) {
    if (!email || !password) throw new Error("Email and password are required.");
    return this._authRequest("accounts:signInWithPassword", { email, password, returnSecureToken: true });
  }

  async signUp({ email, password }: { email: string; password: string }) {
    if (!email || !password) throw new Error("Email and password are required.");
    return this._authRequest("accounts:signUp", { email, password, returnSecureToken: true });
  }

  async signOut(): Promise<void> {
    writeFirebaseSession(null, this._storage);
  }

  private async _ensureToken(): Promise<FirebaseSession> {
    const { apiKey } = this._requireConfig();
    const s = readFirebaseSession(this._storage);
    if (!s || !s.uid || !s.idToken) {
      throw new Error("Please sign in to Firebase first.");
    }
    if (s.expiresAt && Date.now() < s.expiresAt) return s;
    if (!s.refreshToken) return s;

    const res = await this._fetch(`${TOKEN_BASE}/token?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(s.refreshToken)}`,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error("Firebase session expired. Please sign in again.");
    const next: FirebaseSession = {
      ...s,
      idToken: data.id_token,
      refreshToken: data.refresh_token || s.refreshToken,
      expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 60_000,
    };
    writeFirebaseSession(next, this._storage);
    return next;
  }

  private _docUrl(uid: string, personId: string | null = null): string {
    const { projectId } = this._requireConfig();
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/users/${encodeURIComponent(uid)}/people`;
    return personId ? `${base}/${encodeURIComponent(personId)}` : base;
  }

  private async _firestore(url: string, options: RequestInit = {}): Promise<any> {
    const session = await this._ensureToken();
    const res = await this._fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.idToken}`,
        ...(options.headers || {}),
      },
    });
    if (res.status === 404) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `Firestore request failed (${res.status})`;
      throw new Error(msg);
    }
    return data;
  }

  private _parseDoc(doc: any): PersonRecord | null {
    const raw = doc?.fields?.payloadJson?.stringValue;
    if (!raw) return null;
    return M.normalizePerson(JSON.parse(raw));
  }

  async listPeople(): Promise<PersonSummary[]> {
    const session = await this._ensureToken();
    const data = await this._firestore(this._docUrl(session.uid));
    if (!data || !Array.isArray(data.documents)) return [];
    const out: PersonSummary[] = [];
    for (const doc of data.documents) {
      try {
        const person = this._parseDoc(doc);
        if (person) {
          out.push({
            id: person.profile.id,
            name: person.profile.name,
            avatar: person.profile.avatar,
            color: person.profile.color,
            birthdate: person.profile.birthdate,
            ageYears: person.profile.ageYears,
            curriculumName: person.curriculumRef?.name || "",
            updatedAt: person.updatedAt,
            dirty: false,
          });
        }
      } catch (_) { /* skip malformed doc */ }
    }
    return out;
  }

  async loadPerson(personId: string): Promise<PersonRecord | null> {
    const session = await this._ensureToken();
    const doc = await this._firestore(this._docUrl(session.uid, personId));
    return doc ? this._parseDoc(doc) : null;
  }

  async savePerson(personRecord: PersonRecord): Promise<PersonRecord> {
    const session = await this._ensureToken();
    const normalized = M.normalizePerson(personRecord);
    normalized.updatedAt = new Date().toISOString();
    const id = normalized.profile.id;
    await this._firestore(this._docUrl(session.uid, id), {
      method: "PATCH",
      body: JSON.stringify({
        fields: {
          name: { stringValue: normalized.profile.name },
          updatedAt: { stringValue: normalized.updatedAt },
          payloadJson: { stringValue: JSON.stringify(normalized) },
        },
      }),
    });
    return normalized;
  }

  async deletePerson(personId: string): Promise<void> {
    const session = await this._ensureToken();
    await this._firestore(this._docUrl(session.uid, personId), { method: "DELETE" });
  }

  async exportPerson(personId: string): Promise<ExportResult<PersonRecord>> {
    const person = await this.loadPerson(personId);
    if (!person) throw new Error(`Person "${personId}" not found in Firebase.`);
    return {
      filename: `school-person-${M.slugify(person.profile.name)}-${M.dateStr()}.json`,
      data: person,
    };
  }

  async importPerson(raw: unknown): Promise<PersonRecord> {
    const person = M.normalizePerson(raw);
    return this.savePerson(person);
  }
}
