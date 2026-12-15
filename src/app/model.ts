// Pure data and rules for the teacher app: no DOM, storage or network.
// Shapes follow docs/schema.ts drafts (child ids, not hashed refs). Nothing is published or signed yet.
import * as M from "../models.ts";
import { bandKey, bandOrder, compareBands, fromOldStage, fromPrek, isLevel, LEVEL_LIST, LEVEL_TITLE, levelForAge, stepTitle, type Band, type Level } from "./levels.ts";

export { LEVEL_ICON, LEVEL_LIST, LEVEL_SHORT, LEVEL_TITLE, bandKey, bandTitle, compareBands, type Band, type Level } from "./levels.ts";

export interface SkillDoc {
  id: string; title: string; icon: string; requires: string[];
  /** The public standards the skill comes from, such as "IN 3.NS.1" or "TN 3.NBT.A.1". Optional; see curriculum/README.md. */
  standards?: string[];
}
export interface ActivityData { instructions: string; materials: string; checklist: string[] }
/** Unknown block types are kept as they are. */
export interface BlockDoc { id: string; type: string; typeVersion: number; required: boolean; points: number; data: any }
/**
 * A lesson's answers, by block id, for checking choice and short-answer blocks (placement uses them).
 * Kept on the lesson in a plain file; a server can split it out as an AnswerKey (docs/schema.ts).
 */
export type AnswerKeyDoc = Record<string, { type: "choice"; correct: string[] } | { type: "shortAnswer"; accept: string[] }>;
export interface LessonDoc { id: string; title: string; teaches: string[]; blocks: BlockDoc[]; answerKey?: AnswerKeyDoc }
/**
 * A chapter sits on one level of the ladder (Up to 3, Around 4, Around 5, K, 1st to 12th grade,
 * undergrad, grad, PhD). `step` optionally orders chapters inside a level. Levels only order a path.
 * They never lock anything.
 */
export interface ChapterDoc { id: string; title: string; level: Level; step?: number; lessons: string[] }
export interface CourseDoc {
  id: string; title: string; summary: string; icon: string; color: string; chapters: string[];
  /** Weekdays it has a lesson, Sunday is 0. Without any, it takes turns with the other areas. */
  days?: number[];
  /** Nothing to finish, such as keeping active: no forecast, and its skills come round again. */
  ongoing?: boolean;
  /** Which subject the area belongs to (a slug such as "math"). Set when subject files are joined; see curriculum/README.md. */
  subject?: string;
  /**
   * Set when a subject has several curricula (such as Math (traditional) and Math (integrated)): the
   * ids of the ones this area is part of. Without it, the area is in all of them.
   */
  curricula?: string[];
  /** Areas with the same group are alternatives, such as the 4th-year math courses: a child takes one. */
  choice?: { group: string; title: string };
}

/** One curriculum of a subject, such as Math (traditional). */
export interface CurriculumOption { id: string; title: string; summary: string; default?: boolean }

/** A subject's slug (lowercase words joined by hyphens) and its name, and its curricula when it has more than one way through. */
export interface SubjectInfo { slug: string; title: string; curricula?: CurriculumOption[] }
export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface CurriculumDoc {
  format: "educate/curriculum";
  specVersion: 1;
  id: string;
  title: string;
  summary: string;
  license: string;
  /** Set on a subject file (curriculum/*.json): this document is one subject, to join with the others. */
  subject?: SubjectInfo;
  /** Set on a curriculum made by joining subject files: the subjects in it, in order. */
  subjects?: SubjectInfo[];
  /** On a subject file: the parts every curriculum of the subject shares, joined into each (see bundleSubjects). */
  shared?: boolean;
  /** On a subject file: this is one curriculum of the subject (its id is the file's id), and whether it is the one children start on. */
  variant?: string;
  default?: boolean;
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
  goal?: Goal;
  /** Append only: activities done, with the local day they were done on. */
  done?: { skillId: string; areaId: string; date: string; at: string }[];
  /** Where the child starts in each subject, and the placement checks that set it. See placement.ts. */
  placement?: Record<string, SubjectPlacement>;
}

