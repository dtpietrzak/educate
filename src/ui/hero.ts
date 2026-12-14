// Big visual summaries: the Today sun-arc and the Progress orbit rings.
import { h, s, reducedMotion } from "./dom.ts";

export interface ArcItem {
  title: string;
  color: string;
  minutes: number;
  done: boolean;
  toggle: (e: Event) => void;
}

const CX = 180, CY = 184, R = 150;
let lastFraction = 0;

const at = (f: number) => {
  const a = Math.PI * (1 - f);
  return { x: CX + Math.cos(a) * R, y: CY - Math.sin(a) * R };
};

/** The day as an arc: finishing activities pushes the sun from sunrise to sunset. */
export function sunArc(items: ArcItem[], greeting: string): HTMLElement {
  const total = items.reduce((n, i) => n + i.minutes, 0);
  const doneMin = items.filter((i) => i.done).reduce((n, i) => n + i.minutes, 0);
  const doneCount = items.filter((i) => i.done).length;
  const fraction = total ? doneMin / total : 0;
  const allDone = items.length > 0 && doneCount === items.length;
  const path = `M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`;

  const trail = s("path", { class: "arc-fill", d: path, pathLength: 100, "stroke-dasharray": "100 100" });
  const sun = s("g", { class: "sun-arm" },
    s("circle", { class: "sun-halo", cx: CX - R, cy: CY, r: 23 }),
    s("circle", { class: "sun-core", cx: CX - R, cy: CY, r: 13 }));
  const place = (f: number) => {
    trail.style.strokeDashoffset = String(100 - f * 100);
    sun.style.transform = `rotate(${f * 180}deg)`;
  };

  // The view is rebuilt on every change, so start where we were and glide to the new spot.
  place(reducedMotion() ? fraction : lastFraction);
  requestAnimationFrame(() => requestAnimationFrame(() => place(fraction)));
  lastFraction = fraction;

  const svg = s("svg", { viewBox: "0 0 360 214", "aria-hidden": "true" },
    s("defs", null,
      s("linearGradient", { id: "arcGrad", x1: "0", x2: "1", y1: "0", y2: "0" },
        s("stop", { offset: "0", "stop-color": "#ff7a90" }),
        s("stop", { offset: ".5", "stop-color": "#ffc94d" }),
        s("stop", { offset: "1", "stop-color": "#7b8cff" }))),
    s("path", { class: "arc-track", d: path }),
    trail,
    s("path", { class: "horizon", d: `M 6 ${CY} H 354` }),
    sun);

  // Each activity is a planet resting on the arc, spaced by how long it takes.
  let acc = 0;
  const planets = items.map((item) => {
    const mid = total ? (acc + item.minutes / 2) / total : 0.5;
    acc += item.minutes;
    const p = at(0.04 + mid * 0.92);
    return h("button", {
      class: "planet" + (item.done ? " on" : ""),
      style: `left:${(p.x / 360) * 100}%;top:${(p.y / 214) * 100}%;--c:${item.color}`,
      title: item.title,
      "aria-label": (item.done ? "Mark not done: " : "Mark done: ") + item.title,
      "aria-pressed": String(item.done),
      onclick: item.toggle,
    }, item.done ? "✓" : "");
  });

  return h("section", { class: "hero" + (allDone ? " complete" : "") },
    h("div", { class: "arc" }, svg, items.length <= 12 ? planets : null,
      h("div", { class: "arc-center" },
        h("div", { class: "arc-num" }, items.length ? `${doneCount}/${items.length}` : "–"),
        h("div", { class: "arc-cap" }, items.length ? `${doneMin} of ${total} min` : "a free day"))),
    h("p", { class: "greeting" }, allDone ? "Every last one done. What a day! 🎉" : greeting));
}

export interface Ring { name: string; color: string; mastered: number; practicing: number; total: number }

/** One orbit per subject; the bright sweep is mastered, the faint one is practicing. */
export function orbitRings(rings: Ring[]): HTMLElement {
  const step = Math.min(24, 120 / Math.max(rings.length, 1));
  const width = step * 0.62;
  const circles = rings.flatMap((r, i) => {
    const radius = 140 - i * step;
    const arc = (cls: string, frac: number) => s("circle", {
      class: cls, cx: 150, cy: 150, r: radius, pathLength: 100, stroke: r.color,
      "stroke-width": width, "stroke-dasharray": `${frac * 100} 100`, transform: "rotate(-90 150 150)",
    });
    return [
      s("circle", { class: "ring-track", cx: 150, cy: 150, r: radius, "stroke-width": width }),
      r.mastered + r.practicing ? arc("ring ring-soft", (r.mastered + r.practicing) / r.total) : null,
      r.mastered ? arc("ring", r.mastered / r.total) : null,
    ];
  });
  const total = rings.reduce((n, r) => n + r.total, 0);
  const mastered = rings.reduce((n, r) => n + r.mastered, 0);

  return h("section", { class: "hero orbits" },
    h("div", { class: "orbit-chart" },
      s("svg", { viewBox: "0 0 300 300", role: "img", "aria-label": `${mastered} of ${total} skills mastered` }, circles),
      h("div", { class: "orbit-center" }, h("div", { class: "arc-num" }, mastered), h("div", { class: "arc-cap" }, `of ${total} skills`))),
    h("ul", { class: "legend" }, rings.map((r) =>
      h("li", null, h("i", { style: `background:${r.color}` }), h("span", null, r.name), h("b", null, `${r.mastered}/${r.total}`)))));
}
