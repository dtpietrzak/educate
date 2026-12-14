// Shared TypeScript domain & provider interfaces for all three data shapes + LLM API.

export type SkillStatusValue = "not_started" | "practicing" | "mastered";
export type ProgressLevel = "behind" | "at-risk" | "on-track" | "ahead" | "unknown";

export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<any>;
}>;

// ---- Shape 1: Curriculum (Lifelong Branching Skill Trees) ----

export interface PublicFloor {
  age: number;
  grade: string;
  standard: string;
}

export interface NodeResource {
  title: string;
  url: string;
}

export interface SkillNode {
  id: string;
  title: string;
  description: string;
  prerequisites: string[];
  branch: string;
  publicFloor: PublicFloor | null;
  resources?: NodeResource[];
  custom?: boolean;
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  description: string;
  nodes: SkillNode[];
}

export interface ActivityTemplate {
  id: string;
  title: string;
  subject: string;
  minutes: number;
  days: number[];
}

export interface Curriculum {
  format: "educate-curriculum";
  version: 3;
  id: string;
  name: string;
  description: string;
  subjects: Subject[];
  templates: ActivityTemplate[];
  updatedAt: string;
}

export interface SubjectTree {
  nodeMap: Map<string, SkillNode>;
  childrenMap: Map<string, SkillNode[]>;
  roots: SkillNode[];
  depthMap: Map<string, number>;
  topologicalOrder: SkillNode[];
  branches: string[];
}

export interface BranchSummary {
  name: string;
  total: number;
  mastered: number;
  practicing: number;
}

export interface SubjectTreeStatus {
  subject: Subject;
  tree: SubjectTree;
  nodes: SkillNode[];
  age: number | null;
  total: number;
  mastered: number;
  practicing: number;
  unlocked: SkillNode[];
  overdue: SkillNode[];
  upcoming: SkillNode[];
  level: ProgressLevel;
  branchSummary: BranchSummary[];
}

// ---- Shape 2: Person (Mutable Per-Person Working State) ----

export interface PersonProfile {
  id: string;
  name: string;
  birthdate: string;
  ageYears: number | null;
  color: string;
  avatar: string;
  createdAt: string;
}

export interface Activity {
  id: string;
  title: string;
  subject: string;
  minutes: number;
  days: number[];
  date: string | null;
  order: number;
  notes: string;
}

export interface SkillProgressEntry {
  status: Exclude<SkillStatusValue, "not_started">;
  date: string;
}

export interface SkillStatusResult {
  status: SkillStatusValue;
  date: string | null;
}

export interface PersonalizationDraft {
  title: string;
  objectives: string[];
  activities: string[];
  materials: string[];
  assessment: string;
  notes: string;
  prompt: string;
  providerId: string;
  model: string;
  generatedAt: string;
}

export interface JournalNote {
  id: string;
  date: string;
  subject: string;
  text: string;
  createdAt: string;
}

export interface PersonSettings {
  riskWindowYears: number;
}

export interface CurriculumRef {
  id: string | null;
  providerId: string | null;
  name: string;
}

export interface PersonRecord {
  format: "educate-person";
  schemaVersion: 2;
  profile: PersonProfile;
  activities: Activity[];
  completions: Record<string, string[]>;
  skillProgress: Record<string, SkillProgressEntry>;
  personalizations: Record<string, PersonalizationDraft>;
  notes: JournalNote[];
  settings: PersonSettings;
  curriculumRef: CurriculumRef;
  updatedAt: string;
}

export interface PersonSummary {
  id: string;
  name: string;
  avatar?: string;
  color?: string;
  birthdate?: string;
  ageYears?: number | null;
  curriculumName?: string;
  updatedAt?: string;
  exportedAt?: string | null;
  dirty?: boolean;
}

// ---- Shape 3: Accomplishment Record (Immutable Append-Only Proof Ledger) ----

export interface RecordEntry {
  id: string;
  seq: number;
  kind: string;
  completedAt: string;
  date: string;
  curriculum: { id: string; name: string };
  subject: { id: string; name: string; color: string };
  nodeSnapshot: {
    id: string;
    title: string;
    description: string;
    branch: string;
    prerequisites: string[];
    publicFloor: PublicFloor | null;
  };
  personalizationSnapshot: PersonalizationDraft | null;
  evidence: string;
  prevHash: string;
  hash: string;
}