/** One question in a placement check: a skill, and whether the child showed it. */
export interface Probe {
  skillId: string;
  result?: "right" | "wrong";
  /** Who decided: the answer key, or the parent (an open answer, or "Can they do this?"). */
  by?: "key" | "parent";
  /** The child's answer, when there was a question. */
  answer?: string;
  at?: string;
}
/** Three questions at one level of one subject. */
export interface PlacementCheck {
  id: string;
  /** The local day it was set. */
  date: string;
  /** The level it was meant for, and the level its questions come from (the nearest with skills). */
  wanted: Level;
  level: Level;
  probes: Probe[];
  /** What the parent did with the suggestion once every question was answered. */
  resolved?: "down" | "up" | "moved-up" | "stay" | "dismissed";
}
/** A subject's starting level and its checks, newest last. */
export interface SubjectPlacement {
  level: Level;
  checks: PlacementCheck[];
  /** Which of the subject's curricula the child follows (a curriculum id). Without it, the subject's default. */
  curriculum?: string;
  /** For each group of alternative areas (such as the 4th-year course), the area picked. Without one, the area with most learned. */
  choices?: Record<string, string>;
}

/** Activities in a day, and days in a week (from Sunday) that reach it. */
export interface Goal { perDay: number; daysPerWeek: number }
export const DEFAULT_GOAL: Goal = { perDay: 3, daysPerWeek: 5 };

/** Children who do their activities together. A child can be in several, or none. */
export interface Classroom {
  id: string;
  name: string;
  kidIds: string[];
  curriculumId: string;
  updatedAt?: string;
}

/** A classroom's children, leaving out any since deleted. */
export const membersOf = (room: Classroom, kids: Kid[]): Kid[] => kids.filter((k) => room.kidIds.includes(k.id));

export const safeColor = (c: unknown): string => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : "#5c6b73");

export interface SkillPlace { skill: SkillDoc; lesson: LessonDoc; course: CourseDoc; chapter: ChapterDoc; level: Level; step: number }

/** The band of the ladder a skill sits in. */
export const bandOf = (p: { level: Level; step: number }): Band => ({ level: p.level, step: p.step });
export const sameBand = (a: Band, b: Band): boolean => a.level === b.level && a.step === b.step;

/** The bands that have skills in them, along the ladder. Levels with no skills are left out. */
export function bandsOf(list: { level: Level; step: number }[]): Band[] {
  const seen = new Map(list.map((p) => [bandKey(p), bandOf(p)]));
  return [...seen.values()].sort(compareBands);
}

/** The levels that have skills in them, along the ladder. */
export const levelsOf = (list: { level: Level }[]): Level[] => LEVEL_LIST.filter((l) => list.some((p) => p.level === l));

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
        out.push({ skill, lesson, course, chapter, level: chapter.level, step: chapter.step ?? 0 });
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

export const goalOf = (kid: Kid): Goal => kid.goal ?? DEFAULT_GOAL;
/** The weekdays a goal is spread over, from Monday. Sunday is 0. */
export const schoolDays = (daysPerWeek: number): number[] => [1, 2, 3, 4, 5, 6, 0].slice(0, daysPerWeek);

/** The activities done on a day. The same one twice counts once. */
export function doneOn(kid: Kid, date = M.dateStr()) {
  return [...new Map((kid.done ?? []).filter((d) => d.date === date).map((d) => [d.skillId, d])).values()];
}

/** Records that an activity was done. */
export function finish(kid: Kid, p: SkillPlace, now = new Date()): void {
  (kid.done ??= []).push({ skillId: p.skill.id, areaId: p.course.id, date: M.dateStr(now), at: now.toISOString() });
}

