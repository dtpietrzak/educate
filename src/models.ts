// Pure domain models & tree/DAG curriculum + immutable SHA-256 record algorithms (no DOM, no storage I/O).
import type {
  AccomplishmentRecord,
  Activity,
  ActivityTemplate,
  Curriculum,
  CurriculumRef,
  JournalNote,
  NodeResource,
  PersonalizationDraft,
  PersonProfile,
  PersonRecord,
  PersonSettings,
  ProgressLevel,
  PublicFloor,
  RecordEntry,
  RecordEntryInput,
  RecordVerification,
  SkillNode,
  SkillProgressEntry,
  SkillStatusResult,
  SkillStatusValue,
  Subject,
  SubjectTree,
  SubjectTreeStatus,
} from "./types.ts";

export const PERSON_SCHEMA = 2 as const;
export const CURRICULUM_VERSION = 3 as const;
export const RECORD_VERSION = 1 as const;
export const STATUSES: readonly SkillStatusValue[] = ["not_started", "practicing", "mastered"];
export const STATUS_LABEL: Record<SkillStatusValue, string> = {
  not_started: "Not started",
  practicing: "Practicing",
  mastered: "Mastered",
};
export const LEVEL_LABEL: Record<ProgressLevel, string> = {
  behind: "Behind",
  "at-risk": "At risk",
  "on-track": "On track",
  ahead: "Ahead",
  unknown: "Self-paced",
};
export const COLORS = ["#e4572e", "#f2a33a", "#e8c547", "#5fad56", "#2f9e8f", "#3a86c8", "#7b6cd9", "#c75fa3", "#8a6d5a", "#5c6b73"] as const;
export const AVATARS = ["", "🦊", "🐻", "🐼", "🦁", "🐯", "🐸", "🐙", "🦄", "🐢", "🚀", "⚽", "🌱", "🌈", "🦋", "🧭", "📚"] as const;
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const DEFAULT_SETTINGS: PersonSettings = { riskWindowYears: 0.5 };

export function uid(): string {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

export function slugify(s: unknown): string {
  return String(s || "item").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "item";
}

const pad = (n: number): string => String(n).padStart(2, "0");
export function dateStr(d = new Date()): string {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}
export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function isDateStr(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseDate(s).getTime());
}
export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}
export function dow(s: string): number {
  return parseDate(s).getDay();
}

const arr = (x: unknown): any[] => (Array.isArray(x) ? x : []);
const obj = (x: unknown): Record<string, any> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, any>) : {});
const str = (x: unknown, d = ""): string => (typeof x === "string" ? x : d);

// ---- Age helpers ----
export function ageDecimal(profile: Partial<PersonProfile> | null | undefined, today = dateStr()): number | null {
  if (!profile) return null;
  if (isDateStr(profile.birthdate)) {
    return (parseDate(today).getTime() - parseDate(profile.birthdate).getTime()) / (365.2425 * 86400000);
  }
  return typeof profile.ageYears === "number" && isFinite(profile.ageYears) ? profile.ageYears : null;
}

export function ageOf(profile: Partial<PersonProfile> | null | undefined, today = dateStr()): number | null {
  if (!profile) return null;
  if (isDateStr(profile.birthdate)) {
    const b = parseDate(profile.birthdate), t = parseDate(today);
    let a = t.getFullYear() - b.getFullYear();
    if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) a--;
    return Math.max(0, a);
  }
  return typeof profile.ageYears === "number" && isFinite(profile.ageYears) ? profile.ageYears : null;
}

// ============================================================================
// CURRICULUM MODEL (Lifelong branching skill trees per subject)
// ============================================================================

function normFloor(f: unknown): PublicFloor | null {
  const o = obj(f);
  if (typeof o.age !== "number" || !isFinite(o.age)) return null;
  return { age: o.age, grade: str(o.grade), standard: str(o.standard) };
}

function normResources(list: unknown): NodeResource[] {
  return arr(list)
    .filter((r) => r && typeof r.title === "string" && typeof r.url === "string")
    .map((r) => ({ title: r.title.trim(), url: r.url.trim() }));
}

function normNode(n: Record<string, any>): SkillNode {
  const out: SkillNode = {
    id: n.id,
    title: n.title,
    description: str(n.description),
    prerequisites: [...new Set(arr(n.prerequisites).filter((p): p is string => typeof p === "string" && p !== n.id))],
    branch: str(n.branch),
    publicFloor: normFloor(n.publicFloor),
  };
  const res = normResources(n.resources);
  if (res.length) out.resources = res;
  if (n.custom) out.custom = true;
  return out;
}

