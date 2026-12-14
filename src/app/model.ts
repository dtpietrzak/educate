// Pure data and rules for the teacher app: no DOM, storage or network.
// Shapes follow docs/schema.ts drafts (child ids, not hashed refs). Nothing is published or signed yet.
import * as M from "../models.ts";

/** Typical age for a skill. Advice only, never a lock. */
export type Stage = 3 | 4 | 5;
export const STAGE_TITLE: Record<Stage, string> = { 3: "Around 3", 4: "Around 4", 5: "Ready for K" };
export const STAGE_LIST: Stage[] = [3, 4, 5];

export interface SkillDoc { id: string; title: string; icon: string; requires: string[] }
export interface ActivityData { instructions: string; materials: string; checklist: string[] }
/** Unknown block types are kept as they are. */
export interface BlockDoc { id: string; type: string; typeVersion: number; required: boolean; points: number; data: any }
export interface LessonDoc { id: string; title: string; teaches: string[]; blocks: BlockDoc[] }
export interface ChapterDoc { id: string; title: string; stage: Stage; lessons: string[] }
export interface CourseDoc { id: string; title: string; summary: string; icon: string; color: string; chapters: string[] }

export interface CurriculumDoc {
  format: "school/curriculum";
  specVersion: 1;
  id: string;
  title: string;
  summary: string;
  license: string;
  generated?: { model: string; reviewedByHuman: boolean };
  courses: CourseDoc[];
  chapters: ChapterDoc[];
  lessons: LessonDoc[];
  skills: SkillDoc[];
}

export type Status = "practicing" | "mastered";

export interface Kid {
  id: string;
  name: string;
  birthdate: string;
  avatar: string;
  color: string;
  curriculumId: string;
  updatedAt?: string;
  progress: Record<string, { status: Status; date: string }>;
  /** Append only: what was marked and when. */
  log: { skillId: string; status: Status | "cleared"; at: string }[];
}

export const safeColor = (c: unknown): string => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : "#5c6b73");

export interface SkillPlace { skill: SkillDoc; lesson: LessonDoc; course: CourseDoc; chapter: ChapterDoc; stage: Stage }

/** Every skill with where it sits, in curriculum order. */
export function places(doc: CurriculumDoc): SkillPlace[] {
  const skills = new Map(doc.skills.map((s) => [s.id, s]));
  const lessons = new Map(doc.lessons.map((l) => [l.id, l]));
  const chapters = new Map(doc.chapters.map((c) => [c.id, c]));
  const out: SkillPlace[] = [];
  const seen = new Set<string>();
  for (const course of doc.courses) {
    for (const cid of course.chapters) {
      const chapter = chapters.get(cid);
      if (!chapter) continue;
      for (const lid of chapter.lessons) {
        const lesson = lessons.get(lid);
        const skill = lesson && skills.get(lesson.teaches[0]);
        if (!lesson || !skill || seen.has(skill.id)) continue;
        seen.add(skill.id);
        out.push({ skill, lesson, course, chapter, stage: chapter.stage });
      }
    }
  }
  return out;
}

export function statusOf(kid: Kid | null | undefined, skillId: string): Status | null {
  return kid?.progress[skillId]?.status ?? null;
}

export function mark(kid: Kid, skillId: string, status: Status | null, now = new Date()): void {
  if (status) kid.progress[skillId] = { status, date: M.dateStr(now) };
  else delete kid.progress[skillId];
  kid.log.push({ skillId, status: status ?? "cleared", at: now.toISOString() });
}

/**
 * A few skills to work on: not yet learned, prerequisites met, younger stages first,
 * spread across areas and rotated by day so it doesn't feel the same every morning.
 */
export function nextUp(doc: CurriculumDoc, kid: Kid, count = 3, today = M.dateStr()): SkillPlace[] {
  const all = places(doc);
  const known = new Set(all.map((p) => p.skill.id));
  const age = M.ageDecimal({ birthdate: kid.birthdate }, today);
  const top: Stage = age == null || age < 4 ? 3 : age < 5 ? 4 : 5;
  const ready = all.filter((p) =>
    statusOf(kid, p.skill.id) !== "mastered" &&
    p.skill.requires.every((r) => !known.has(r) || statusOf(kid, r) === "mastered"));
  const day = Math.floor(M.parseDate(today).getTime() / 86400000);
  const rank = (p: SkillPlace) => {
    const area = doc.courses.indexOf(p.course);
    return (p.stage > top ? 1000 : 0) +
      (statusOf(kid, p.skill.id) === "practicing" ? 0 : p.stage * 100) +
      ((area + day) % doc.courses.length);
  };
  const sorted = [...ready].sort((a, b) => rank(a) - rank(b));
  const picked: SkillPlace[] = [];
  const areas = new Set<string>();
  for (const p of sorted) {
    if (picked.length >= count) break;
    if (areas.has(p.course.id)) continue;
    areas.add(p.course.id);
    picked.push(p);
  }
  for (const p of sorted) {
    if (picked.length >= count) break;
    if (!picked.includes(p)) picked.push(p);
  }
  return picked;
}

export function emptyCurriculum(title: string): CurriculumDoc {
  return { format: "school/curriculum", specVersion: 1, id: M.uid(), title, summary: "", license: "CC-BY-4.0", courses: [], chapters: [], lessons: [], skills: [] };
}

