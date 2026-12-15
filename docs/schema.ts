// Proposed data model, spec version 1. A design reference: nothing imports it yet.
// Rules behind these shapes: README.md and the numbered notes beside this file.
// Checked by `npm run typecheck`.

// ---- Primitives ----

/** Random UUID. Never derived from a title, so it is unique without a central registry. */
export type Id = string;
/** SHA-256 of the RFC 8785 (JCS) canonical JSON of a document, or of a file's bytes. */
export type Hash = `sha256:${string}`;
/** ISO 8601 UTC. A claim by whoever wrote it, not proof of when something happened. */
export type Timestamp = string;

/** An exact, immutable version of a published document. */
export interface Ref {
  id: Id;
  hash: Hash;
}

// ---- Definitions (immutable once published, safe to share) ----

export interface DocHeader<F extends string> {
  format: `educate/${F}`;
  specVersion: 1;
  /** Stable across versions. The hash identifies the version. */
  id: Id;
}

export interface Published<F extends string> extends DocHeader<F> {
  title: string;
  summary?: string;
  /** Human label only, e.g. "2nd edition". */
  revision?: string;
  license: string; // SPDX identifier
  authors: { name: string; keyId?: string }[];
  derivedFrom?: Ref;
  generated?: { model: string; reviewedByHuman: boolean };
}

export interface Skill extends Published<"skill"> {
  /** By id, not hash: the skill graph is allowed to evolve. */
  requires: Id[];
  /**
   * Optional: the public standards the skill comes from, prefixed by state, such as "IN 3.NS.1"
   * (Indiana) or "TN 3.NBT.A.1" (Tennessee). A code may name a whole cluster ("TN 1.OA.C").
   */
  standards?: string[];
}

export interface Course extends Published<"course"> {
  subject: string;
  /**
   * Optional: when a subject offers several curricula (such as Math (traditional) and Math
   * (integrated)), the ones this course belongs to. Without it, the course is in all of them.
   * Each student follows one curriculum per subject.
   */
  curricula?: Id[];
  /** Optional: courses with the same group are alternatives, such as the 4th-year math courses; a student takes one. */
  choice?: { group: string; title: string };
  chapters: Ref[];
  /** Weekdays it has a lesson, Sunday is 0. Without any, it takes turns with the other courses. */
  days?: number[];
  /** Nothing to finish, such as keeping active: no forecast, and its skills come round again. */
  ongoing?: boolean;
  completion: CompletionRule;
}

/**
 * Where a chapter sits on the ladder, from before school to a doctorate. Levels only put a path in
 * order. They never lock a skill: a student can work at any level once its prerequisites are met.
 */
export type Level =
  | "age3" | "age4" | "age5" // before school, named by age: Up to 3, Around 4, Around 5
  | "k"
  | "g1" | "g2" | "g3" | "g4" | "g5" | "g6" | "g7" | "g8" | "g9" | "g10" | "g11" | "g12"
  | "undergrad" | "grad" | "phd";

export interface Chapter extends Published<"chapter"> {
  level: Level;
  /** Optionally orders chapters inside one level. */
  step?: number;
  lessons: Ref[];
  completion: CompletionRule;
}

export interface Lesson extends Published<"lesson"> {
  blocks: AnyBlock[];
  teaches: Id[]; // skill ids
  assesses: Id[]; // skill ids
  completion: CompletionRule;
  /** Commits to an AnswerKey without containing it, so a server can keep the key private. */
  answerKeyHash?: Hash;
}

/** Closed set of declarative rules. No expressions, no scripts. */
export type CompletionRule =
  | { type: "allRequired" }
  | { type: "minScore"; percent: number }
  | { type: "minCount"; count: number }
  | { type: "attested" } // by a teacher
  | { type: "allOf"; rules: CompletionRule[] }
  | { type: "anyOf"; rules: CompletionRule[] };

// ---- Blocks (the one extension point) ----

/** An internal file, addressed by content. */
export interface Asset {
  hash: Hash;
  mime: string;
  bytes: number;
}

/** Set per question. Absent means only a person grades it. */
export interface AgentGradable {
  agentGrading?: {
    /** true: the agent's grade is a suggestion until a person approves it. */
    needsHumanApproval: boolean;
  };
}

/** Adding a block type means adding an entry here and registering it in the app. */
export interface BlockTypes {
  text: { markdown: string }; // no raw HTML
  image: { asset: Asset; alt: string };
  video: { provider: "youtube"; videoId: string; start?: number; end?: number };
  link: { url: `https://${string}`; label: string };
  choice: { prompt: string; options: { id: Id; text: string }[]; multiple: boolean };
  shortAnswer: { prompt: string };
  openResponse: { prompt: string; rubric: string } & AgentGradable;
  offlineTask: { instructions: string; checklist: string[] };
  upload: { prompt: string; accept: string[] };
}

