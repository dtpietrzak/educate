// Forecast: when the child in view is likely to finish each grade, and the short form for the editor.
import { h, type Child } from "../ui/dom.ts";
import * as M from "../models.ts";
import { trajectoryChart, weeksChart } from "./charts.ts";
import { forecast, lessonsByWeek, LESSONS_PER_SKILL, trajectory, type GradeForecast } from "./forecast.ts";
import { bandTitle, goalOf, LEVEL_ICON, safeColor, type CourseDoc, type CurriculumDoc, type Kid } from "./model.ts";
import { currentKid, store } from "./ui.ts";
import { floorLine, floorReport, type FloorState } from "./floor.ts";
import { LEVEL_TITLE, SCHOOL_CUTOFF, SCHOOL_YEAR_END } from "./levels.ts";

function dateIn(weeks: number): Date {
  const d = M.parseDate(M.dateStr());
  d.setDate(d.getDate() + Math.round(weeks * 7));
  return d;
}

/** Long ladders stay readable: what is done is folded into one line and only the next few are listed. */
const NEXT_UP = 4;
function ahead<G extends GradeForecast>(list: G[]): { shown: G[]; done: number; more: number } {
  const open = list.filter((g) => g.weeks !== 0);
  return { shown: open.slice(0, NEXT_UP), done: list.length - open.length, more: Math.max(0, open.length - NEXT_UP) };
}
function aheadLine(list: GradeForecast[], icon = false): string {
  const { shown, done, more } = ahead(list);
  return [
    done ? `${done} ${done === 1 ? "level" : "levels"} done ✓` : "",
    ...shown.map((g) => `${icon ? LEVEL_ICON[g.band.level] + " " : ""}${bandTitle(g.band)}: ${when(g)}`),
    more ? `+ ${more} more` : "",
  ].filter(Boolean).join(" · ");
}