function weekStart(date: string): Date {
  const d = M.parseDate(date);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

export function progressToGoal(kid: Kid, today = M.dateStr()) {
  const { perDay, daysPerWeek } = goalOf(kid);
  const from = M.dateStr(weekStart(today));
  const dates = new Set((kid.done ?? []).map((d) => d.date).filter((d) => d >= from && d <= today));
  return {
    perDay, daysPerWeek,
    today: doneOn(kid, today).length,
    days: [...dates].filter((d) => doneOn(kid, d).length >= perDay).length,
  };
}

export interface Choice extends SkillPlace {
  /** This area has to wait: it has had its turn, or today's lessons need the room. */
  locked: boolean;
  /** Set for today and not done yet. */
  due: boolean;
}

/** Has an activity to run. Skills without one show as coming soon. */
export const hasActivity = (p: SkillPlace): boolean =>
  p.lesson.blocks.some((b) => b.type === "offlineTask" && !!b.data.instructions.trim());

/** The subject an area belongs to: its subject slug, or the area itself when it has none. */
export const subjectKey = (course: CourseDoc): string => course.subject ?? "area:" + course.id;

/** The curricula a subject offers in this document. Empty or one means there is nothing to choose. */
export function curriculaOf(doc: CurriculumDoc, subject: string): CurriculumOption[] {
  return doc.subjects?.find((s) => s.slug === subject)?.curricula ?? [];
}

/**
 * The curriculum a child follows in a subject: their choice, or else the subject's default (or its
 * first). Undefined when the subject has only one way through.
 */
export function curriculumFor(doc: CurriculumDoc, kid: Kid | null | undefined, key: string): CurriculumOption | undefined {
  const list = curriculaOf(doc, key);
  if (list.length < 2) return undefined;
  const picked = kid?.placement?.[key]?.curriculum;
  return list.find((c) => c.id === picked) ?? list.find((c) => c.default) ?? list[0];
}

/** Whether an area is in the curriculum a child follows in its subject. Without a child, every area is. */
export function inCurriculum(doc: CurriculumDoc, kid: Kid | null | undefined, course: CourseDoc): boolean {
  if (!kid || !course.curricula?.length) return true;
  const c = curriculumFor(doc, kid, subjectKey(course));
  return !c || course.curricula.includes(c.id);
}

/** Every skill in the curricula a child follows, in curriculum order. Other curricula's areas are left out. */
export const kidPlaces = (doc: CurriculumDoc, kid: Kid | null | undefined): SkillPlace[] =>
  places(doc).filter((p) => inCurriculum(doc, kid, p.course));

export interface ChoiceGroup { group: string; title: string; subject: string; courses: CourseDoc[] }

/** Groups of alternative areas (such as the 4th-year courses), in order. With a child, only those in their curricula. */
export function choiceGroups(doc: CurriculumDoc, kid?: Kid | null): ChoiceGroup[] {
  const out = new Map<string, ChoiceGroup>();
  for (const c of doc.courses) {
    if (!c.choice || !inCurriculum(doc, kid, c)) continue;
    const g = out.get(c.choice.group) ?? { group: c.choice.group, title: c.choice.title, subject: subjectKey(c), courses: [] };
    g.courses.push(c);
    out.set(c.choice.group, g);
  }
  return [...out.values()];
}

/** The area a child takes in a group of alternatives: their pick, or else the one with most learned (the first on a tie). */
export function chosenCourse(doc: CurriculumDoc, kid: Kid | null | undefined, g: ChoiceGroup): CourseDoc {
  const picked = kid?.placement?.[g.subject]?.choices?.[g.group];
  const hit = g.courses.find((c) => c.id === picked);
  if (hit || !kid) return hit ?? g.courses[0];
  const all = places(doc);
  const learned = (c: CourseDoc) => all.filter((p) => p.course.id === c.id && statusOf(kid, p.skill.id) === "mastered").length;
  return g.courses.reduce((best, c) => (learned(c) > learned(best) ? c : best));
}

/**
 * The areas a child is working through: those in their curricula and, of each group of alternatives,
 * the one they take. The floor, placement, forecast and daily picks use these. Other areas stay open
 * to look at and mark in the trees; nothing is locked.
 */
export function activeCourseIds(doc: CurriculumDoc, kid: Kid | null | undefined): Set<string> {
  const off = new Set<string>();
  if (kid) for (const g of choiceGroups(doc, kid)) {
    const on = chosenCourse(doc, kid, g);
    for (const c of g.courses) if (c !== on) off.add(c.id);
  }
  return new Set(doc.courses.filter((c) => inCurriculum(doc, kid, c) && !off.has(c.id)).map((c) => c.id));
}

/**
 * Where a child usually is on the ladder in a subject: the level placement set for it, or else the
 * level for their real age (see `levelForAge` in levels.ts). Advice only: skills further along are
 * offered later, never locked.
 */
export function levelFor(kid: Kid | null | undefined, today = M.dateStr(), subject?: string): Band {
  const placed = subject ? kid?.placement?.[subject]?.level : undefined;
  return { level: placed && isLevel(placed) ? placed : levelForAge(kid?.birthdate, today), step: 0 };
}

/** The level a child usually is on in a subject, without the step. */
export const gradeLevelFor = (kid: Kid | null | undefined, today = M.dateStr(), subject?: string): Level => levelFor(kid, today, subject).level;

export interface TreeNode extends SkillPlace { col: number; row: number }

/**
 * Places one area's skills on a grid: `col` is how far along the path (younger first, and after
 * what a skill builds on) and `row` is the place beside others. Each band is one age's run of cols.
 */
export function layoutTree(doc: CurriculumDoc, courseId: string) {
  const mine = places(doc).filter((p) => p.course.id === courseId);
  const byId = new Map(mine.map((p) => [p.skill.id, p]));
  const depths = new Map<string, number>();
  const depth = (p: SkillPlace): number => {
    let d = depths.get(p.skill.id);
    if (d != null) return d;
    depths.set(p.skill.id, 0); // stops an imported loop from recursing for ever
    d = 0;
    for (const id of p.skill.requires) {
      const q = byId.get(id);
      if (q && sameBand(q, p)) d = Math.max(d, depth(q) + 1);
    }
    depths.set(p.skill.id, d);
    return d;
  };

  const nodes: TreeNode[] = [];
  const rows = new Map<string, number>();
  const bands: (Band & { start: number; span: number })[] = [];
  let col = 0;
  // Only the bands that have skills here: a level with nothing in it is not drawn.
  for (const band of bandsOf(mine)) {
    const here = mine.filter((p) => sameBand(p, band));
    const span = Math.max(1, ...here.map((p) => depth(p) + 1));
    bands.push({ ...band, start: col, span });
    for (let d = 0; d < span; d++, col++) {
      // Each skill aims level with what it builds on, then moves down until there is room.
      const column = here.filter((p) => depth(p) === d).map((p, i) => {
        const parents = p.skill.requires.map((id) => rows.get(id)).filter((r) => r != null);
        return { p, want: parents.length ? parents.reduce((a, b) => a + b, 0) / parents.length : i };
      }).sort((a, b) => a.want - b.want);
      let next = 0;
      for (const { p, want } of column) {
        const row = Math.max(next, Math.round(want));
        next = row + 1;
        rows.set(p.skill.id, row);
        nodes.push({ ...p, col, row });
      }
    }
  }
  return { nodes, bands };
}

/**
 * What there is to pick from: one activity for each area. It is one not yet learned with its
 * prerequisites met, preferring earlier levels and whatever was done longest ago.
 * An area with set days is only there on those days. One with set days, or that keeps going, is
 * never used up: once all is learned it goes round again. Until the day's goal is reached, each activity has to come from a
 * different area, and the last places are kept for the areas set for today.
 */
export function choices(doc: CurriculumDoc, kid: Kid, today = M.dateStr()): Choice[] {
  // Only the child's own curricula: a prerequisite in another curriculum doesn't hold anything up.
  const all = kidPlaces(doc, kid);
  const known = new Set(all.map((p) => p.skill.id));
  const active = activeCourseIds(doc, kid);
  // Each subject has its own usual level, so a child can be ahead in one and behind in another.
  const tops = new Map(doc.courses.map((c) => [c.id, bandOrder(levelFor(kid, today, subjectKey(c))) + 999]));
  const weekday = M.parseDate(today).getDay();
  const open = all.filter((p) =>
    active.has(p.course.id) && hasActivity(p) &&
    p.skill.requires.every((r) => !known.has(r) || statusOf(kid, r) === "mastered"));
  const last = new Map<string, string>();
  for (const d of kid.done ?? []) if (d.date > (last.get(d.skillId) ?? "")) last.set(d.skillId, d.date);
  const order = (a: SkillPlace, b: SkillPlace) =>
    Number(bandOrder(a) > tops.get(a.course.id)!) - Number(bandOrder(b) > tops.get(b.course.id)!) ||
    (last.get(a.skill.id) ?? "").localeCompare(last.get(b.skill.id) ?? "") ||
    bandOrder(a) - bandOrder(b) ||
    Number(statusOf(kid, b.skill.id) === "practicing") - Number(statusOf(kid, a.skill.id) === "practicing");

  const pick = (course: CourseDoc) => {
    const mine = open.filter((p) => p.course === course);
    const fresh = mine.filter((p) => statusOf(kid, p.skill.id) !== "mastered");
    return (fresh.length || !(course.days?.length || course.ongoing) ? fresh : mine).sort(order).slice(0, 1);
  };
  const picks = doc.courses.filter((c) => active.has(c.id) && (!c.days?.length || c.days.includes(weekday))).flatMap(pick);
  const used = new Set(doneOn(kid, today).map((d) => d.areaId));
  const due = (p: SkillPlace) => !!p.course.days?.includes(weekday) && !used.has(p.course.id);
  const left = goalOf(kid).perDay - doneOn(kid, today).length;
  const onlyDue = left > 0 && picks.filter(due).length >= left;
  // Never a dead end: with no unused area left, everything opens.
  const limit = left > 0 && picks.some((p) => !used.has(p.course.id));
  return picks.map((p) => ({ ...p, due: due(p), locked: onlyDue ? !due(p) : limit && used.has(p.course.id) }));
}

export interface RoomKid { kid: Kid; place: SkillPlace; done: boolean; status: Status | null }
export interface RoomLesson {
  course: CourseDoc;
  /** Set for today. */
  must: boolean;
  /** Each child's task. A child with nothing left in the area is not listed. */
  kids: RoomKid[];
  /** The children are not all on the same task. */
  split: boolean;
}

/**
 * A classroom's day. Children work through each area in curriculum order, so they stay together
 * until one needs more practice than another. A child's task is the one they did today, or else
 * one marked as practicing, or else the first not yet learned.
 * The subjects are those set for today, filled up to the daily goal with the ones left alone
 * longest, then any added or already done today. `more` is what else could be added.
 */
export function classroomDay(doc: CurriculumDoc, kids: Kid[], today = M.dateStr(), extra: string[] = []) {
  const all = places(doc).filter(hasActivity).sort((a, b) => bandOrder(a) - bandOrder(b));
  const weekday = M.parseDate(today).getDay();
  // Each child follows their own curricula, and of alternatives, the area they take.
  const own = new Map(kids.map((k) => [k.id, { known: new Set(kidPlaces(doc, k).map((p) => p.skill.id)), active: activeCourseIds(doc, k) }]));

  const task = (kid: Kid, course: CourseDoc): RoomKid | null => {
    const { known, active } = own.get(kid.id)!;
    if (!active.has(course.id)) return null;
    const mine = all.filter((p) => p.course === course);
    const did = (kid.done ?? []).filter((d) => d.date === today && d.areaId === course.id).at(-1);
    let place = mine.find((p) => p.skill.id === did?.skillId);
    const done = !!place;
    if (!place) {
      const open = mine.filter((p) => p.skill.requires.every((r) => !known.has(r) || statusOf(kid, r) === "mastered"));
      place = open.find((p) => statusOf(kid, p.skill.id) === "practicing") ?? open.find((p) => !statusOf(kid, p.skill.id));
      // An area with set days, or that keeps going, goes round again.
      if (!place && (course.days?.length || course.ongoing)) {
        const last = (p: SkillPlace) => (kid.done ?? []).reduce((max, d) => (d.skillId === p.skill.id && d.date > max ? d.date : max), "");
        place = [...open].sort((a, b) => last(a).localeCompare(last(b)))[0];
      }
    }
    return place ? { kid, place, done, status: statusOf(kid, place.skill.id) } : null;
  };

  const lessons: RoomLesson[] = doc.courses.map((course) => {
    const tasks = kids.map((kid) => task(kid, course)).filter((t) => !!t);
    return { course, must: !!course.days?.includes(weekday), kids: tasks, split: new Set(tasks.map((t) => t.place.skill.id)).size > 1 };
  }).filter((l) => l.kids.length);

  // Only earlier days decide the subjects, so marking one doesn't reshuffle them.
  const last = (l: RoomLesson) => kids.flatMap((k) => k.done ?? [])
    .reduce((max, d) => (d.areaId === l.course.id && d.date < today && d.date > max ? d.date : max), "");
  const must = lessons.filter((l) => l.must);
  const room = Math.max(0, Math.max(0, ...kids.map((k) => goalOf(k).perDay)) - must.length);
  const planned = [...must, ...lessons.filter((l) => !l.course.days?.length).sort((a, b) => last(a).localeCompare(last(b))).slice(0, room)];
  const added = lessons.filter((l) => !planned.includes(l) && (extra.includes(l.course.id) || l.kids.some((t) => t.done)));
  const shown = [...planned, ...added];
  return { lessons: shown, more: lessons.filter((l) => !shown.includes(l)).map((l) => l.course) };
}

/** Records how a child got on with a task, counting it for the day. */
export function assess(kid: Kid, p: SkillPlace, status: Status, now = new Date()): void {
  if (!doneOn(kid, M.dateStr(now)).some((d) => d.skillId === p.skill.id)) finish(kid, p, now);
  if (statusOf(kid, p.skill.id) !== status) mark(kid, p.skill.id, status, now);
}

export interface PlanDay {
  date: string;
  /** Recorded as done. A skill since removed from the curriculum has no place. */
  done: (SkillPlace | null)[];
  /** Expected, not yet done: a guess at the child's picks, used to look further ahead. */
  planned: SkillPlace[];
  /** From areas set for this day. */
  must: SkillPlace[];
  /** What the child can choose between, and how many of them the goal still needs. */
  options: SkillPlace[];
  pick: number;
}

/**
 * This week, Sunday to Saturday. Lessons are planned from today on by playing the choosing rules
 * forward; so this is an estimate, as the child picks and progress changes what comes next.
 * Areas with set days are planned on those days. The rest of the goal is filled on weekdays: a
 * goal of fewer or more than five days stops early or runs into the weekend.
 */
export function weekPlan(doc: CurriculumDoc, kid: Kid, today = M.dateStr()): PlanDay[] {
  const { perDay, daysPerWeek } = goalOf(kid);
  const byId = new Map(places(doc).map((p) => [p.skill.id, p]));
  const sim: Kid = { ...kid, done: [...(kid.done ?? [])] };
  const school = schoolDays(daysPerWeek);
  const day = weekStart(today);

  return Array.from({ length: 7 }, () => {
    const date = M.dateStr(day);
    const weekday = day.getDay();
    const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);
    day.setDate(day.getDate() + 1);
    const done = doneOn(kid, date);
    const planned: SkillPlace[] = [];
    let must: SkillPlace[] = [], options: SkillPlace[] = [], pick = 0;
    if (date >= today) {
      const open = choices(doc, sim, date);
      must = open.filter((c) => c.due);
      if (school.includes(weekday)) pick = Math.max(0, perDay - done.length - must.length);
      if (pick) {
        const used = new Set(done.map((d) => d.areaId));
        const rest = open.filter((c) => !c.due);
        const fresh = rest.filter((c) => !used.has(c.course.id));
        options = fresh.length ? fresh : rest;
        pick = Math.min(pick, options.length);
      }
      for (;;) {
        const had = new Set(doneOn(sim, date).map((d) => d.skillId));
        const lastArea = new Map<string, string>();
        for (const d of sim.done!) if (d.date > (lastArea.get(d.areaId) ?? "")) lastArea.set(d.areaId, d.date);
        // Of the areas open to choose, the one left alone longest.
        const next = choices(doc, sim, date)
          .filter((c) => !c.locked && !had.has(c.skill.id))
          .sort((a, b) => Number(b.due) - Number(a.due) || (lastArea.get(a.course.id) ?? "").localeCompare(lastArea.get(b.course.id) ?? ""))[0];
        const room = school.includes(weekday) && done.length + planned.length < perDay;
        if (!next || (!next.due && !room)) break;
        planned.push(next);
        finish(sim, next, noon);
      }
    }
    return { date, done: done.map((d) => byId.get(d.skillId) ?? null), planned, must, options, pick };
  });
}

