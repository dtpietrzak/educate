// The ladder of levels a skill can sit on, from Pre-K to a PhD. Pure: no DOM, storage or network.
//
// Levels only put skills in order along a path. They are not gates: a child can work on any skill
// whose prerequisites are mastered, at any level. A level may also have steps (a number that sorts
// skills inside it): Pre-K uses 3, 4 and 5, the ages the old three stages were named for.
import * as M from "../models.ts";

export const LEVELS = [
  { id: "prek", title: "Pre-K", short: "Pre-K", icon: "🌙" },
  { id: "k", title: "Kindergarten", short: "K", icon: "🪐" },
  { id: "g1", title: "1st grade", short: "1st", icon: "🪐" },
  { id: "g2", title: "2nd grade", short: "2nd", icon: "🪐" },
  { id: "g3", title: "3rd grade", short: "3rd", icon: "🪐" },
  { id: "g4", title: "4th grade", short: "4th", icon: "🪐" },
  { id: "g5", title: "5th grade", short: "5th", icon: "🪐" },
  { id: "g6", title: "6th grade", short: "6th", icon: "🪐" },
  { id: "g7", title: "7th grade", short: "7th", icon: "🪐" },
  { id: "g8", title: "8th grade", short: "8th", icon: "🪐" },
  { id: "g9", title: "9th grade", short: "9th", icon: "🪐" },
  { id: "g10", title: "10th grade", short: "10th", icon: "🪐" },
  { id: "g11", title: "11th grade", short: "11th", icon: "🪐" },
  { id: "g12", title: "12th grade", short: "12th", icon: "🪐" },
  { id: "undergrad", title: "Undergrad", short: "Undergrad", icon: "☀️" },
  { id: "grad", title: "Grad", short: "Grad", icon: "🌟" },
  { id: "phd", title: "PhD", short: "PhD", icon: "🎓" },
] as const;

export type Level = (typeof LEVELS)[number]["id"];
export const LEVEL_LIST: Level[] = LEVELS.map((l) => l.id);
export const LEVEL_TITLE = Object.fromEntries(LEVELS.map((l) => [l.id, l.title])) as Record<Level, string>;
export const LEVEL_SHORT = Object.fromEntries(LEVELS.map((l) => [l.id, l.short])) as Record<Level, string>;
/** Each level is somewhere further out: the moon, then planets, then the sun and stars. */
export const LEVEL_ICON = Object.fromEntries(LEVELS.map((l) => [l.id, l.icon])) as Record<Level, string>;

export const isLevel = (x: unknown): x is Level => typeof x === "string" && (LEVEL_LIST as string[]).includes(x);
export const levelRank = (level: Level): number => LEVEL_LIST.indexOf(level);

/** What the three old stages were called. They are the steps of Pre-K. */
export const PREK_STEP_TITLE: Record<number, string> = { 3: "Around 3", 4: "Around 4", 5: "Ready for K" };
/** Steps in Pre-K, youngest first. */
export const PREK_STEPS = [3, 4, 5];

/** A place on the ladder: a level and a step inside it (0 when the level has none). */
export interface Band { level: Level; step: number }
export const bandKey = (b: Band): string => b.level + ":" + b.step;
/** Sort order along the ladder. */
export const compareBands = (a: Band, b: Band): number => levelRank(a.level) - levelRank(b.level) || a.step - b.step;
/** One number that sorts like compareBands. */
export const bandOrder = (b: Band): number => levelRank(b.level) * 1000 + b.step;

/** The name of a step inside a level, or "" if it has none. */
export function stepTitle(level: Level, step: number): string {
  if (!step) return "";
  return level === "prek" ? PREK_STEP_TITLE[step] ?? "Step " + step : "Step " + step;
}
/** "Pre-K · Around 3", or just "3rd grade". */
export function bandTitle(b: Band): string {
  const step = stepTitle(b.level, b.step);
  return step ? LEVEL_TITLE[b.level] + " · " + step : LEVEL_TITLE[b.level];
}

/**
 * The old ages-3-to-5 stages. 3, 4 and 5 become Pre-K, with the old number kept as the step so the
 * order inside Pre-K is the same. Anything else is not a stage that ever existed.
 */
export function fromOldStage(stage: unknown): Band | null {
  return stage === 3 || stage === 4 || stage === 5 ? { level: "prek", step: stage } : null;
}

/** About how old a child is at a place on the ladder, for suggestions that need an age. Never used to limit anything. */
export function approxAge(b: Band): number {
  if (b.level === "prek") return b.step || 4;
  const i = levelRank(b.level);
  return i <= 14 ? i + 4 : i === 14 ? 18 : b.level === "undergrad" ? 19 : b.level === "grad" ? 23 : 26;
}

// ---- Age to grade ----

/**
 * The school-year cutoff: a child is a kindergartener in the school year in which they turn 5 on or
 * before this date. August 1 is Indiana's, the earlier of Indiana's and Tennessee's (August 15), which
 * is also the date the new school year is taken to start. Month is 1 to 12.
 */
export const SCHOOL_CUTOFF = { month: 8, day: 1 };

/**
 * The grade a child of this birthday would be in at school on a day: -1 or less is before
 * kindergarten, 0 is kindergarten, 1 is first grade, and so on. Null without a birthday. Homeschooling
 * is by competency, so this only suggests where to look first. It never limits what a child can do.
 */
export function gradeFor(birthdate: string | undefined, today = M.dateStr(), cutoff = SCHOOL_CUTOFF): number | null {
  if (!birthdate) return null;
  const born = M.parseDate(birthdate);
  const now = M.parseDate(today);
  if (Number.isNaN(born.getTime()) || Number.isNaN(now.getTime())) return null;
  const after = now.getMonth() + 1 > cutoff.month || (now.getMonth() + 1 === cutoff.month && now.getDate() >= cutoff.day);
  const year = after ? now.getFullYear() : now.getFullYear() - 1; // the year this school year began in
  // Age on the cutoff day that school year began.
  let age = year - born.getFullYear();
  if (born.getMonth() + 1 > cutoff.month || (born.getMonth() + 1 === cutoff.month && born.getDate() > cutoff.day)) age--;
  return age - 5;
}

/** The level for a child: Pre-K before kindergarten, then K, 1st to 12th by grade, and never past 12th on age alone. */
export function levelForGrade(grade: number): Level {
  return grade < 0 ? "prek" : grade === 0 ? "k" : LEVEL_LIST[Math.min(grade, 12) + 1];
}

/**
 * Where a child usually is. Skills beyond this are still open to them; they are just offered after the
 * ones at or before it. With no birthday, the start of Pre-K. In Pre-K the step follows the age the
 * old stages were named for.
 */
export function positionFor(birthdate: string | undefined, today = M.dateStr()): Band {
  const grade = gradeFor(birthdate, today);
  if (grade == null) return { level: "prek", step: 3 };
  if (grade >= 0) return { level: levelForGrade(grade), step: 0 };
  const age = M.ageDecimal({ birthdate: birthdate! }, today);
  return { level: "prek", step: age == null || age < 4 ? 3 : age < 5 ? 4 : 5 };
}