function when(g: GradeForecast): string {
  if (g.weeks === 0) return "Done ✓";
  if (g.weeks === null) return "No room in the week";
  if (g.weeks > 52 * 10) return "Over 10 years";
  return dateIn(g.weeks).toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

const aWeek = (n: number) => (n > 0 && n < 0.95 ? "under 1" : String(Math.round(n * 2) / 2)) + " a week";

/** A few lines under an area in the editor, so a change of days shows its effect at once. */
export function areaForecast(doc: CurriculumDoc, course: CourseDoc): Child {
  const kid = currentKid();
  const who: Kid = kid ?? { id: "", name: "", birthdate: "", avatar: "", color: "", curriculumId: doc.id, progress: {}, log: [] };
  const f = forecast(doc, who);
  const area = f.areas.find((a) => a.course.id === course.id)!;
  const line = (list: GradeForecast[]) => aheadLine(list);
  return h("div", { class: "forecast-short" },
    h("p", null, h("b", null, `Forecast ${kid ? "for " + kid.name : "for a child starting today"}`), ` · about ${aWeek(area.perWeek)} here`),
    h("p", null, course.ongoing ? "This area keeps going, so it has no finish date." : area.grades.length ? line(area.grades) : "Add a skill with an activity to see a date."),
    f.grades.length ? h("p", { class: "muted" }, "All areas together: " + line(f.grades)) : null,
  );
}

export function forecastView(): Child[] {
  const kid = currentKid();
  if (!kid) return [h("div", { class: "empty" }, "Add a child under Children to see a forecast.")];
  const doc = store.data().curriculums.find((c) => c.id === kid.curriculumId);
  if (!doc) return [h("div", { class: "empty" }, `${kid.name} has no curriculum. Pick one under Children.`)];

  const f = forecast(doc, kid);
  const { perDay, daysPerWeek } = goalOf(kid);
  const { lessons, learned, weeks, perSkill, pace } = f.basis;
  const early = weeks < 4 || learned < 5;
  const age = (g: GradeForecast) => {
    const years = kid.birthdate && g.weeks && g.weeks <= 52 * 10 ? M.ageDecimal({ birthdate: kid.birthdate }, M.dateStr(dateIn(g.weeks))) : null;
    return years == null ? "" : ` · at age ${Math.floor(years * 2) / 2}`;
  };
  const share = (done: number, total: number) => (total ? (done / total) * 100 : 0);
  /** A rocket part way to where it is going. */
  const flight = (done: number, total: number, to: string) => h("div", { class: "flight", role: "img", "aria-label": `${done} of ${total} skills` },
    h("div", { class: "lane" },
      h("i", { style: `width:${share(done, total)}%` }),
      h("span", { class: "ship", style: `left:${share(done, total)}%` }, "🚀")),
    h("span", { class: "dest" }, to));
  const path = trajectory(doc, kid, f);
  const next = f.grades.find((g) => g.weeks !== 0);
  const gradeRow = (g: GradeForecast & { slowest: CourseDoc | null }) => h("div", { class: "grade" },
    h("div", { class: "grade-h" }, h("b", null, bandTitle(g.band)), h("b", null, when(g))),
    flight(g.done, g.total, LEVEL_ICON[g.band.level]),
    h("div", { class: "muted" }, `${g.done} of ${g.total} skills${age(g)}`, g.slowest ? ` · last to finish: ${g.slowest.title}` : ""),
  );

  return [
    floorCard(doc, kid),
    h("section", { class: "card space" },
      h("h2", null, `🚀 ${kid.name}'s flight plan`),
      next
        ? h("p", { class: "next-stop" }, h("span", { class: "big" }, LEVEL_ICON[next.band.level]),
          h("span", null, h("span", { class: "muted" }, "Next stop"), h("b", null, bandTitle(next.band)), h("span", { class: "muted" }, when(next))))
        : null,
      f.grades.length ? [
        ahead(f.grades).done ? h("p", { class: "muted" }, `${ahead(f.grades).done} ${ahead(f.grades).done === 1 ? "level" : "levels"} done ✓`) : null,
        ahead(f.grades).shown.map(gradeRow),
        ahead(f.grades).more ? h("details", { class: "more-levels" }, h("summary", null, `+ ${ahead(f.grades).more} more levels`),
          f.grades.filter((g) => g.weeks !== 0).slice(NEXT_UP).map(gradeRow)) : null,
      ] : h("p", { class: "muted" }, "No areas here work toward a level."),
    ),
    path.total ? h("section", { class: "card" },
      h("h2", null, "🛰️ Trajectory"),
      h("p", { class: "muted" }, "Skills learned over time"),
      trajectoryChart(path),
    ) : null,
    h("section", { class: "card" },
      h("h2", null, "⛽ Launch log"),
      h("p", { class: "muted" }, "Lessons each week"),
      weeksChart(lessonsByWeek(kid), perDay * daysPerWeek),
    ),
    h("section", { class: "card" },
      h("h2", null, "🪐 By area"),
      f.areas.map((a) => {
        const last = a.grades.at(-1);
        return h("div", { class: "area-row", style: "--area:" + safeColor(a.course.color) },
          h("div", { class: "grade-h" }, h("b", null, `${a.course.icon} ${a.course.title}`), h("span", { class: "muted" }, aWeek(a.perWeek))),
          last ? h("div", { class: "meter", role: "img", "aria-label": `${last.done} of ${last.total} skills` },
            h("div", { class: "lane" }, h("i", { style: `width:${share(last.done, last.total)}%` })),
            h("span", null, `${last.done}/${last.total}`)) : null,
          h("div", { class: "muted" }, a.course.ongoing ? "In orbit: keeps going, with no finish date" : aheadLine(a.grades, true) || "No skills with an activity yet"),
        );
      }),
    ),
    h("p", { class: "muted" }, lessons || weeks
      ? `${early ? "Early estimate" : "Estimate"} from ${lessons} recorded ${lessons === 1 ? "lesson" : "lessons"} and ${learned} ${learned === 1 ? "skill" : "skills"} learned with them: about ${Math.round(perSkill * 10) / 10} lessons a skill, at ${Math.round(pace * 100)}% of the goal.`
      : `Starting estimate: ${LESSONS_PER_SKILL} lessons to learn a skill, and every planned lesson happening.`),
    h("p", { class: "muted" }, `The goal is ${perDay} a day, ${daysPerWeek} days a week (change it under Children). It gets closer to ${kid.name}'s real pace as you record lessons and mark skills "They've got it".`),
  ];
}

const FLOOR_MARK: Record<FloorState, string> = { none: "–", done: "✅", ahead: "🚀", "on-track": "🟢", behind: "⚠️" };
const monthDay = (md: { month: number; day: number }) => new Date(2000, md.month - 1, md.day).toLocaleDateString(undefined, { month: "long", day: "numeric" });

/**
 * The public-school floor: for each subject, whether the child is on pace to know at least what public
 * school expects by the end of the grade a public-school child with their birthday is in. Separate
 * from placement, which follows what the child actually knows.
 */
function floorCard(doc: CurriculumDoc, kid: Kid): HTMLElement {
  const r = floorReport(doc, kid);
  if (!r) return h("section", { class: "card" }, h("h2", null, "🏫 Public-school floor"), h("p", { class: "muted" }, `Add ${kid.name}'s birthday under Children to see the public-school floor.`));
  const deadline = M.parseDate(r.deadline).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  const tracked = r.subjects.filter((s) => s.state !== "none");
  const behind = tracked.filter((s) => s.state === "behind").length;
  return h("section", { class: "card floor" },
    h("h2", null, "🏫 Public-school floor"),
    h("p", null, r.passed
      ? `Public school would have finished 12th grade by ${deadline}.`
      : `By ${deadline}, a public-school child with ${kid.name}'s birthday finishes ${LEVEL_TITLE[r.level]}. The floor is everything through ${LEVEL_TITLE[r.level]}.`),
    tracked.length ? h("p", { class: behind ? "floor-warn" : "muted" }, behind ? `${behind} of ${tracked.length} subjects need a faster pace.` : "Every tracked subject is on pace.")
      : h("p", { class: "muted" }, "No subject has school-level skills (K and up) yet, so there is nothing to track. Rows appear as K and later skills are added."),
    tracked.map((s) => h("div", { class: "floor-row" + (s.state === "behind" ? " behind" : "") },
      h("span", { class: "floor-mark", "aria-hidden": "true" }, FLOOR_MARK[s.state]),
      h("span", null, h("b", null, s.title), s.choices.length ? h("span", { class: "muted" }, " · " + s.choices.join(" · ")) : null, h("span", { class: "muted" }, floorLine(r, s))))),
    h("p", { class: "muted small" }, `Dates use the ${monthDay(SCHOOL_CUTOFF)} kindergarten cutoff (Tennessee's, the stricter of Indiana's and Tennessee's) and a school year ending ${monthDay(SCHOOL_YEAR_END)}. Each skill sits at the earliest grade Indiana or Tennessee asks for it, and only what ${kid.name} follows counts: the curriculum picked for a subject (such as Math (traditional) or Math (integrated)) and one course where there are alternatives, changed under 🧭 Placement. Levels before K aren't part of it. Pace is measured against moving evenly through each school year.`),
  );
}