export function emptyCurriculum(title: string): CurriculumDoc {
  return { format: "educate/curriculum", specVersion: 1, id: M.uid(), title, summary: "", license: "CC-BY-4.0", courses: [], chapters: [], lessons: [], skills: [] };
}

export function addArea(doc: CurriculumDoc, title: string, icon: string, color: string): CourseDoc {
  // Chapters are made as skills are added to a level.
  const course: CourseDoc = { id: M.uid(), title, summary: "", icon, color, chapters: [] };
  doc.courses.push(course);
  return course;
}

export function newActivity(data: Partial<ActivityData> = {}): BlockDoc {
  return {
    id: M.uid(), type: "offlineTask", typeVersion: 1, required: false, points: 0,
    data: { instructions: data.instructions || "", materials: data.materials || "", checklist: data.checklist || [] },
  };
}

function chapterFor(doc: CurriculumDoc, courseId: string, band: Band): ChapterDoc {
  const course = doc.courses.find((c) => c.id === courseId)!;
  let chapter = doc.chapters.find((c) => course.chapters.includes(c.id) && c.level === band.level && (c.step ?? 0) === band.step);
  if (!chapter) {
    chapter = { id: M.uid(), title: stepTitle(band.level, band.step) || LEVEL_TITLE[band.level], level: band.level, ...(band.step ? { step: band.step } : {}), lessons: [] };
    doc.chapters.push(chapter);
    course.chapters.push(chapter.id);
  }
  return chapter;
}

