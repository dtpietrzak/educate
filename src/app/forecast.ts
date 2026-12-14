// When a child is likely to finish each grade: pure estimates from the curriculum, the plan and
// what has been recorded. No DOM, storage or network.
import * as M from "../models.ts";
import { goalOf, hasActivity, places, schoolDays, statusOf, STAGE_LIST, type CourseDoc, type CurriculumDoc, type Kid, type Stage } from "./model.ts";

/** Lessons it takes to learn a skill, assumed until the child's own record says otherwise. */
export const LESSONS_PER_SKILL = 4;
/** How many learned skills the assumption is worth against the record. */
const SKILL_WEIGHT = 5;
/** How many weeks on plan the assumption of keeping to the goal is worth. */
const PACE_WEIGHT = 2;
/** Recent weeks that set the pace. */
const PACE_WINDOW = 8;

/** One grade: everything up to and including a stage. */
export interface GradeForecast {
  stage: Stage;
  done: number;
  total: number;
  /** Weeks from today: 0 is finished, null is never, as the week has no room for it. */
  weeks: number | null;
}

export interface AreaForecast {
  course: CourseDoc;
  /** Lessons expected in a week, at the child's pace. */
  perWeek: number;
  /** Empty for an area that keeps going. */
  grades: GradeForecast[];
}

export interface Forecast {
  areas: AreaForecast[];
  /** Each grade across the areas that have one: it takes as long as its slowest area. */
  grades: (GradeForecast & { slowest: CourseDoc | null })[];
  basis: { lessons: number; learned: number; weeks: number; perSkill: number; pace: number };
}

/** The days each skill had a lesson, up to the day it was learned. */
function lessonsBySkill(kid: Kid): Map<string, number> {
  const days = new Map<string, Set<string>>();
  for (const d of kid.done ?? []) {
    const p = kid.progress[d.skillId];
    if (p?.status === "mastered" && d.date > p.date) continue;
    days.set(d.skillId, (days.get(d.skillId) ?? new Set()).add(d.date));
  }
  return new Map([...days].map(([id, set]) => [id, set.size]));
}

/** How the child has kept to the goal lately: 1 is on it. */
function paceOf(kid: Kid, today: string): { pace: number; weeks: number } {
  const { perDay, daysPerWeek } = goalOf(kid);
  const past = (kid.done ?? []).filter((d) => d.date < today);
  if (!past.length) return { pace: 1, weeks: 0 };
  const day = (date: string) => M.parseDate(date).getTime() / 86400000;
  const first = past.reduce((a, d) => (d.date < a ? d.date : a), past[0].date);
  const weeks = Math.min(PACE_WINDOW, Math.max(0, Math.round(day(today) - day(first))) / 7);
  const from = day(today) - weeks * 7;
  const lately = new Set(past.filter((d) => day(d.date) >= from - 0.5).map((d) => d.skillId + " " + d.date)).size;
  const pace = (PACE_WEIGHT + lately / (perDay * daysPerWeek)) / (PACE_WEIGHT + weeks);
  return { pace: Math.min(2, Math.max(0.1, pace)), weeks };
}

export function forecast(doc: CurriculumDoc, kid: Kid, today = M.dateStr()): Forecast {
  const all = places(doc);
  const had = lessonsBySkill(kid);
  const { pace, weeks } = paceOf(kid, today);

  // Lessons a skill takes: the child's overall record, then leaning to each area's own.
  const record = (courseId: string | null, assumed: number) => {
    let spent = 0, learned = 0;
    for (const p of all) {
      if (courseId && p.course.id !== courseId) continue;
      const n = had.get(p.skill.id) ?? 0;
      if (statusOf(kid, p.skill.id) === "mastered") {
        // Marked without a lesson here: they knew it already, which says nothing about pace.
        if (n) { spent += n; learned++; }
      } else spent += Math.max(0, n - assumed); // Still going after longer than expected.
    }
    return { per: (SKILL_WEIGHT * assumed + spent) / (SKILL_WEIGHT + learned), learned };
  };
  const overall = record(null, LESSONS_PER_SKILL);

  const plans = doc.courses.map((course) => {
    const per = record(course.id, overall.per).per;
    // A skill with no activity yet can't be taught, so it doesn't count.
    const mine = all.filter((p) => p.course.id === course.id && (hasActivity(p) || statusOf(kid, p.skill.id) === "mastered"));
    let total = 0, done = 0, skills = 0;
    const grades: (GradeForecast & { need: number })[] = [];
    for (const stage of course.ongoing ? [] : STAGE_LIST) {
      for (const p of mine.filter((p) => p.stage === stage)) {
        skills++;
        if (statusOf(kid, p.skill.id) === "mastered") { done++; continue; }
        const half = statusOf(kid, p.skill.id) === "practicing" ? per / 2 : 0;
        total += Math.max(1, per - Math.max(had.get(p.skill.id) ?? 0, half));
      }
      if (skills) grades.push({ stage, done, total: skills, need: total, weeks: total ? null : 0 });
    }
    return { course, total, grades, at: 0, perWeek: 0 };
  });

  // Set days give their lessons. What is left of the daily goal is shared by the other areas.
  const { perDay, daysPerWeek } = goalOf(kid);
  const free = schoolDays(daysPerWeek).reduce((n, day) => n + Math.max(0, perDay - doc.courses.filter((c) => c.days?.includes(day)).length), 0);
  for (const plan of plans) {
    const set = plan.course.days?.length;
    if (!set) continue;
    plan.perWeek = set * pace;
    for (const g of plan.grades) g.weeks = g.need / plan.perWeek;
  }

  // As an area finishes, its turns go to the rest.
  const turns = plans.filter((p) => !p.course.days?.length);
  const ongoing = turns.filter((p) => p.course.ongoing).length;
  let now = 0;
  for (let first = true; ; first = false) {
    const open = turns.filter((p) => p.total - p.at > 1e-6);
    const sharing = open.length + ongoing;
    const share = sharing ? Math.min(7, free / sharing) * pace : 0;
    if (first) for (const p of turns) if (p.course.ongoing || open.includes(p)) p.perWeek = share;
    if (!open.length || !share) break;
    const step = Math.min(...open.map((p) => (p.total - p.at) / share));
    for (const p of open) {
      for (const g of p.grades) if (g.need > p.at && g.need <= p.at + share * step + 1e-6) g.weeks = now + (g.need - p.at) / share;
      p.at += share * step;
    }
    now += step;
  }

  const areas = plans.map((p) => ({ course: p.course, perWeek: p.perWeek, grades: p.grades.map(({ need, ...g }) => g) }));
  const grades = STAGE_LIST.flatMap((stage) => {
    // An area with nothing new at this stage holds at its last one.
    const each = areas.flatMap((a) => {
      const g = a.grades.filter((g) => g.stage <= stage).at(-1);
      return g ? [{ course: a.course, ...g }] : [];
    });
    if (!each.length) return [];
    const last = each.reduce((a, b) => ((b.weeks ?? Infinity) > (a.weeks ?? Infinity) ? b : a));
    return [{
      stage,
      done: each.reduce((n, g) => n + g.done, 0),
      total: each.reduce((n, g) => n + g.total, 0),
      weeks: last.weeks,
      slowest: last.weeks === 0 ? null : last.course,
    }];
  });

  return { areas, grades, basis: { lessons: [...had.values()].reduce((a, b) => a + b, 0), learned: overall.learned, weeks, perSkill: overall.per, pace } };
}