export type BlockType = keyof BlockTypes;

export interface BlockBase {
  id: Id;
  typeVersion: number;
  /** An unsupported required block makes the lesson impossible to complete. */
  required: boolean;
  /** Whole numbers only. 0 means ungraded. */
  points: number;
}

export type Block = { [T in BlockType]: BlockBase & { type: T; data: BlockTypes[T] } }[BlockType];

/** A block from a newer app. Kept byte for byte, shown as unsupported, never dropped. */
export interface UnknownBlock extends BlockBase {
  type: string;
  data: unknown;
}

export type AnyBlock = Block | UnknownBlock;

export interface AnswerKey extends DocHeader<"answer-key"> {
  lessonId: Id;
  /** Random, so the key cannot be guessed by hashing likely answers. */
  salt: string;
  answers: Record<Id, { type: "choice"; correct: Id[] } | { type: "shortAnswer"; accept: string[] }>;
}

/** The unit of sharing: a list of documents and files, each checked against its hash. */
export interface PackageManifest extends DocHeader<"package"> {
  entry: Ref[];
  documents: Ref[];
  assets: Asset[];
}

// ---- Drafts (mutable, never referenced by student records) ----

type Unpinned<T> = { [K in keyof T]: T[K] extends Ref[] ? Id[] : T[K] };

/** Publishing replaces child ids with refs, computes the hash and freezes the result. */
export interface Draft<T extends Published<string>> {
  basedOn?: Ref;
  updatedAt: Timestamp;
  body: Unpinned<T>;
}

// ---- Student state (mutable, private, never proof) ----

export interface Enrollment {
  studentId: Id;
  /** The version this student is on now, often their teacher's own edit. Can change at any time. */
  course: Ref;
}

/** Uses of the assistant by a student. A use the app doesn't know is blocked. */
export type AiUse = "ask" | "explain" | "hint" | "review" | "create";

/** A teacher's setting, not curriculum. The most specific matching rule wins. */
export interface AiRule {
  /** Absent: all of this teacher's students. */
  studentId?: Id;
  /** Absent: everywhere. */
  scope?: { level: "course" | "chapter" | "lesson" | "block"; id: Id };
  use: AiUse | "all";
  allowed: boolean;
}

// ---- Records (append only, signed) ----

export interface RecordHeader<F extends string> extends DocHeader<F> {
  studentId: Id; // opaque: no names or birthdates in records
  /** Each device keeps its own chain, so two offline devices never conflict. */
  deviceId: Id;
  seq: number;
  prev: Hash | null;
  claimedAt: Timestamp;
}

/** The raw answer, stored apart from the record so it can be erased later. */
export interface ResponseBody {
  salt: string;
  value: unknown;
}

export interface Attempt extends RecordHeader<"attempt"> {
  lesson: Ref;
  responses: { blockId: Id; responseHash: Hash }[];
  /** Help from the built-in assistant. Transcripts are stored like answers, so erasable. */
  assistance?: { use: AiUse; transcriptHash: Hash }[];
  /** Reserved: a server-issued challenge for supervised or verified attempts. */
  session?: { issuer: string; nonce: string };
}

export type Grader =
  | { kind: "key"; keyHash: Hash }
  | { kind: "agent"; model: string; promptVersion: number }
  | { kind: "person"; role: "teacher" | "student" };

/** Separate from the attempt, so work can be regraded without rewriting history. */
export interface Grade extends RecordHeader<"grade"> {
  attempt: Ref;
  blockId: Id;
  points: number;
  grader: Grader;
  feedback?: string;
  supersedes?: Ref;
}

export interface Attestation extends RecordHeader<"attestation"> {
  target: Ref;
  statement: "witnessed" | "approved" | "rejected";
}

export interface Credential extends RecordHeader<"credential"> {
  claim: { type: "skill" | "lesson" | "chapter" | "course"; ref: Ref };
  evidence: Ref[];
  basis:
    /** The course version supplies the rules that were applied. */
    | { type: "rules"; rulesVersion: number; course: Ref }
    /** A teacher says so. Needs no evidence. */
    | { type: "declared"; note?: string };
}

export interface Proof {
  alg: "Ed25519";
  keyId: string;
  role: "device" | "teacher" | "server";
  signedAt: Timestamp;
  /** Over the canonical JSON of { payloadHash, keyId, role, signedAt }. */
  signature: string;
}

/** Proofs sit outside the payload, so a server can countersign without changing its hash. */
export interface Signed<T> {
  payload: T;
  proofs: Proof[];
}

/** Computed by whoever is checking, from the keys they trust. Never stored in a record. */
export type TrustLevel = "unsigned" | "student" | "teacher" | "server";
