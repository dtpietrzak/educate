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
  /** Absent means the data stays on this device. */
  remote?: Remote;
}

export interface BackendContext { storage: StorageLike; fetch: typeof fetch }