export interface AccomplishmentRecord {
  format: "educate-record";
  version: 1;
  personId: string;
  personName: string;
  createdAt: string;
  updatedAt: string;
  entries: RecordEntry[];
}

export interface RecordEntryInput {
  kind?: string;
  date?: string;
  curriculum?: { id: string; name: string } | null;
  subject?: { id: string; name: string; color?: string } | null;
  node?: Partial<SkillNode> | null;
  personalization?: Partial<PersonalizationDraft> | null;
  evidence?: string;
  completedAt?: string;
  id?: string;
}

export interface RecordVerification {
  valid: boolean;
  checked: number;
  errors: string[];
}

// ---- Provider Contracts ----

export interface ExportResult<T> {
  filename: string;
  data: T;
}

export interface PersonStorageProvider {
  id: string;
  name: string;
  description: string;
  capabilities?: {
    requiresAuth?: boolean;
    supportsSync?: boolean;
    supportsFileExport?: boolean;
    supportsMultipleAccounts?: boolean;
  };
  isConfigured?(): boolean;
  getSession?(): { signedIn: boolean; email?: string | null; uid?: string | null; mode?: string };
  isDirty?(personId: string, updatedAt?: string): boolean;
  listPeople(): Promise<PersonSummary[]>;
  loadPerson(personId: string): Promise<PersonRecord | null>;
  savePerson(personRecord: PersonRecord): Promise<PersonRecord>;
  deletePerson(personId: string): Promise<void>;
  exportPerson(personId: string): Promise<ExportResult<PersonRecord>>;
  importPerson(raw: unknown): Promise<PersonRecord>;
}

export interface CurriculumSummary {
  id: string;
  name: string;
  description: string;
  subjectCount: number;
  nodeCount: number;
  templateCount: number;
  updatedAt: string;
  url?: string;
  providerId: string;
  providerName?: string;
}

export interface CurriculumProvider {
  id: string;
  name: string;
  description: string;
  capabilities?: {
    readOnly?: boolean;
    supportsImport?: boolean;
    supportsExport?: boolean;
    supportsRemoteUrl?: boolean;
  };
  isConfigured?(): boolean;
  listCurriculums(): Promise<CurriculumSummary[]>;
  loadCurriculum(curriculumId: string): Promise<Curriculum | null>;
  saveCurriculum(curriculum: Curriculum): Promise<Curriculum>;
  deleteCurriculum(curriculumId: string): Promise<void>;
  importCurriculum(raw: unknown): Promise<Curriculum>;
  exportCurriculum(curriculumId: string): Promise<ExportResult<Record<string, unknown>>>;
}

export interface RecordProvider {
  id: string;
  name: string;
  description: string;
  capabilities?: {
    appendOnly?: boolean;
    supportsFileExport?: boolean;
    supportsSync?: boolean;
  };
  isConfigured?(): boolean;
  loadRecord(personId: string, personName?: string): Promise<AccomplishmentRecord>;
  appendEntry(personId: string, personName: string, entryInput: RecordEntryInput): Promise<AccomplishmentRecord>;
  importRecord(raw: unknown): Promise<AccomplishmentRecord>;
  exportRecord(personId: string, personName?: string): Promise<ExportResult<AccomplishmentRecord>>;
  deleteRecord(personId: string): Promise<void>;
}

export interface LlmProviderConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export interface LlmStoredConfig {
  providerId: string;
  defaultContext: string;
  providers: Record<string, LlmProviderConfig>;
}

export interface LlmPersonalizeRequest {
  person: PersonRecord;
  subject: Subject;
  node: SkillNode;
  prompt: string;
  defaultContext: string;
  config: LlmProviderConfig;
}

export interface LlmProvider {
  id: string;
  name: string;
  description: string;
  defaultConfig?: LlmProviderConfig;
  personalizeNode(req: LlmPersonalizeRequest): Promise<PersonalizationDraft | null>;
}