function normTemplates(list: unknown): ActivityTemplate[] {
  return arr(list)
    .filter((t) => t && typeof t.title === "string")
    .map((t) => ({
      id: str(t.id) || uid(),
      title: t.title,
      subject: str(t.subject),
      minutes: Number(t.minutes) > 0 ? Math.round(Number(t.minutes)) : 15,
      days: [...new Set(arr(t.days).filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort(),
    }));
}

export function createEmptyCurriculum({ id, name = "My Curriculum", description = "" }: { id?: string; name?: string; description?: string } = {}): Curriculum {
  const now = new Date().toISOString();
  return {
    format: "educate-curriculum",
    version: CURRICULUM_VERSION,
    id: id || "cur-" + uid(),
    name,
    description,
    subjects: [],
    templates: [],
    updatedAt: now,
  };
}

export function validateCurriculum(raw: unknown): true {
  const p = obj(raw);
  if (p.format !== "educate-curriculum") {
    throw new Error('Not a curriculum file (expected "format": "educate-curriculum").');
  }
  if (p.version !== 2 && p.version !== 3) {
    throw new Error("Unsupported curriculum version (expected 2 or 3).");
  }
  if (!Array.isArray(p.subjects)) {
    throw new Error('Curriculum needs a "subjects" array.');
  }

  const subjectIds = new Set<string>();
  const nodeIds = new Set<string>();
  const allNodes: Record<string, any>[] = [];

  for (const sub of p.subjects) {
    if (!sub || typeof sub.id !== "string" || !sub.id.trim()) {
      throw new Error("Every subject needs a non-empty string id.");
    }
    if (subjectIds.has(sub.id)) throw new Error("Duplicate subject id: " + sub.id);
    subjectIds.add(sub.id);

    const list = p.version === 2 ? sub.skills : (Array.isArray(sub.nodes) ? sub.nodes : sub.skills);
    if (!Array.isArray(list)) {
      throw new Error('Subject "' + sub.id + '" needs a "' + (p.version === 2 ? "skills" : "nodes") + '" array.');
    }
    for (const n of list) {
      if (!n || typeof n.id !== "string" || !n.id.trim() || typeof n.title !== "string" || !n.title.trim()) {
        throw new Error("Every skill node needs a string id and title.");
      }
      if (nodeIds.has(n.id)) throw new Error("Duplicate skill node id: " + n.id);
      nodeIds.add(n.id);
      if (n.publicFloor != null && !normFloor(n.publicFloor)) {
        throw new Error('Skill "' + n.id + '": publicFloor needs a numeric "age".');
      }
      if (p.version === 3 && n.prerequisites != null && !Array.isArray(n.prerequisites)) {
        throw new Error('Skill "' + n.id + '": prerequisites must be an array of skill ids.');
      }
      allNodes.push(n);
    }
  }

  if (p.version === 3) {
    const adj = new Map<string, string[]>();
    for (const n of allNodes) {
      const prereqs: string[] = arr(n.prerequisites);
      for (const pr of prereqs) {
        if (!nodeIds.has(pr)) {
          throw new Error('Skill "' + n.id + '" references unknown prerequisite "' + pr + '".');
        }
        if (pr === n.id) {
          throw new Error('Skill "' + n.id + '" cannot list itself as a prerequisite.');
        }
      }
      adj.set(n.id, prereqs);
    }
    const state = new Map<string, number>();
    const visit = (id: string) => {
      const st = state.get(id);
      if (st === 1) throw new Error('Cycle detected in curriculum prerequisites involving "' + id + '".');
      if (st === 2) return;
      state.set(id, 1);
      for (const pr of adj.get(id) || []) visit(pr);
      state.set(id, 2);
    };
    for (const id of nodeIds) visit(id);
  }

  return true;
}

export function normalizeCurriculum(raw: unknown): Curriculum {
  validateCurriculum(raw);
  const p = raw as Record<string, any>;
  const subjects: Subject[] = p.subjects.map((sub: any) => {
    const rawList: any[] = p.version === 2 ? sub.skills : (Array.isArray(sub.nodes) ? sub.nodes : sub.skills);
    const nodes: SkillNode[] = rawList.map((n, idx) => {
      if (p.version === 2) {
        const prerequisites = idx > 0 ? [rawList[idx - 1].id] : [];
        return normNode({ ...n, prerequisites });
      }
      return normNode(n);
    });
    return {
      id: sub.id,
      name: str(sub.name, sub.id),
      color: str(sub.color, "#5c6b73"),
      description: str(sub.description),
      nodes,
    };
  });

  return {
    format: "educate-curriculum",
    version: CURRICULUM_VERSION,
    id: str(p.id) || "cur-" + slugify(p.name || "curriculum"),
    name: str(p.name, "Curriculum"),
    description: str(p.description),
    subjects,
    templates: normTemplates(p.templates),
    updatedAt: str(p.updatedAt, new Date().toISOString()),
  };
}

export function exportCurriculumFile(curriculum: Curriculum): Record<string, unknown> {
  const c = normalizeCurriculum(curriculum);
  return {
    format: "educate-curriculum",
    version: CURRICULUM_VERSION,
    id: c.id,
    name: c.name,
    description: c.description,
    subjects: c.subjects.map((sub) => ({
      id: sub.id,
      name: sub.name,
      color: sub.color,
      ...(sub.description ? { description: sub.description } : {}),
      nodes: sub.nodes.map((n) => {
        const out: Record<string, unknown> = { id: n.id, title: n.title };
        if (n.description) out.description = n.description;
        out.prerequisites = [...n.prerequisites];
        if (n.branch) out.branch = n.branch;
        if (n.publicFloor) out.publicFloor = { ...n.publicFloor };
        if (n.resources && n.resources.length) out.resources = n.resources.map((r) => ({ ...r }));
        return out;
      }),
    })),
    templates: c.templates.map((t) => ({ ...t, days: [...t.days] })),
  };
}

export function allCurriculumNodes(curriculum: Curriculum | null | undefined): Array<SkillNode & { subjectId: string }> {
  if (!curriculum || !Array.isArray(curriculum.subjects)) return [];
  const out: Array<SkillNode & { subjectId: string }> = [];
  for (const sub of curriculum.subjects) {
    for (const n of sub.nodes || []) out.push({ ...n, subjectId: sub.id });
  }
  return out;
}

export function findNode(curriculum: Curriculum | null | undefined, nodeId: string): { subject: Subject; node: SkillNode } | null {
  if (!curriculum) return null;
  for (const sub of curriculum.subjects || []) {
    const n = (sub.nodes || []).find((x) => x.id === nodeId);
    if (n) return { subject: sub, node: n };
  }
  return null;
}

export function buildSubjectTree(subject: Subject | null | undefined): SubjectTree {
  const nodes = (subject && Array.isArray(subject.nodes)) ? subject.nodes : [];
  const nodeMap = new Map<string, SkillNode>(nodes.map((n) => [n.id, n]));
  const childrenMap = new Map<string, SkillNode[]>(nodes.map((n) => [n.id, []]));
  const roots: SkillNode[] = [];

  for (const n of nodes) {
    const inSubjectPrereqs = n.prerequisites.filter((p) => nodeMap.has(p));
    if (!inSubjectPrereqs.length) {
      roots.push(n);
    } else {
      for (const p of inSubjectPrereqs) {
        childrenMap.get(p)!.push(n);
      }
    }
  }

  const depthMap = new Map<string, number>();
  const computeDepth = (id: string, stack = new Set<string>()): number => {
    if (depthMap.has(id)) return depthMap.get(id)!;
    if (stack.has(id)) return 0;
    stack.add(id);
    const n = nodeMap.get(id);
    const inPrereqs = n ? n.prerequisites.filter((p) => nodeMap.has(p)) : [];
    const d = inPrereqs.length ? Math.max(...inPrereqs.map((p) => computeDepth(p, stack))) + 1 : 0;
    stack.delete(id);
    depthMap.set(id, d);
    return d;
  };
  for (const n of nodes) computeDepth(n.id);

  const topologicalOrder = [...nodes].sort((a, b) => (depthMap.get(a.id)! - depthMap.get(b.id)!));

  const branches: string[] = [];
  const seenBranch = new Set<string>();
  for (const n of nodes) {
    if (n.branch && !seenBranch.has(n.branch)) {
      seenBranch.add(n.branch);
      branches.push(n.branch);
    }
  }

  return { nodeMap, childrenMap, roots, depthMap, topologicalOrder, branches };
}

export function addSubject(curriculum: Curriculum, { id, name, color = COLORS[5], description = "" }: { id?: string; name: string; color?: string; description?: string }): Subject {
  const sid = id || slugify(name);
  if (curriculum.subjects.some((s) => s.id === sid)) {
    throw new Error('Subject "' + sid + '" already exists.');
  }
  const sub: Subject = { id: sid, name: name.trim(), color, description: description.trim(), nodes: [] };
  curriculum.subjects.push(sub);
  curriculum.updatedAt = new Date().toISOString();
  return sub;
}

export function addNodeToSubject(curriculum: Curriculum, subjectId: string, nodeData: Partial<SkillNode> & { title: string }): SkillNode {
  const sub = curriculum.subjects.find((s) => s.id === subjectId);
  if (!sub) throw new Error('Subject "' + subjectId + '" not found.');
  const node = normNode({
    id: nodeData.id || slugify(subjectId + "-" + nodeData.title) + "-" + uid().slice(0, 6),
    title: nodeData.title.trim(),
    description: str(nodeData.description).trim(),
    prerequisites: arr(nodeData.prerequisites),
    branch: str(nodeData.branch).trim(),
    publicFloor: nodeData.publicFloor || null,
    resources: nodeData.resources,
    custom: nodeData.custom ?? true,
  });
  sub.nodes.push(node);
  try {
    validateCurriculum(curriculum);
  } catch (err) {
    sub.nodes.pop();
    throw err;
  }
  curriculum.updatedAt = new Date().toISOString();
  return node;
}

export function updateNodeInCurriculum(curriculum: Curriculum, nodeId: string, patch: Partial<SkillNode>): SkillNode {
  const hit = findNode(curriculum, nodeId);
  if (!hit) throw new Error('Skill node "' + nodeId + '" not found.');
  const prev = { ...hit.node, prerequisites: [...hit.node.prerequisites] };
  Object.assign(hit.node, normNode({ ...hit.node, ...patch, id: hit.node.id }));
  try {
    validateCurriculum(curriculum);
  } catch (err) {
    Object.assign(hit.node, prev);
    throw err;
  }
  curriculum.updatedAt = new Date().toISOString();
  return hit.node;
}

export function removeNodeFromCurriculum(curriculum: Curriculum, nodeId: string): boolean {
  let removed = false;
  for (const sub of curriculum.subjects) {
    const before = sub.nodes.length;
    sub.nodes = sub.nodes.filter((n) => n.id !== nodeId);
    if (sub.nodes.length !== before) removed = true;
    for (const n of sub.nodes) {
      n.prerequisites = n.prerequisites.filter((p) => p !== nodeId);
    }
  }
  if (removed) curriculum.updatedAt = new Date().toISOString();
  return removed;
}

// ============================================================================
// PERSON MODEL (Per-person isolated progress, schedule, drafts, notes & settings)
// ============================================================================

export function createPerson({
  id,
  name,
  birthdate = "",
  ageYears = null,
  color = COLORS[4],
  avatar = "",
  curriculumRef = null,
}: {
  id?: string;
  name?: string;
  birthdate?: string;
  ageYears?: number | null;
  color?: string;
  avatar?: string;
  curriculumRef?: CurriculumRef | null;
} = {}): PersonRecord {
  const now = new Date().toISOString();
  return {
    format: "educate-person",
    schemaVersion: PERSON_SCHEMA,
    profile: {
      id: id || "person-" + uid(),
      name: str(name, "Learner").trim() || "Learner",
      birthdate: isDateStr(birthdate) ? birthdate : "",
      ageYears: typeof ageYears === "number" && isFinite(ageYears) ? ageYears : null,
      color: str(color, COLORS[4]),
      avatar: str(avatar),
      createdAt: now,
    },
    activities: [],
    completions: {},
    skillProgress: {},
    personalizations: {},
    notes: [],
    settings: { ...DEFAULT_SETTINGS },
    curriculumRef: curriculumRef
      ? { id: str(curriculumRef.id) || null, providerId: str(curriculumRef.providerId) || null, name: str(curriculumRef.name) }
      : { id: null, providerId: null, name: "" },
    updatedAt: now,
  };
}

function normSettings(s: unknown): PersonSettings {
  const o = obj(s);
  return {
    riskWindowYears: typeof o.riskWindowYears === "number" && o.riskWindowYears >= 0 && o.riskWindowYears <= 3
      ? o.riskWindowYears
      : DEFAULT_SETTINGS.riskWindowYears,
  };
}

export function normalizePersonalization(raw: unknown): PersonalizationDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = str(r.title).trim();
  const objectives = arr(r.objectives).map((x) => str(x).trim()).filter(Boolean);
  const activities = arr(r.activities).map((x) => str(x).trim()).filter(Boolean);
  const materials = arr(r.materials).map((x) => str(x).trim()).filter(Boolean);
  const assessment = str(r.assessment).trim();
  const notes = str(r.notes).trim();
  if (!title && !objectives.length && !activities.length && !assessment && !notes) return null;
  return {
    title,
    objectives,
    activities,
    materials,
    assessment,
    notes,
    prompt: str(r.prompt).trim(),
    providerId: str(r.providerId),
    model: str(r.model),
    generatedAt: str(r.generatedAt, new Date().toISOString()),
  };
}

export function normalizePerson(raw: unknown): PersonRecord {
  const r = obj(raw);
  if (r.format !== "educate-person" || !r.profile || typeof r.profile !== "object") {
    throw new Error('This file is not an Educate person profile (expected "format": "educate-person").');
  }
  if (typeof r.schemaVersion === "number" && r.schemaVersion > PERSON_SCHEMA) {
    throw new Error("This person file is from a newer version of the app.");
  }

  const p = obj(r.profile);
  const profile: PersonProfile = {
    id: str(p.id) || "person-" + uid(),
    name: str(p.name, "Learner").trim() || "Learner",
    birthdate: isDateStr(p.birthdate) ? p.birthdate : "",
    ageYears: typeof p.ageYears === "number" && isFinite(p.ageYears) ? p.ageYears : null,
    color: str(p.color, COLORS[4]),
    avatar: str(p.avatar),
    createdAt: str(p.createdAt, new Date().toISOString()),
  };

  const activities: Activity[] = arr(r.activities)
    .filter((a) => a && typeof a.id === "string")
    .map((a, i) => ({
      id: a.id,
      title: str(a.title, "Activity"),
      subject: str(a.subject),
      minutes: Number(a.minutes) > 0 ? Math.round(Number(a.minutes)) : 15,
      days: [...new Set(arr(a.days).filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort(),
      date: isDateStr(a.date) ? a.date : null,
      order: typeof a.order === "number" ? a.order : i,
      notes: str(a.notes),
    }));

  const actIds = new Set(activities.map((a) => a.id));
  const completions: Record<string, string[]> = {};
  for (const [d, ids] of Object.entries(obj(r.completions))) {
    if (!isDateStr(d)) continue;
    const keep = arr(ids).filter((id): id is string => typeof id === "string" && actIds.has(id));
    if (keep.length) completions[d] = [...new Set(keep)];
  }

  const skillProgress: Record<string, SkillProgressEntry> = {};
  for (const [nodeId, v] of Object.entries(obj(r.skillProgress))) {
    if (v && (v.status === "practicing" || v.status === "mastered")) {
      skillProgress[nodeId] = { status: v.status, date: isDateStr(v.date) ? v.date : dateStr() };
    }
  }

  const personalizations: Record<string, PersonalizationDraft> = {};
  for (const [nodeId, v] of Object.entries(obj(r.personalizations))) {
    const norm = normalizePersonalization(v);
    if (norm) personalizations[nodeId] = norm;
  }

  const notes: JournalNote[] = arr(r.notes)
    .filter((n) => n && typeof n.id === "string" && isDateStr(n.date))
    .map((n) => ({
      id: n.id,
      date: n.date,
      subject: str(n.subject),
      text: str(n.text),
      createdAt: str(n.createdAt),
    }));

  const cr = obj(r.curriculumRef);
  return {
    format: "educate-person",
    schemaVersion: PERSON_SCHEMA,
    profile,
    activities,
    completions,
    skillProgress,
    personalizations,
    notes,
    settings: normSettings(r.settings),
    curriculumRef: {
      id: str(cr.id) || null,
      providerId: str(cr.providerId) || null,
      name: str(cr.name),
    },
    updatedAt: str(r.updatedAt, new Date().toISOString()),
  };
}

export function migrateLegacyBackup(raw: unknown): { people: PersonRecord[]; curriculum: Curriculum | null } {
  const r = obj(raw);
  if (r.format !== "educate-backup" || !Array.isArray(r.kids)) {
    throw new Error("Not a legacy educate-backup file.");
  }
  let curriculum: Curriculum | null = null;
  if (r.curriculum && Array.isArray(r.curriculum.subjects)) {
    const skills = arr(r.curriculum.skills);
    const v2Like = {
      format: "educate-curriculum",
      version: 2,
      id: "cur-" + slugify(r.curriculum.name || "imported"),
      name: str(r.curriculum.name, "Imported Curriculum"),
      subjects: r.curriculum.subjects.map((sub: any) => ({
        id: sub.id,
        name: str(sub.name, sub.id),
        color: str(sub.color, "#5c6b73"),
        skills: skills.filter((s) => s.subject === sub.id && !s.placeholder),
      })),
      templates: arr(r.curriculum.templates),
    };
    curriculum = normalizeCurriculum(v2Like);
  }

  const people: PersonRecord[] = r.kids.filter((k: any) => k && typeof k.id === "string").map((k: any) => {
    const acts = arr(r.activities).filter((a) => a && a.kidId === k.id);
    const actIds = new Set(acts.map((a) => a.id));
    const completions: Record<string, string[]> = {};
    for (const [d, ids] of Object.entries(obj(r.completions))) {
      const keep = arr(ids).filter((id): id is string => actIds.has(id));
      if (keep.length) completions[d] = keep;
    }
    const notes = arr(r.notes).filter((n) => n && n.kidId === k.id);
    const skillProgress = obj(obj(r.skillProgress)[k.id]);
    return normalizePerson({
      format: "educate-person",
      schemaVersion: PERSON_SCHEMA,
      profile: {
        id: k.id,
        name: k.name,
        birthdate: k.birthdate,
        ageYears: k.ageYears,
        color: k.color,
        avatar: k.avatar,
      },
      activities: acts,
      completions,
      skillProgress,
      notes,
      settings: r.settings,
      curriculumRef: curriculum ? { id: curriculum.id, providerId: "local-curriculum", name: curriculum.name } : null,
    });
  });

  return { people, curriculum };
}

// ============================================================================
// PER-PERSON ACTIVITIES, SKILLS & PROGRESS COMPUTATION
// ============================================================================

export function activitiesForDay(person: PersonRecord, date: string): Activity[] {
  const d = dow(date);
  return person.activities
    .filter((a) => (a.date ? a.date === date : a.days.includes(d)))
    .sort((a, b) => a.order - b.order);
}

export function isDone(person: PersonRecord, date: string, actId: string): boolean {
  return (person.completions[date] || []).includes(actId);
}

export function toggleDone(person: PersonRecord, date: string, actId: string): void {
  const list = person.completions[date] || (person.completions[date] = []);
  const i = list.indexOf(actId);
  if (i >= 0) list.splice(i, 1); else list.push(actId);
  if (!list.length) delete person.completions[date];
}

export function nextOrder(person: PersonRecord): number {
  return Math.max(0, ...person.activities.map((a) => a.order)) + 1;
}

export function moveActivity(person: PersonRecord, date: string, actId: string, dir: number): boolean {
  const list = activitiesForDay(person, date);
  const i = list.findIndex((a) => a.id === actId), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return false;
  const all = [...person.activities].sort((a, b) => a.order - b.order);
  all.forEach((a, n) => (a.order = n + 1));
  const x = list[i], y = list[j];
  [x.order, y.order] = [y.order, x.order];
  return true;
}

export function deleteActivity(person: PersonRecord, actId: string): void {
  person.activities = person.activities.filter((a) => a.id !== actId);
  for (const d of Object.keys(person.completions)) {
    person.completions[d] = person.completions[d].filter((id) => id !== actId);
    if (!person.completions[d].length) delete person.completions[d];
  }
}

export function skillStatus(person: PersonRecord, nodeId: string): SkillStatusResult {
  return (person.skillProgress && person.skillProgress[nodeId]) || { status: "not_started", date: null };
}

export function setSkillStatus(person: PersonRecord, nodeId: string, status: SkillStatusValue, date = dateStr()): void {
  if (!person.skillProgress) person.skillProgress = {};
  if (status === "not_started") delete person.skillProgress[nodeId];
  else person.skillProgress[nodeId] = { status, date };
}

export function isNodeUnlocked(person: PersonRecord, node: SkillNode): boolean {
  if (!node || !node.prerequisites || !node.prerequisites.length) return true;
  return node.prerequisites.every((pid) => skillStatus(person, pid).status === "mastered");
}

export function subjectTreeStatus(person: PersonRecord, curriculum: Curriculum | null, subjectId: string, today = dateStr()): SubjectTreeStatus | null {
  if (!curriculum) return null;
  const subject = (curriculum.subjects || []).find((s) => s.id === subjectId);
  if (!subject || !subject.nodes.length) return null;

  const tree = buildSubjectTree(subject);
  const nodes = tree.topologicalOrder;
  const age = ageDecimal(person.profile, today);
  const win = (person.settings && person.settings.riskWindowYears) ?? DEFAULT_SETTINGS.riskWindowYears;
  const st = (n: SkillNode) => skillStatus(person, n.id).status;

  const masteredNodes = nodes.filter((n) => st(n) === "mastered");
  const practicingNodes = nodes.filter((n) => st(n) === "practicing");
  const unlocked = nodes.filter((n) => st(n) !== "mastered" && isNodeUnlocked(person, n));

  const fl = (n: SkillNode): number | null => (n.publicFloor ? n.publicFloor.age : null);
  const hasFloors = nodes.some((n) => fl(n) != null);
  const overdue = age == null ? [] : nodes.filter((n) => fl(n) != null && fl(n)! <= age && st(n) !== "mastered");
  const upcoming = age == null ? [] : nodes.filter((n) => fl(n) != null && fl(n)! > age && fl(n)! <= age + win && st(n) === "not_started");

  let level: ProgressLevel = "unknown";
  if (age != null && hasFloors) {
    if (overdue.length) level = "behind";
    else if (upcoming.length) level = "at-risk";
    else {
      const nextFloored = unlocked.filter((n) => fl(n) != null);
      if (!unlocked.length || (nextFloored.length && nextFloored.every((n) => fl(n)! > age + win))) {
        level = "ahead";
      } else if (!nextFloored.length && nodes.filter((n) => fl(n) != null && st(n) !== "mastered").every((n) => fl(n)! > age + win)) {
        level = "ahead";
      } else {
        level = "on-track";
      }
    }
  }

  const branchSummary = tree.branches.map((branchName) => {
    const bNodes = nodes.filter((n) => n.branch === branchName);
    return {
      name: branchName,
      total: bNodes.length,
      mastered: bNodes.filter((n) => st(n) === "mastered").length,
      practicing: bNodes.filter((n) => st(n) === "practicing").length,
    };
  });

  return {
    subject,
    tree,
    nodes,
    age,
    total: nodes.length,
    mastered: masteredNodes.length,
    practicing: practicingNodes.length,
    unlocked,
    overdue,
    upcoming,
    level,
    branchSummary,
  };
}

export function progress(person: PersonRecord, curriculum: Curriculum | null, today = dateStr()): SubjectTreeStatus[] {
  if (!curriculum || !Array.isArray(curriculum.subjects)) return [];
  return curriculum.subjects.map((s) => subjectTreeStatus(person, curriculum, s.id, today)).filter((x): x is SubjectTreeStatus => Boolean(x));
}

export function flagged(person: PersonRecord, curriculum: Curriculum | null, today = dateStr()): SubjectTreeStatus[] {
  return progress(person, curriculum, today).filter((r) => r.level === "behind" || r.level === "at-risk");
}

export function daysLogged(person: PersonRecord): Set<string> {
  const set = new Set<string>();
  for (const [d, ids] of Object.entries(person.completions || {})) {
    if (ids && ids.length) set.add(d);
  }
  for (const n of person.notes || []) set.add(n.date);
  for (const v of Object.values(person.skillProgress || {})) {
    if (v && v.date) set.add(v.date);
  }
  return set;
}

export function streak(person: PersonRecord, today = dateStr()): { current: number; longest: number; total: number } {
  const days = daysLogged(person);
  let d = days.has(today) ? today : addDays(today, -1), current = 0;
  while (days.has(d)) { current++; d = addDays(d, -1); }
  let longest = 0, run = 0, prev: string | null = null;
  for (const x of [...days].sort()) {
    run = prev && addDays(prev, 1) === x ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = x;
  }
  return { current, longest, total: days.size };
}

export function activitiesDoneLast7(person: PersonRecord, today = dateStr()): number {
  let n = 0;
  for (let i = 0; i < 7; i++) n += (person.completions[addDays(today, -i)] || []).length;
  return n;
}

// ============================================================================
// ACCOMPLISHMENT RECORD (3rd data shape: append-only, immutable proof ledger)
// ============================================================================

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).filter((k) => record[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(record[k])).join(",") + "}";
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(String(text));
  const buf = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function entryPayloadForHash(entry: RecordEntry) {
  return {
    id: entry.id,
    seq: entry.seq,
    kind: entry.kind,
    completedAt: entry.completedAt,
    date: entry.date,
    curriculum: entry.curriculum,
    subject: entry.subject,
    nodeSnapshot: entry.nodeSnapshot,
    personalizationSnapshot: entry.personalizationSnapshot,
    evidence: entry.evidence,
    prevHash: entry.prevHash,
  };
}

export function createEmptyRecord({ personId, personName = "Learner" }: { personId: string; personName?: string }): AccomplishmentRecord {
  const now = new Date().toISOString();
  return {
    format: "educate-record",
    version: RECORD_VERSION,
    personId: str(personId),
    personName: str(personName, "Learner"),
    createdAt: now,
    updatedAt: now,
    entries: [],
  };
}

export function normalizeRecord(raw: unknown): AccomplishmentRecord {
  const r = obj(raw);
  if (r.format !== "educate-record") {
    throw new Error('Not an Accomplishment Record file (expected "format": "educate-record").');
  }
  if (typeof r.version === "number" && r.version > RECORD_VERSION) {
    throw new Error("This Accomplishment Record is from a newer version of the app.");
  }
  const entries: RecordEntry[] = arr(r.entries).filter((e) => e && typeof e.id === "string").map((e, i) => ({
    id: e.id,
    seq: typeof e.seq === "number" ? e.seq : i + 1,
    kind: str(e.kind, "skill_completion"),
    completedAt: str(e.completedAt),
    date: isDateStr(e.date) ? e.date : dateStr(),
    curriculum: e.curriculum && typeof e.curriculum === "object"
      ? { id: str(e.curriculum.id), name: str(e.curriculum.name) }
      : { id: "", name: "" },
    subject: e.subject && typeof e.subject === "object"
      ? { id: str(e.subject.id), name: str(e.subject.name), color: str(e.subject.color, "#5c6b73") }
      : { id: "", name: "", color: "#5c6b73" },
    nodeSnapshot: e.nodeSnapshot && typeof e.nodeSnapshot === "object"
      ? {
          id: str(e.nodeSnapshot.id),
          title: str(e.nodeSnapshot.title),
          description: str(e.nodeSnapshot.description),
          branch: str(e.nodeSnapshot.branch),
          prerequisites: arr(e.nodeSnapshot.prerequisites).filter((x): x is string => typeof x === "string"),
          publicFloor: normFloor(e.nodeSnapshot.publicFloor),
        }
      : { id: "", title: "", description: "", branch: "", prerequisites: [], publicFloor: null },
    personalizationSnapshot: e.personalizationSnapshot ? normalizePersonalization(e.personalizationSnapshot) : null,
    evidence: str(e.evidence),
    prevHash: str(e.prevHash, "GENESIS"),
    hash: str(e.hash),
  }));

  return {
    format: "educate-record",
    version: RECORD_VERSION,
    personId: str(r.personId),
    personName: str(r.personName, "Learner"),
    createdAt: str(r.createdAt, new Date().toISOString()),
    updatedAt: str(r.updatedAt, new Date().toISOString()),
    entries,
  };
}

export async function appendRecordEntry(record: AccomplishmentRecord, {
  kind = "skill_completion",
  date = dateStr(),
  curriculum = null,
  subject = null,
  node = null,
  personalization = null,
  evidence = "",
  completedAt = new Date().toISOString(),
  id = "rec-" + uid(),
}: RecordEntryInput = {}): Promise<AccomplishmentRecord> {
  const base = normalizeRecord(record);
  const prev = base.entries[base.entries.length - 1];
  const entry: RecordEntry = {
    id,
    seq: base.entries.length + 1,
    kind,
    completedAt,
    date: isDateStr(date) ? date : dateStr(),
    curriculum: curriculum ? { id: str(curriculum.id), name: str(curriculum.name) } : { id: "", name: "" },
    subject: subject ? { id: str(subject.id), name: str(subject.name), color: str(subject.color, "#5c6b73") } : { id: "", name: "", color: "#5c6b73" },
    nodeSnapshot: node
      ? {
          id: str(node.id),
          title: str(node.title),
          description: str(node.description),
          branch: str(node.branch),
          prerequisites: [...arr(node.prerequisites)],
          publicFloor: node.publicFloor ? normFloor(node.publicFloor) : null,
        }
      : { id: "", title: "", description: "", branch: "", prerequisites: [], publicFloor: null },
    personalizationSnapshot: personalization ? normalizePersonalization(personalization) : null,
    evidence: str(evidence).trim(),
    prevHash: prev ? prev.hash : "GENESIS",
    hash: "",
  };
  entry.hash = await sha256Hex(canonicalJson(entryPayloadForHash(entry)));
  return {
    ...base,
    updatedAt: completedAt,
    entries: [...base.entries, entry],
  };
}

export async function verifyRecordChain(record: unknown): Promise<RecordVerification> {
  const base = normalizeRecord(record);
  const errors: string[] = [];
  let expectedPrev = "GENESIS";

  for (let i = 0; i < base.entries.length; i++) {
    const e = base.entries[i];
    if (e.seq !== i + 1) errors.push(`Entry #${i + 1} (${e.id}): unexpected seq ${e.seq}.`);
    if (e.prevHash !== expectedPrev) errors.push(`Entry #${i + 1} (${e.id}): broken hash chain (prevHash mismatch).`);
    const computed = await sha256Hex(canonicalJson(entryPayloadForHash(e)));
    if (computed !== e.hash) errors.push(`Entry #${i + 1} (${e.id}): content hash mismatch (entry was altered).`);
    expectedPrev = e.hash;
  }

  return { valid: errors.length === 0, checked: base.entries.length, errors };
}

export function getSealedEntry(record: AccomplishmentRecord | null | undefined, nodeId: string): RecordEntry | null {
  if (!record || !Array.isArray(record.entries)) return null;
  return record.entries.find((e) => e.nodeSnapshot && e.nodeSnapshot.id === nodeId) || null;
}

export function isNodeSealed(record: AccomplishmentRecord | null | undefined, nodeId: string): boolean {
  return Boolean(getSealedEntry(record, nodeId));
}
