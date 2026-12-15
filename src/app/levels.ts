// The ladder of levels a skill can sit on, from a toddler to a PhD. Pure: no DOM, storage or network.
//
// Levels only put skills in order along a path. They are not gates: a child can work on any skill
// whose prerequisites are mastered, at any level. Below kindergarten the levels are named by age
// (Up to 3, Around 4, Around 5), because the school calendar only starts to matter at K. A level may
// also have steps (a number that sorts skills inside it), though none of the built-in files use them.
import * as M from "../models.ts";

export const LEVELS = [
  { id: "age3", title: "Up to 3", short: "Up to 3", icon: "🌙" },
  { id: "age4", title: "Around 4", short: "Around 4", icon: "🪐" },
  { id: "age5", title: "Around 5", short: "Around 5", icon: "🌟" },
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
  { id: "grad", title: "Grad", short: "Grad", icon: "🌠" },
  { id: "phd", title: "PhD", short: "PhD", icon: "🎓" },
] as const;

export type Level = (typeof LEVELS)[number]["id"];
export const LEVEL_LIST: Level[] = LEVELS.map((l) => l.id);
export const LEVEL_TITLE = Object.fromEntries(LEVELS.map((l) => [l.id, l.title])) as Record<Level, string>;
export const LEVEL_SHORT = Object.fromEntries(LEVELS.map((l) => [l.id, l.short])) as Record<Level, string>;
/** Each level is somewhere further out: the moon, then planets, then the sun and stars. */
export const LEVEL_ICON = Object.fromEntries(LEVELS.map((l) => [l.id, l.icon])) as Record<Level, string>;

/** The levels before kindergarten, named by age. */
export const EARLY_LEVELS: Level[] = ["age3", "age4", "age5"];
/** Kindergarten to 12th grade: the levels public school has standards for. */
export const SCHOOL_LEVELS: Level[] = LEVEL_LIST.filter((l) => l === "k" || /^g\d+$/.test(l));

export const isLevel = (x: unknown): x is Level => typeof x === "string" && (LEVEL_LIST as string[]).includes(x);
export const levelRank = (level: Level): number => LEVEL_LIST.indexOf(level);
/** The level n places along the ladder, kept on it. */
export const levelAt = (rank: number): Level => LEVEL_LIST[Math.max(0, Math.min(LEVEL_LIST.length - 1, rank))];

/** A place on the ladder: a level and a step inside it (0 when the level has none). */
export interface Band { level: Level; step: number }
export const bandKey = (b: Band): string => b.level + ":" + b.step;
/** Sort order along the ladder. */
export const compareBands = (a: Band, b: Band): number => levelRank(a.level) - levelRank(b.level) || a.step - b.step;
/** One number that sorts like compareBands. */
export const bandOrder = (b: Band): number => levelRank(b.level) * 1000 + b.step;

/** The name of a step inside a level, or "" if it has none. */
export function stepTitle(_level: Level, step: number): string {
  return step ? "Step " + step : "";
}
/** "3rd grade", or "3rd grade · Step 2" in a file that uses steps. */
export function bandTitle(b: Band): string {
  const step = stepTitle(b.level, b.step);
  return step ? LEVEL_TITLE[b.level] + " · " + step : LEVEL_TITLE[b.level];
}

/** The age levels by the age they were named for. */
const AGE_LEVEL: Record<number, Level> = { 3: "age3", 4: "age4", 5: "age5" };

/**
 * Where something saved by an older version sits now:
 * - the very first files named a chapter's `stage` as 3, 4 or 5;
 * - the next ones put those under one level, "prek", with the old number as the `step`.
 * Both become the age levels: 3 is Up to 3, 4 is Around 4, 5 is Around 5. A "prek" chapter without
 * one of those steps was the year before kindergarten, so it becomes Around 5. Anything else is not a
 * place that ever existed, and gives null.
 */
export function fromOldStage(stage: unknown): Band | null {
  return typeof stage === "number" && AGE_LEVEL[stage] ? { level: AGE_LEVEL[stage], step: 0 } : null;
}
export function fromPrek(step: unknown): Band {
  return (typeof step === "number" && AGE_LEVEL[step]) ? { level: AGE_LEVEL[step], step: 0 } : { level: "age5", step: 0 };
}

/** About how old a child is at a place on the ladder, for suggestions that need an age. Never used to limit anything. */
export function approxAge(b: Band): number {
  const i = levelRank(b.level);
  if (i <= 2) return i + 3; // Up to 3, Around 4, Around 5
  if (b.level === "undergrad") return 19;
  if (b.level === "grad") return 23;
  if (b.level === "phd") return 26;
  return i + 2; // K is 5, 1st grade 6, ... 12th grade 17
}

// ---- Where a child starts: by real age ----