export interface SkillEdit { title: string; icon: string; requires: string[]; courseId: string; level: Level; step?: number; blocks: BlockDoc[] }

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
  const target = chapterFor(doc, edit.courseId, { level: edit.level, step: edit.step ?? 0 });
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

/**
 * Older files and saved copies name levels the old ways. The first gave each chapter a number 3, 4 or
 * 5 as `stage`; the next put those under one "prek" level with the number as its `step`. Both become
 * the age levels: Up to 3, Around 4 and Around 5 (see `fromOldStage` in levels.ts), with the step
 * dropped. Anything already on the ladder is left alone, and nothing else in the document is touched.
 * Returns the same object when there is nothing to change.
 */
export function migrateStages<T>(raw: T): T {
  const d = raw as any;
  const old = (c: any) => isObj(c) && ((c.level === undefined && "stage" in c) || c.level === "prek");
  if (!isObj(d) || !Array.isArray(d.chapters) || !d.chapters.some(old)) return raw;
  return {
    ...d,
    chapters: d.chapters.map((c: any) => {
      if (!old(c)) return c;
      if (c.level === "prek") {
        const { step, ...rest } = c;
        return { ...rest, level: fromPrek(step).level };
      }
      const { stage, ...rest } = c;
      const band = fromOldStage(stage);
      return band ? { ...rest, level: band.level } : c;
    }),
  } as T;
}

