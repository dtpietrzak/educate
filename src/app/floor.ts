// The public-school floor: is a child on pace to know, by the time a public-school child with the
// same birthday would finish each grade, at least what that grade asks? Pure: no DOM, storage or network.
//
// Placement follows the child's real age and what they master; this is the separate check that no
// subject falls below public school. Dates come from the school calendar: kindergarten in the school
// year a child turns 5 by the cutoff (August 15, Tennessee's, the stricter of Indiana's and
// Tennessee's), and each school year ending June 1 (SCHOOL_YEAR_END in levels.ts).
//
// Floor skills: every skill on a grade's level counts as that grade's floor, and the floor for a grade
// includes all the grades before it from K. The levels before K (Up to 3, Around 4, Around 5) are not
// part of the floor. Skills sit at the earliest grade Indiana or Tennessee asks for them (the
// "standards" on each skill name where from).
//
// Only what the child follows counts: the curriculum chosen for the subject (Math (traditional) or
// Math (integrated)), and of alternatives such as the 4th-year course, the one picked or else the one
// with most learned. So a split never asks for both sides.
import * as M from "../models.ts";
import { gradeOfLevel, gradeYear, LEVEL_TITLE, SCHOOL_LEVELS, type Level } from "./levels.ts";
import { choiceGroups, chosenCourse, curriculumFor, statusOf, type CurriculumDoc, type Kid } from "./model.ts";
import { subjectPlaces, subjectsOf } from "./placement.ts";

export type FloorState = "none" | "done" | "ahead" | "on-track" | "behind";

export interface SubjectFloor {
  key: string;
  /** The subject, or the curriculum followed in it when it has several, such as "Math (traditional)". */
  title: string;
  /** For each group of alternatives in the floor so far, the area that counts, such as "4th-year course: Precalculus". */
  choices: string[];
  /** Floor skills up to and including the deadline's grade, and how many are mastered. */
  total: number;
  done: number;
  left: number;
  /** Where an even pace through each school year would have them by today. */
  expected: number;
  state: FloorState;
  /** Skills behind or ahead of that even pace (whole skills, 0 when on track). */
  behindBy: number;
  aheadBy: number;
  /** Skills a week from now to the deadline to finish the floor. */
  perWeek: number;
}

export interface FloorReport {
  /** The grade whose end is the next deadline: 0 is K, 1 to 12. */
  grade: number;
  level: Level;
  /** When public school would finish that grade (the deadline), and when it starts. */
  start: string;
  deadline: string;
  /** The deadline has passed for 12th grade too. */
  passed: boolean;
  daysLeft: number;
  weeksLeft: number;
  monthsLeft: number;
  subjects: SubjectFloor[];
}

const DAY = 86400000;
const days = (a: string, b: string) => Math.round((M.parseDate(b).getTime() - M.parseDate(a).getTime()) / DAY);

/** The floor for a child on a day, or null without a birthday. */
export function floorReport(doc: CurriculumDoc, kid: Kid, today = M.dateStr()): FloorReport | null {
  if (!kid.birthdate || !gradeYear(kid.birthdate, 0)) return null;
  // The next grade that public school would finish on or after today, and never past 12th.
  let grade = 0;
  while (grade < 12 && gradeYear(kid.birthdate, grade)!.end < today) grade++;
  const year = gradeYear(kid.birthdate, grade)!;
  const passed = year.end < today;
  const daysLeft = Math.max(0, days(today, year.end));
  const level = SCHOOL_LEVELS[grade];
  // How far through the deadline's school year today is: 0 before it starts, 1 at its end.
  const through = Math.min(1, Math.max(0, days(year.start, today) / Math.max(1, days(year.start, year.end))));

  const groups = choiceGroups(doc, kid);
  const subjects = subjectsOf(doc).map((s): SubjectFloor => {
    const floor = subjectPlaces(doc, s.key, kid).filter((p) => { const g = gradeOfLevel(p.level); return g != null && g <= grade; });
    const before = floor.filter((p) => gradeOfLevel(p.level)! < grade).length;
    const now = floor.length - before;
    const total = floor.length;
    const done = floor.filter((p) => statusOf(kid, p.skill.id) === "mastered").length;
    const left = total - done;
    const expected = before + now * through;
    const behindBy = Math.max(0, Math.ceil(expected - done - 1e-9));
    const aheadBy = Math.max(0, Math.floor(done - expected + 1e-9));
    const state: FloorState = !total ? "none" : !left ? "done" : behindBy > 0 ? "behind" : aheadBy > 0 ? "ahead" : "on-track";
    const choices = groups.filter((g) => g.subject === s.key).map((g) => ({ g, c: chosenCourse(doc, kid, g) }))
      .filter(({ c }) => floor.some((p) => p.course.id === c.id)).map(({ g, c }) => g.title + ": " + c.title);
    return { key: s.key, title: curriculumFor(doc, kid, s.key)?.title ?? s.title, choices, total, done, left, expected, state, behindBy, aheadBy, perWeek: left / Math.max(1, daysLeft) * 7 };
  });
  return { grade, level, start: year.start, deadline: year.end, passed, daysLeft, weeksLeft: daysLeft / 7, monthsLeft: daysLeft / 30.44, subjects };
}

const pace = (n: number) => (n > 0 && n < 0.95 ? "under 1 skill a week" : "about " + Math.round(n * 2) / 2 + " skills a week");
const plural = (n: number, one: string, many = one + "s") => n + " " + (n === 1 ? one : many);

/** One line for a subject, such as "Behind by 4 skills · 5 months left · about 1.5 skills a week". */
export function floorLine(r: FloorReport, s: SubjectFloor): string {
  const time = r.passed ? "the " + LEVEL_TITLE[r.level] + " deadline has passed" : r.monthsLeft >= 1 ? plural(Math.round(r.monthsLeft), "month") + " left" : plural(r.daysLeft, "day") + " left";
  switch (s.state) {
    case "none": return "No school-level skills (K and up) in this subject yet, so nothing to track.";
    case "done": return "All " + plural(s.total, "floor skill") + " through " + LEVEL_TITLE[r.level] + " learned ✓";
    case "behind": return "Behind by " + plural(s.behindBy, "skill") + " · " + time + " · " + pace(s.perWeek) + " to finish " + plural(s.left, "skill");
    case "ahead": return "Ahead by " + plural(s.aheadBy, "skill") + " · " + s.done + " of " + s.total + " learned · " + time;
    default: return "On track · " + s.done + " of " + s.total + " learned · " + time + " · " + pace(s.perWeek);
  }
}
