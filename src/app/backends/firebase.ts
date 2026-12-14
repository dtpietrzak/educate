// Your own Firebase project: Email/Password sign-in and Cloud Firestore, over REST (no SDK).
import { derive, randomHex } from "./crypto.ts";
import type { Backend, BackendContext, RemoteDoc } from "./types.ts";

const CONFIG = "educate:t1:firebase:config";
const SESSION = "educate:t1:firebase:session";

interface Config { apiKey: string; projectId: string }
interface Session {
  uid: string; email: string; idToken: string; refreshToken: string; expiresAt: number;
  /** Lets the password unlock the teacher view while offline. */
  salt: string; hash: string;
}

export const FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}`;

const ERRORS: Record<string, string> = {
  EMAIL_EXISTS: "That email already has an account. Sign in instead.",
  INVALID_LOGIN_CREDENTIALS: "Wrong email or password",
  EMAIL_NOT_FOUND: "Wrong email or password",
  INVALID_PASSWORD: "Wrong email or password",
  WEAK_PASSWORD: "Use at least 6 characters",
  OPERATION_NOT_ALLOWED: "Turn on Email/Password sign-in in your Firebase project",
  CONFIGURATION_NOT_FOUND: "Turn on Authentication in your Firebase project",
  API_KEY_INVALID: "That API key isn't valid",
};

export class OfflineError extends Error {}

/** Deployments can ship their own project so nobody has to type it. */
const env = ((import.meta as any).env ?? {}) as Record<string, string | undefined>;

export function parseFirebaseSnippet(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["apiKey", "projectId"]) {
    const hit = text.match(new RegExp(`["']?${key}["']?\\s*[:=]\\s*["']([^"']+)["']`));
    if (hit) out[key] = hit[1];
  }
  return out;
}

export function firebaseBackend({ storage, fetch }: BackendContext): Backend {
  const read = <T>(k: string): T | null => {
    const raw = storage.getItem(k);
    return raw ? JSON.parse(raw) : null;
  };
  const config = (): Config => read<Config>(CONFIG) ?? { apiKey: env.VITE_FIREBASE_API_KEY ?? "", projectId: env.VITE_FIREBASE_PROJECT_ID ?? "" };
  const session = () => read<Session>(SESSION);
  const keep = (s: Session) => storage.setItem(SESSION, JSON.stringify(s));

  async function call(url: string, init: RequestInit): Promise<any> {
    let res: Response;
    try { res = await fetch(url, init); } catch { throw new OfflineError("Can't reach Firebase. Check your connection."); }
    const body: any = await res.json().catch(() => ({}));
    if (res.ok) return body;
    const code = String(body?.error?.message ?? "").split(/[ :]/)[0];
    const isFirestore = url.startsWith("https://firestore.googleapis.com/");
    if (isFirestore && res.status === 403) throw new Error("Firestore refused access. Publish the security rules from setup.");
    if (isFirestore && res.status === 404) throw new Error("Firestore database not found. Create it in your Firebase project.");
    throw new Error(ERRORS[code] ?? body?.error?.message ?? `Firebase error ${res.status}`);
  }

  const auth = (method: string, body: unknown) => call(
    `https://identitytoolkit.googleapis.com/v1/accounts:${method}?key=${encodeURIComponent(config().apiKey)}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  async function remember(email: string, password: string, r: any): Promise<void> {
    const salt = randomHex(16);
    keep({
      uid: r.localId, email, idToken: r.idToken, refreshToken: r.refreshToken,
      expiresAt: Date.now() + Number(r.expiresIn ?? 3600) * 1000, salt, hash: await derive(password, salt),
    });
  }

  const signIn = async (email: string, password: string) =>
    remember(email, password, await auth("signInWithPassword", { email, password, returnSecureToken: true }));

  async function token(): Promise<Session> {
    const s = session();
    if (!s) throw new Error("Sign in to Firebase again");
    if (Date.now() < s.expiresAt - 60_000) return s;
    const r = await call(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(config().apiKey)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grant_type: "refresh_token", refresh_token: s.refreshToken }),
    });
    const next = { ...s, idToken: r.id_token, refreshToken: r.refresh_token, expiresAt: Date.now() + Number(r.expires_in) * 1000 };
    keep(next);
    return next;
  }

  async function firestore(path: string, init: RequestInit = {}): Promise<any> {
    const s = await token();
    return call(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config().projectId)}/databases/(default)/documents/users/${s.uid}/educate${path}`,
      { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.idToken}` } });
  }

  return {
    id: "firebase",
    name: "Your Firebase",
    icon: "☁️",
    summary: "A real login that works on every device, synced to a free Firebase project that you own.",
    setup: {
      isDone: () => !!(config().apiKey && config().projectId),
      fields: [{ key: "apiKey", label: "Web API key", placeholder: "AIza…" }, { key: "projectId", label: "Project ID", placeholder: "my-family-educate" }],
      values: () => ({ ...config() }),
      save: (v) => storage.setItem(CONFIG, JSON.stringify({ apiKey: (v.apiKey ?? "").trim(), projectId: (v.projectId ?? "").trim() })),
      parse: parseFirebaseSnippet,
      steps: [
        "At console.firebase.google.com, create a project.",
        "Build → Authentication → Sign-in method: turn on Email/Password.",
        "Build → Firestore Database: create a database, then paste the rules below into its Rules tab and publish.",
        "Project settings → Your apps: add a Web app, then paste its config here.",
      ],
      snippet: { title: "Firestore security rules", code: FIRESTORE_RULES },
    },
    identity: { label: "Email", type: "email" },
    account: () => {
      const s = session();
      return s ? { id: "firebase:" + s.uid, label: s.email } : null;
    },
    async register(email, password) {
      await remember(email, password, await auth("signUp", { email, password, returnSecureToken: true }));
      return {};
    },
    signIn,
    async verify(password) {
      const s = session();
      if (!s) return false;
      try {
        await signIn(s.email, password);
        return true;
      } catch (e) {
        if (e instanceof OfflineError) return (await derive(password, s.salt)) === s.hash;
        if (e instanceof Error && e.message === ERRORS.INVALID_PASSWORD) return false;
        throw e;
      }
    },
    async changePassword(current, next) {
      const email = session()!.email;
      await signIn(email, current);
      await remember(email, next, await auth("update", { idToken: session()!.idToken, password: next, returnSecureToken: true }));
    },
    recover: { kind: "email", send: async (email) => void (await auth("sendOobCode", { requestType: "PASSWORD_RESET", email })) },
    forget: () => storage.removeItem(SESSION),
    remote: {
      async list() {
        const out: RemoteDoc[] = [];
        let page = "";
        do {
          const r = await firestore(`?pageSize=100${page ? "&pageToken=" + encodeURIComponent(page) : ""}`);
          for (const d of r.documents ?? []) {
            const json = d.fields?.json?.stringValue;
            if (typeof json === "string") out.push({ key: String(d.name).split("/").pop()!, json });
          }
          page = r.nextPageToken ?? "";
        } while (page);
        return out;
      },
      put: async (key, json) => void (await firestore("/" + encodeURIComponent(key), { method: "PATCH", body: JSON.stringify({ fields: { json: { stringValue: json } } }) })),
    },
  };
}