export function addArea(doc: CurriculumDoc, title: string, icon: string, color: string): CourseDoc {
  const chapters: ChapterDoc[] = STAGE_LIST.map((stage) => ({ id: M.uid(), title: STAGE_TITLE[stage], stage, lessons: [] }));
  const course: CourseDoc = { id: M.uid(), title, summary: "", icon, color, chapters: chapters.map((c) => c.id) };
  doc.chapters.push(...chapters);
  doc.courses.push(course);
  return course;
}

export function newActivity(data: Partial<ActivityData> = {}): BlockDoc {
  return {
    id: M.uid(), type: "offlineTask", typeVersion: 1, required: false, points: 0,
    data: { instructions: data.instructions || "", materials: data.materials || "", checklist: data.checklist || [] },
  };
}

function chapterFor(doc: CurriculumDoc, courseId: string, stage: Stage): ChapterDoc {
  const course = doc.courses.find((c) => c.id === courseId)!;
  let chapter = doc.chapters.find((c) => course.chapters.includes(c.id) && c.stage === stage);
  if (!chapter) {
    chapter = { id: M.uid(), title: STAGE_TITLE[stage], stage, lessons: [] };
    doc.chapters.push(chapter);
    course.chapters.push(chapter.id);
  }
  return chapter;
}

export interface SkillEdit { title: string; icon: string; requires: string[]; courseId: string; stage: Stage; blocks: BlockDoc[] }

/** Create (no id) or update a skill and its lesson. Returns the skill id. */
export function saveSkill(doc: CurriculumDoc, skillId: string | null, edit: SkillEdit): string {
  const id = skillId ?? M.uid();
  let skill = doc.skills.find((s) => s.id === id);
  let lesson = doc.lessons.find((l) => l.teaches[0] === id);
  if (!skill) { skill = { id, title: "", icon: "", requires: [] }; doc.skills.push(skill); }
  if (!lesson) { lesson = { id: M.uid(), title: "", teaches: [id], blocks: [] }; doc.lessons.push(lesson); }
  Object.assign(skill, { title: edit.title, icon: edit.icon, requires: edit.requires.filter((r) => r !== id) });
  lesson.title = edit.title;
  lesson.blocks = edit.blocks;
  const target = chapterFor(doc, edit.courseId, edit.stage);
  if (!target.lessons.includes(lesson.id)) {
    for (const c of doc.chapters) c.lessons = c.lessons.filter((l) => l !== lesson.id);
    target.lessons.push(lesson.id);
  }
  return id;
}

export function removeSkill(doc: CurriculumDoc, skillId: string): void {
  const gone = new Set(doc.lessons.filter((l) => l.teaches[0] === skillId).map((l) => l.id));
  doc.lessons = doc.lessons.filter((l) => !gone.has(l.id));
  for (const c of doc.chapters) c.lessons = c.lessons.filter((l) => !gone.has(l));
  doc.skills = doc.skills.filter((s) => s.id !== skillId);
  for (const s of doc.skills) s.requires = s.requires.filter((r) => r !== skillId);
}

/** Would making `skillId` require `requireId` create a loop? */
export function makesLoop(doc: CurriculumDoc, skillId: string, requireId: string): boolean {
  const byId = new Map(doc.skills.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const stack = [requireId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === skillId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(byId.get(id)?.requires ?? []));
  }
  return false;
}

const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === "object" && !Array.isArray(x);
const isStrings = (x: unknown) => Array.isArray(x) && x.every((v) => typeof v === "string");

/** Checks an untrusted document. Returns it unchanged, so unknown fields survive. */
export function parseCurriculum(raw: unknown): CurriculumDoc {
  const bad = (why: string): never => { throw new Error("Not a usable curriculum file: " + why); };
  if (!isObj(raw) || raw.format !== "school/curriculum") bad('expected "format": "school/curriculum"');
  const d = raw as Record<string, any>;
  if (d.specVersion !== 1) bad("made by a different version");
  if (typeof d.id !== "string" || typeof d.title !== "string") bad("missing id or title");
  for (const key of ["courses", "chapters", "lessons", "skills"]) {
    if (!Array.isArray(d[key])) bad("missing " + key);
    const ids = new Set<string>();
    for (const item of d[key]) {
      if (!isObj(item) || typeof item.id !== "string" || typeof item.title !== "string") bad(key + " need an id and title");
      if (ids.has(item.id)) bad("duplicate id in " + key);
      ids.add(item.id);
    }
  }
  if (!d.courses.every((c: any) => isStrings(c.chapters))) bad("an area has no chapter list");
  if (!d.chapters.every((c: any) => isStrings(c.lessons) && STAGE_LIST.includes(c.stage))) bad("a chapter is incomplete");
  if (!d.skills.every((s: any) => isStrings(s.requires))) bad("a skill has no prerequisite list");
  const activityOk = (b: any) => isObj(b) && typeof b.id === "string" && typeof b.type === "string" &&
    (b.type !== "offlineTask" || (isObj(b.data) && typeof b.data.instructions === "string" && isStrings(b.data.checklist)));
  if (!d.lessons.every((l: any) => isStrings(l.teaches) && Array.isArray(l.blocks) && l.blocks.every(activityOk))) bad("a lesson is incomplete");
  return d as unknown as CurriculumDoc;
}
