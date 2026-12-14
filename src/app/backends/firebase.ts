// Your own Firebase project: Email/Password sign-in and Cloud Firestore, over REST (no SDK).
import { decrypt, derive, encrypt, randomHex } from "./crypto.ts";
import type { Backend, BackendContext, Handoff, RemoteDoc, Sharing } from "./types.ts";

const CONFIG = "educate:t1:firebase:config";
const SESSION = "educate:t1:firebase:session";
const INVITE_DAYS = 7;
const HANDOFF_MINUTES = 10;

interface Config { apiKey: string; projectId: string }
interface Session {
  uid: string; email: string; idToken: string; refreshToken: string; expiresAt: number;
  /** Lets the password unlock the teacher view while offline. */
  salt: string; hash: string;
  /** Another teacher's account whose data this one shares. */
  space?: string;
}

export const FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Your own account: everything under it.
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
    // Teachers you invited: the children, classrooms and curriculums, nothing else.
    match /users/{uid}/educate/{doc} {
      allow read, write: if request.auth != null
        && exists(/databases/$(database)/documents/users/$(uid)/members/$(request.auth.uid));
    }
    // Joining takes an unexpired invite, and uses it up.
    match /users/{uid}/members/{member} {
      allow create: if request.auth != null && request.auth.uid == member
        && request.resource.data.keys().hasOnly(['code', 'email'])
        && request.resource.data.email == request.auth.token.email
        && get(/databases/$(database)/documents/users/$(uid)/invites/$(request.resource.data.code)).data.expires > request.time
        && !existsAfter(/databases/$(database)/documents/users/$(uid)/invites/$(request.resource.data.code));
      allow delete: if request.auth != null && request.auth.uid == member;
    }
    match /users/{uid}/invites/{code} {
      allow delete: if request.auth != null
        && !exists(/databases/$(database)/documents/users/$(uid)/members/$(request.auth.uid))
        && getAfter(/databases/$(database)/documents/users/$(uid)/members/$(request.auth.uid)).data.code == code;
    }
    // One-time login links for your other devices: encrypted with a key in the link,
    // expires in 10 minutes, and is deleted on first use.
    match /users/{uid}/handoffs/{code} {
      allow get, delete: if resource.data.expires > request.time;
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

  const database = () => `projects/${config().projectId}/databases/(default)/documents`;
  const api = (path: string) => `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config().projectId)}/databases/(default)/documents${path}`;
  const bearer = (idToken: string) => ({ "Content-Type": "application/json", Authorization: `Bearer ${idToken}` });

  /** The shared space this account joined, if any. Kept in the account so every device finds it. */
  async function joinedSpace(uid: string, idToken: string): Promise<string | undefined> {
    let res: Response;
    try { res = await fetch(api(`/users/${uid}/link/space`), { headers: bearer(idToken) }); } catch { throw new OfflineError("Can't reach Firebase. Check your connection."); }
    if (res.status === 404) return undefined;
    if (!res.ok) throw new Error("Firestore refused access. Publish the security rules from setup.");
    return ((await res.json()) as any).fields?.space?.stringValue || undefined;
  }

  async function remember(email: string, password: string, r: any): Promise<void> {
    const salt = randomHex(16);
    keep({
      space: await joinedSpace(r.localId, r.idToken),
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

  /** A request under the signed-in teacher's token. */
  async function firestore(path: string, init: RequestInit = {}): Promise<any> {
    const s = await token();
    return call(api(path), { ...init, headers: bearer(s.idToken) });
  }

  /** The documents of whichever space this account uses. */
  async function documents(path: string, init: RequestInit = {}): Promise<any> {
    const s = await token();
    try {
      return await firestore(`/users/${s.space ?? s.uid}/educate${path}`, init);
    } catch (e) {
      if (s.space && e instanceof Error && e.message.startsWith("Firestore refused")) {
        throw new Error("These children are no longer shared with you. Choose Stop sharing in Settings.");
      }
      throw e;
    }
  }

  async function all(get: (query: string) => Promise<any>): Promise<any[]> {
    const out: any[] = [];
    let page = "";
    do {
      const r = await get(`?pageSize=100${page ? "&pageToken=" + encodeURIComponent(page) : ""}`);
      out.push(...(r.documents ?? []));
      page = r.nextPageToken ?? "";
    } while (page);
    return out;
  }

  const lastPart = (name: unknown) => String(name).split("/").pop()!;
  /** Several writes that all happen or none do. */
  const commit = (writes: unknown[]) => firestore(":commit", { method: "POST", body: JSON.stringify({ writes }) });
  const strings = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: v }]));

  const sharing: Sharing = {
    joined: () => !!session()?.space,
    async invite() {
      const s = await token();
      const code = randomHex(16);
      await firestore(`/users/${s.uid}/invites/${code}`, {
        method: "PATCH",
        body: JSON.stringify({ fields: { expires: { timestampValue: new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString() } } }),
      });
      return { space: s.uid, code };
    },
    async join({ space, code }) {
      const s = await token();
      if (space === s.uid) throw new Error("That invite is your own. Send it to the other teacher.");
      if (s.space === space) return;
      if (s.space) throw new Error("Stop sharing with your current family first, in Settings.");
      // Both ids go into document paths.
      if (!/^\w+$/.test(space ?? "") || !/^\w+$/.test(code ?? "")) throw new Error("That invite link is damaged");
      const at = (path: string) => `${database()}/users/${path}`;
      try {
        await commit([
          { update: { name: at(`${space}/members/${s.uid}`), fields: strings({ code, email: s.email }) } },
          { delete: at(`${space}/invites/${code}`) },
          { update: { name: at(`${s.uid}/link/space`), fields: strings({ space }) } },
        ]);
      } catch (e) {
        if (e instanceof Error && !(e instanceof OfflineError)) throw new Error("That invite has been used or has expired. Ask for a new one.");
        throw e;
      }
      keep({ ...session()!, space });
    },
    async leave() {
      const s = await token();
      if (!s.space) return;
      await commit([
        { delete: `${database()}/users/${s.space}/members/${s.uid}` },
        { delete: `${database()}/users/${s.uid}/link/space` },
      ]);
      keep({ ...session()!, space: undefined });
    },
    async members() {
      const s = await token();
      const found = await all((query) => firestore(`/users/${s.uid}/members${query}`));
      return found.map((d) => ({ id: lastPart(d.name), label: String(d.fields?.email?.stringValue ?? "A teacher") }));
    },
    async remove(id) {
      const s = await token();
      await firestore(`/users/${s.uid}/members/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
  };

  const handoff: Handoff = {
    async create() {
      const s = await token();
      const code = randomHex(16);
      const { key, iv, cipher } = await encrypt(JSON.stringify({
        email: s.email, refreshToken: s.refreshToken, salt: s.salt, hash: s.hash,
      }));
      await firestore(`/users/${s.uid}/handoffs/${code}`, {
        method: "PATCH",
        body: JSON.stringify({
          fields: {
            cipher: { stringValue: cipher },
            iv: { stringValue: iv },
            expires: { timestampValue: new Date(Date.now() + HANDOFF_MINUTES * 60_000).toISOString() },
          },
        }),
      });
      return { uid: s.uid, code, key };
    },
    async redeem({ uid, code, key }) {
      if (!/^\w+$/.test(uid ?? "") || !/^\w+$/.test(code ?? "") || !key) {
        throw new Error("That login link is damaged");
      }
      const path = api(`/users/${uid}/handoffs/${code}`);
      let res: Response;
      try { res = await fetch(path); } catch { throw new OfflineError("Can't reach Firebase. Check your connection."); }
      if (res.status === 404) throw new Error("That login link has already been used or has expired. Make a new one on your other device.");
      if (res.status === 403) throw new Error("That login link has expired, was already used, or your Firestore rules need updating.");
      if (!res.ok) throw new Error(`Firebase error ${res.status}`);
      const doc: any = await res.json();
      // Delete immediately so the link can only be used once.
      await fetch(path, { method: "DELETE" }).catch(() => {});
      const cipher = doc.fields?.cipher?.stringValue;
      const iv = doc.fields?.iv?.stringValue;
      if (typeof cipher !== "string" || typeof iv !== "string") throw new Error("That login link is damaged");
      let payload: { email: string; refreshToken: string; salt: string; hash: string };
      try {
        payload = JSON.parse(await decrypt(cipher, iv, key));
      } catch {
        throw new Error("That login link is damaged");
      }
      if (!payload?.email || !payload?.refreshToken) throw new Error("That login link is damaged");
      const r = await call(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(config().apiKey)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grant_type: "refresh_token", refresh_token: payload.refreshToken }),
      });
      const resolvedUid = String(r.user_id ?? uid);
      const idToken = String(r.id_token);
      const refreshToken = String(r.refresh_token ?? payload.refreshToken);
      keep({
        space: await joinedSpace(resolvedUid, idToken),
        uid: resolvedUid,
        email: payload.email,
        idToken,
        refreshToken,
        expiresAt: Date.now() + Number(r.expires_in ?? 3600) * 1000,
        salt: payload.salt ?? "",
        hash: payload.hash ?? "",
      });
    },
  };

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
      // Named for the data, not the person, so a copy of shared data never ends up in a private account.
      return s ? { id: "firebase:" + (s.space ?? s.uid), label: s.email } : null;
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
    sharing,
    handoff,
    remote: {
      async list() {
        const out: RemoteDoc[] = [];
        for (const d of await all(documents)) {
          const json = d.fields?.json?.stringValue;
          if (typeof json === "string") out.push({ key: lastPart(d.name), json });
        }
        return out;
      },
      put: async (key, json) => void (await documents("/" + encodeURIComponent(key), { method: "PATCH", body: JSON.stringify({ fields: { json: { stringValue: json } } }) })),
    },
  };
}