/** Age in whole months on a day, or null without a usable birthday. */
export function ageInMonths(birthdate: string | undefined, today = M.dateStr()): number | null {
  if (!birthdate) return null;
  const born = M.parseDate(birthdate);
  const now = M.parseDate(today);
  if (Number.isNaN(born.getTime()) || Number.isNaN(now.getTime()) || now < born) return null;
  let months = (now.getFullYear() - born.getFullYear()) * 12 + now.getMonth() - born.getMonth();
  if (now.getDate() < born.getDate()) months--;
  return months;
}

/**
 * The usual starting level for a child, from their real age, not the school-year cutoff: under 4 is
 * Up to 3, 4 is Around 4, 5 is Around 5, 6 is K, 7 is 1st grade, and so on to 12th grade, and never
 * past 12th on age alone. Without a birthday, Up to 3. This is only a first guess: placement checks and
 * what the child masters move it, per subject, and a level never locks a skill.
 */
export function levelForAge(birthdate: string | undefined, today = M.dateStr()): Level {
  const months = ageInMonths(birthdate, today);
  if (months == null) return "age3";
  const years = Math.floor(months / 12);
  if (years < 4) return "age3";
  if (years === 4) return "age4";
  if (years === 5) return "age5";
  return levelAt(levelRank("k") + Math.min(years - 6, 12));
}

/** Where a child usually is, as a band. */
export function positionFor(birthdate: string | undefined, today = M.dateStr()): Band {
  return { level: levelForAge(birthdate, today), step: 0 };
}

// ---- The school calendar: only for the public-school floor ----

/**
 * The school-year cutoff: a child is a kindergartener in the school year in which they turn 5 on or
 * before this date. August 15 is Tennessee's, the later and so stricter of Indiana's (August 1) and
 * Tennessee's: it puts more children a year ahead, so their floor deadlines come a year sooner. It is
 * also the date the school year is taken to start. Month is 1 to 12.
 */
export const SCHOOL_CUTOFF = { month: 8, day: 15 };
/**
 * When a school year is taken to end: June 1. Indiana and Tennessee districts finish between late May
 * and early June, so this is a slightly generous single date for every grade's floor deadline.
 */
export const SCHOOL_YEAR_END = { month: 6, day: 1 };

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, md: { month: number; day: number }) => y + "-" + pad(md.month) + "-" + pad(md.day);

/** The year (of its August start) of the school year a child with this birthday would be in kindergarten. */
export function kindergartenYear(birthdate: string | undefined, cutoff = SCHOOL_CUTOFF): number | null {
  if (!birthdate) return null;
  const born = M.parseDate(birthdate);
  if (Number.isNaN(born.getTime())) return null;
  const late = born.getMonth() + 1 > cutoff.month || (born.getMonth() + 1 === cutoff.month && born.getDate() > cutoff.day);
  return born.getFullYear() + 5 + (late ? 1 : 0);
}

/**
 * The grade a child of this birthday would be in at school on a day: -1 or less is before
 * kindergarten, 0 is kindergarten, 1 is first grade, and so on. Null without a birthday. Homeschooling
 * is by competency, so this is only used for the public-school floor. It never limits what a child can do.
 */
export function gradeFor(birthdate: string | undefined, today = M.dateStr(), cutoff = SCHOOL_CUTOFF): number | null {
  const kYear = kindergartenYear(birthdate, cutoff);
  const now = M.parseDate(today);
  if (kYear == null || Number.isNaN(now.getTime())) return null;
  const after = now.getMonth() + 1 > cutoff.month || (now.getMonth() + 1 === cutoff.month && now.getDate() >= cutoff.day);
  const year = after ? now.getFullYear() : now.getFullYear() - 1; // the year this school year began in
  return year - kYear;
}

/** The level for a school grade: K at 0, then 1st to 12th. Before K is Around 5; never past 12th. */
export function levelForGrade(grade: number): Level {
  return grade < 0 ? "age5" : levelAt(levelRank("k") + Math.min(grade, 12));
}
/** The school grade of a level: 0 for K, 1 to 12, or null for one that is not a school grade. */
export function gradeOfLevel(level: Level): number | null {
  const i = SCHOOL_LEVELS.indexOf(level);
  return i < 0 ? null : i;
}

/** The school year a public-school child of this birthday would spend in a grade (0 is K): from the cutoff to June 1. */
export function gradeYear(birthdate: string | undefined, grade: number, cutoff = SCHOOL_CUTOFF, end = SCHOOL_YEAR_END): { start: string; end: string } | null {
  const kYear = kindergartenYear(birthdate, cutoff);
  if (kYear == null) return null;
  return { start: ymd(kYear + grade, cutoff), end: ymd(kYear + grade + 1, end) };
}
