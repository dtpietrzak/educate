// The forecast's charts. SVG draws the shapes and stretches to fit; text stays in HTML so it
// never stretches or shrinks. Each chart has its numbers in a table underneath.
import { h, s } from "../ui/dom.ts";
import * as M from "../models.ts";
import type { Point } from "./forecast.ts";
import { STAGE_PLANET, STAGE_TITLE, type Stage } from "./model.ts";

const dayIn = (weeks: number): Date => {
  const d = M.parseDate(M.dateStr());
  d.setDate(d.getDate() + Math.round(weeks * 7));
  return d;
};
const monthOf = (weeks: number) => dayIn(weeks).toLocaleDateString(undefined, { month: "short", year: "numeric" });
const shortDay = (date: string) => M.parseDate(date).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function numbers(heads: [string, string], rows: [string, string | number][]): HTMLElement {
  return h("details", { class: "numbers" }, h("summary", null, "Show the numbers"),
    h("table", null,
      h("thead", null, h("tr", null, heads.map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", null, rows.map(([a, b]) => h("tr", null, h("td", null, a), h("td", null, b))))));
}

/** Skills learned over time: solid so far, dashed as forecast, with a planet at each grade. */
export function trajectoryChart(data: { past: Point[]; ahead: Point[]; milestones: (Point & { stage: Stage })[]; total: number; done: number }): HTMLElement {
  const { past, ahead, milestones, total, done } = data;
  const from = past[0].week;
  const to = Math.max(ahead.at(-1)!.week, from + 4);
  const x = (week: number) => ((week - from) / (to - from)) * 100;
  const y = (skills: number) => 100 - (skills / Math.max(1, total)) * 100;
  const line = (points: Point[]) => points.map((p, i) => `${i ? "L" : "M"} ${x(p.week)} ${y(p.skills)}`).join(" ");
  const all = [...past, ...ahead.slice(1)];

  // Between two points the past holds still and the forecast climbs.
  const valueAt = (week: number) => {
    const i = all.findIndex((p) => p.week >= week);
    if (i <= 0) return all.at(i)!.skills;
    const a = all[i - 1], b = all[i];
    return week <= 0 ? a.skills : a.skills + ((b.skills - a.skills) * (week - a.week)) / (b.week - a.week || 1);
  };

  const rest = `Today: ${done} of ${total} skills. Point at the chart to look ahead.`;
  const readout = h("p", { class: "muted readout" }, rest);
  const hair = h("i", { class: "hair", hidden: true });
  const at = (week: number, skills: number) => `left:${x(week)}%;top:${y(skills)}%`;
  const point = (e: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    const week = from + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (to - from);
    hair.hidden = false;
    hair.style.left = x(week) + "%";
    readout.textContent = `${monthOf(week)}: ${Math.round(valueAt(week))} of ${total} skills${week > 0 ? " (forecast)" : ""}`;
  };

  const plot = h("div", { class: "plot", onpointermove: point, onpointerdown: point, onpointerleave: () => { hair.hidden = true; readout.textContent = rest; } },
    s("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" },
      s("path", { class: "grid", d: "M 0 0 H 100 M 0 50 H 100 M 0 100 H 100" }),
      s("path", { class: "wash", d: `${line(all)} L ${x(all.at(-1)!.week)} 100 L ${x(from)} 100 Z` }),
      s("path", { class: "flown", d: line(past) }),
      s("path", { class: "planned", d: line(ahead) })),
    hair,
    milestones.map((m) => h("span", { class: "mark-planet", style: at(m.week, m.skills), title: `${STAGE_TITLE[m.stage]}: ${monthOf(m.week)}` }, STAGE_PLANET[m.stage])),
    h("span", { class: "mark-rocket", style: at(0, done), title: "Today" }, "🚀"),
  );

  return h("figure", { class: "chart", role: "group", "aria-label": `Skills learned over time. ${done} of ${total} today.` },
    h("div", { class: "frame" },
      h("div", { class: "y-axis", "aria-hidden": "true" }, h("span", null, total), h("span", null, Math.round(total / 2)), h("span", null, "0")),
      plot),
    h("div", { class: "x-axis", "aria-hidden": "true" },
      h("span", null, from < 0 ? monthOf(from) : "Today"), h("span", null, monthOf(to))),
    h("div", { class: "keys" },
      h("span", null, h("i", { class: "key flown" }), "Flown so far"),
      h("span", null, h("i", { class: "key planned" }), "Forecast"),
      milestones.map((m) => h("span", null, `${STAGE_PLANET[m.stage]} ${STAGE_TITLE[m.stage]}`))),
    readout,
    numbers(["When", "Skills learned"], [
      ["Today", `${done} of ${total}`],
      ...milestones.map((m): [string, string] => [`${monthOf(m.week)} · ${STAGE_TITLE[m.stage]}`, `${Math.round(m.skills)} of ${total}`]),
    ]),
  );
}

/** Lessons in each recent week, against the weekly goal. */
export function weeksChart(weeks: { from: string; lessons: number }[], goal: number): HTMLElement {
  const top = Math.max(goal, ...weeks.map((w) => w.lessons)) * 1.15;
  const height = (n: number) => (n / top) * 100;
  const name = (i: number) => (i === weeks.length - 1 ? "This week" : "Week of " + shortDay(weeks[i].from));
  return h("figure", { class: "chart", role: "group", "aria-label": `Lessons in each of the last ${weeks.length} weeks. The goal is ${goal} a week.` },
    h("div", { class: "columns" },
      weeks.map((w, i) => h("div", { class: "column" + (i === weeks.length - 1 ? " now" : ""), title: `${name(i)}: ${w.lessons} of ${goal} lessons` },
        h("b", { style: `bottom:${height(w.lessons)}%` }, w.lessons || ""),
        h("i", { style: `height:${height(w.lessons)}%` }))),
      h("div", { class: "goal", style: `bottom:${height(goal)}%` }, h("span", null, `Goal ${goal}`))),
    h("div", { class: "x-axis", "aria-hidden": "true" }, h("span", null, shortDay(weeks[0].from)), h("span", null, "This week")),
    numbers(["Week", "Lessons"], weeks.map((w, i) => [name(i), w.lessons])),
  );
}