/** Checks an untrusted document. Returns it unchanged, so unknown fields survive. */

export function parseCurriculum(raw: unknown): CurriculumDoc {
  const bad = (why: string): never => { throw new Error("Not a usable curriculum file: " + why); };
  if (!isObj(raw) || raw.format !== "educate/curriculum") bad('expected "format": "educate/curriculum"');
  const d = migrateStages(raw) as Record<string, any>;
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
  const subjectOk = (s: any) => isObj(s) && typeof s.slug === "string" && SLUG.test(s.slug) && typeof s.title === "string" && !!s.title.trim();
  if (d.subject !== undefined && !subjectOk(d.subject)) bad('"subject" needs a slug like "math" and a title');
  if (d.subjects !== undefined && !(Array.isArray(d.subjects) && d.subjects.every(subjectOk))) bad('"subjects" needs a slug and title each');
  if (!d.courses.every((c: any) => isStrings(c.chapters))) bad("an area has no chapter list");
  if (!d.courses.every((c: any) => c.subject === undefined || (typeof c.subject === "string" && SLUG.test(c.subject)))) bad("an area has an unreadable subject");
  if (!d.courses.every((c: any) => c.days === undefined || (Array.isArray(c.days) && c.days.every((n: any) => Number.isInteger(n) && n >= 0 && n <= 6) && new Set(c.days).size === c.days.length))) bad("an area has unreadable lesson days");
  if (!d.chapters.every((c: any) => isStrings(c.lessons) && isLevel(c.level) && (c.step === undefined || (Number.isInteger(c.step) && c.step >= 0 && c.step <= 99)))) bad("a chapter is incomplete or has a level this app doesn't know");
  if (!d.courses.every((c: any) => c.curricula === undefined || isStrings(c.curricula))) bad("an area has an unreadable list of curricula");
  if (!d.courses.every((c: any) => c.choice === undefined || (isObj(c.choice) && typeof c.choice.group === "string" && typeof c.choice.title === "string"))) bad("an area has an unreadable choice group");
  const curriculaOk = (s: any) => s.curricula === undefined || (Array.isArray(s.curricula) && s.curricula.every((c: any) => isObj(c) && typeof c.id === "string" && typeof c.title === "string"));
  if (![d.subject, ...(d.subjects ?? [])].every((s: any) => s === undefined || curriculaOk(s))) bad("a subject has an unreadable list of curricula");
  if (!d.skills.every((s: any) => isStrings(s.requires))) bad("a skill has no prerequisite list");
  if (!d.skills.every((s: any) => s.standards === undefined || isStrings(s.standards))) bad("a skill has an unreadable list of standards");
  const byId = new Map<string, string[]>(d.skills.map((s: any) => [s.id, s.requires]));
  const visit = new Map<string, number>();
  const hasCycle = (id: string): boolean => {
    const st = visit.get(id);
    if (st === 1) return true;
    if (st === 2) return false;
    visit.set(id, 1);
    for (const req of byId.get(id) ?? []) if (byId.has(req) && hasCycle(req)) return true;
    visit.set(id, 2);
    return false;
  };
  for (const id of byId.keys()) if (hasCycle(id)) bad("skills form a prerequisite loop");
  const activityOk = (b: any) => isObj(b) && typeof b.id === "string" && typeof b.type === "string" &&
    (b.type !== "offlineTask" || (isObj(b.data) && typeof b.data.instructions === "string" && isStrings(b.data.checklist)));
  if (!d.lessons.every((l: any) => isStrings(l.teaches) && Array.isArray(l.blocks) && l.blocks.every(activityOk))) bad("a lesson is incomplete");
  return d as unknown as CurriculumDoc;
}
