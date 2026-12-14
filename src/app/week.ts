// The teacher's week, Sunday to Saturday: a row, or a column on small screens. Pick a day to see its lessons.
import { h, type Child } from "../ui/dom.ts";
import * as M from "../models.ts";
import { choices, progressToGoal, safeColor, weekPlan, type CurriculumDoc, type Kid, type PlanDay, type SkillPlace } from "./model.ts";
import { openSkill } from "./curriculum.ts";
import { currentKid, state, store } from "./ui.ts";
import { navigate } from "./router.ts";

const dayText = (date: string, options: Intl.DateTimeFormatOptions) => M.parseDate(date).toLocaleDateString(undefined, options);

const chips = (docId: string, kidId: string, list: SkillPlace[]) =>
  h("div", { class: "choose" }, list.map((p) => h("button", { class: "chip", title: p.course.title, onclick: () => openSkill(docId, p.skill.id, kidId) }, `${p.skill.icon} ${p.skill.title}`)));

const row = (docId: string, kidId: string, p: SkillPlace | null, done: boolean) => p
  ? h("button", { class: "today-row", style: "--area:" + safeColor(p.course.color), onclick: () => openSkill(docId, p.skill.id, kidId) },
      h("span", { class: "skill-icon" }, p.skill.icon),
      h("span", { class: "grow" }, h("b", null, p.skill.title), h("span", { class: "muted" }, `${p.course.icon} ${p.course.title}`)),
      h("span", { "aria-label": done ? "Done" : "To do" }, done ? "✅" : "›"))
  : h("div", { class: "muted" }, "✅ A removed activity");

/** A day's two lists: what has to be done, and what the child can choose from. */
export function dayLessons(docId: string, kid: { id: string; name: string }, d: PlanDay): Child[] {
  return [
    d.must.length ? [h("h3", { class: "today-h" }, "Must do"), d.must.map((p) => row(docId, kid.id, p, false))] : null,
    d.pick ? [
      h("h3", { class: "today-h" }, `${kid.name} can choose ${d.pick}`),
      chips(docId, kid.id, d.options),
    ] : null,
  ];
}

/** Today's assigned lessons, done or not, then whatever else there is to do. */
export function todayLessons(doc: CurriculumDoc, kid: Kid): Child[] {
  const today = M.dateStr();
  const d = weekPlan(doc, kid, today).find((day) => day.date === today)!;
  const taken = new Set([...d.planned, ...d.done].map((p) => p?.skill.id));
  const more = choices(doc, kid, today).filter((p) => !taken.has(p.skill.id));
  return [
    d.done.length || d.planned.length ? [
      h("h3", { class: "today-h" }, "Today's lessons"),
      d.done.map((p) => row(doc.id, kid.id, p, true)),
      d.planned.map((p) => row(doc.id, kid.id, p, false)),
    ] : null,
    more.length ? [h("h3", { class: "today-h" }, "Do more"), chips(doc.id, kid.id, more)] : null,
  ];
}

export function weekView(): Child[] {
  const { curriculums } = store.data();
  const kid = currentKid();
  if (!kid) return [h("div", { class: "empty" }, "Add a child under Children to see their week.")];
  const doc = curriculums.find((c) => c.id === kid.curriculumId);
  if (!doc) return [h("div", { class: "empty" }, `${kid.name} has no curriculum. Pick one under Children.`)];

  const today = M.dateStr();
  const goal = progressToGoal(kid, today);
  const week = weekPlan(doc, kid, today);
  const picked = state.weekDay;
  const open = week.find((d) => d.date === picked);

  const subject = (p: SkillPlace | null, kind: "did" | "must" | "maybe") =>
    h("span", { class: "lesson " + kind, style: "--area:" + safeColor(p?.course.color) }, (kind === "did" ? "✓ " : "") + (p?.course.title ?? "Removed"));

  const cell = (d: PlanDay) => h("button", {
    class: "day" + (d.date === today ? " now" : "") + (d.date === picked ? " on" : ""),
    "aria-pressed": String(d.date === picked),
    onclick: () => {
      const next = picked === d.date ? undefined : d.date;
      navigate({ screen: "week", ...(state.trackKidId ? { kidId: state.trackKidId } : {}), ...(next ? { day: next } : {}) }, { scroll: false });
    },
  },
    h("span", { class: "day-h" },
      h("b", null, dayText(d.date, { weekday: "short" })),
      h("span", { class: "muted" }, String(M.parseDate(d.date).getDate())),
      d.done.length >= goal.perDay ? h("span", null, "⭐") : null),
    d.done.map((p) => subject(p, "did")),
    d.must.map((p) => subject(p, "must")),
    d.pick ? [h("span", { class: "muted choose-count" }, `Choose ${d.pick}`), d.options.map((p) => subject(p, "maybe"))] : null);

  const details = (d: PlanDay) => h("section", { class: "card details" },
    h("h2", null, dayText(d.date, { weekday: "long", month: "short", day: "numeric" })),
    d.done.length ? [h("h3", { class: "today-h" }, "Done"), d.done.map((p) => row(doc.id, kid.id, p, true))] : null,
    dayLessons(doc.id, kid, d),
    d.done.length || d.must.length || d.pick ? null : h("div", { class: "muted" }, d.date < today ? "Nothing recorded" : "No lessons planned"));

  return [
    h("p", { class: "muted" }, `${goal.days} of ${goal.daysPerWeek} days this week`),
    // The details follow their day in a column; in a row the styles move them underneath.
    h("div", { class: "week" }, week.map((d) => [cell(d), d === open ? details(d) : null])),
    open ? null : h("p", { class: "muted" }, "Pick a day to see its lessons."),
    h("p", { class: "muted" }, "Give an area lesson days in the Editor to make it a must. Activities on later days may change as your child progresses."),
  ];
}
