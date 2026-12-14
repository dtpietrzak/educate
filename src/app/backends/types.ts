// A storage plug-in: who you are, and (optionally) a database to sync with.
// The app always reads and writes a local copy, so every plug-in works offline once signed in.
import type { StorageLike } from "../../types.ts";

export interface Account {
  /** Owns the local copy. Data is never merged between two different remote accounts. */
  id: string;
  /** What to call the teacher, or their email. */
  label: string;
}

/** One stored document. The plug-in only has to keep the string under the key. */
export interface RemoteDoc { key: string; json: string }

export interface Remote {
  list(): Promise<RemoteDoc[]>;
  put(key: string, json: string): Promise<void>;
}

export interface Member { id: string; label: string }

/** Teachers with their own sign-ins using one set of data. */
export interface Sharing {
  /** True when this account is using another teacher's data. */
  joined(): boolean;
  /** Makes an invite for one person, to travel in a link. */
  invite(): Promise<Record<string, string>>;
  /** Moves this signed-in account to the inviter's data. */
  join(invite: Record<string, string>): Promise<void>;
  /** Back to this account's own data. */
  leave(): Promise<void>;
  /** Who was invited and joined. Only the inviter can ask. */
  members(): Promise<Member[]>;
  remove(id: string): Promise<void>;
}

/** One-time expiring login links for signing in on another of your own devices. */
export interface Handoff {
  /** Creates a short-lived, single-use login payload to travel in a link or QR code. */
  create(): Promise<Record<string, string>>;
  /** Redeems a login payload on a new device, signing this device in. */
  redeem(login: Record<string, string>): Promise<void>;
}

/** Connection settings a person types in before they can sign in. */
export interface Setup {
  isDone(): boolean;
  fields: { key: string; label: string; placeholder?: string }[];
  values(): Record<string, string>;
  save(values: Record<string, string>): void;
  /** Turns pasted text (such as a config snippet) into field values. */
  parse?(pasted: string): Record<string, string>;
  steps: string[];
  /** Something to copy, such as security rules. */
  snippet?: { title: string; code: string };
}

export interface Backend {
  id: string;
  name: string;
  icon: string;
  summary: string;
  setup?: Setup;
  identity: { label: string; type: "text" | "email" };
  /** The account this device remembers, if any. */
  account(): Account | null;
  /** A recovery code, if returned, is shown once. */
  register(identity: string, password: string): Promise<{ recoveryCode?: string }>;
  /** Absent when an account is only ever created on this device. */
  signIn?(identity: string, password: string): Promise<void>;
  /** Unlocks the teacher view on a device that already has the account. */
  verify(password: string): Promise<boolean>;
  changePassword(current: string, next: string): Promise<void>;
  recover:
    | { kind: "code"; reset(code: string, password: string): Promise<boolean> }
    | { kind: "email"; send(email: string): Promise<void> };
  /** Stop remembering the account on this device. */
  forget?(): void;
  /** Absent means teachers can only share by using one sign-in. */
  sharing?: Sharing;
  /** Absent means other devices sign in with email and password. */
  handoff?: Handoff;
  /** Absent means the data stays on this device. */
  remote?: Remote;
}

export interface BackendContext { storage: StorageLike; fetch: typeof fetch }
