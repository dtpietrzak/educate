// A subject's skill graph drawn as a constellation you climb: roots at the bottom,
// advanced skills higher in the sky. Stars are real buttons; only the lines are SVG.
import { h, s } from "./dom.ts";
import type { SkillNode } from "../types.ts";

export type StarState = "sealed" | "mastered" | "practicing" | "ready" | "locked";

export const STAR_LABEL: Record<StarState, string> = {
  sealed: "Sealed", mastered: "Mastered", practicing: "Practicing", ready: "Ready", locked: "Locked",
};
const GLYPH: Record<StarState, string> = { sealed: "★", mastered: "★", practicing: "◐", ready: "✦", locked: "·" };

export interface StarInfo { node: SkillNode; state: StarState; dim: boolean }

const CELL = 124, ROW = 138, PAD_TOP = 46;

export function constellation(
  stars: StarInfo[],
  depth: Map<string, number>,
  color: string,
  key: string,
  onOpen: (node: SkillNode) => void,
): HTMLElement {
  const rows: StarInfo[][] = [];
  for (const star of stars) (rows[depth.get(star.node.id) || 0] ||= []).push(star);
  const filled = rows.filter(Boolean);
  const width = Math.max(3, ...filled.map((r) => r.length)) * CELL;
  const height = PAD_TOP + filled.length * ROW;
  const pos = new Map<string, { x: number; y: number }>();

  filled.forEach((row, i) => {
    // Sit each star near the average of its parents, then spread out any that collide.
    const want = (st: StarInfo) => {
      const xs = st.node.prerequisites.map((p) => pos.get(p)?.x).filter((x): x is number => x != null);
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : width / 2;
    };
    const order = row.map((st) => ({ st, x: want(st) })).sort((a, b) => a.x - b.x);
    for (let k = 1; k < order.length; k++) order[k].x = Math.max(order[k].x, order[k - 1].x + CELL);
    // Re-centre the pushed row on where it wanted to be, and keep it on the canvas.
    const drift = order.reduce((n, o) => n + o.x - want(o.st), 0) / order.length;
    const lo = CELL / 2 - order[0].x;
    const hi = width - CELL / 2 - order[order.length - 1].x;
    const shift = Math.min(Math.max(-drift, lo), hi);
    const y = height - ROW * i - ROW + 34;
    order.forEach((o, k) => pos.set(o.st.node.id, { x: o.x + shift, y: y + (k % 2) * 16 }));
  });

  const lit = new Set(stars.filter((x) => x.state === "mastered" || x.state === "sealed").map((x) => x.node.id));
  const edges = stars.flatMap((st) => st.node.prerequisites.map((pid) => {
    const a = pos.get(pid), b = pos.get(st.node.id);
    if (!a || !b) return null;
    const my = (a.y + b.y) / 2;
    return s("path", {
      class: "edge" + (lit.has(pid) ? " lit" : "") + (st.dim ? " dim" : ""),
      d: `M ${a.x} ${a.y} C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`,
    });
  }));

  const buttons = stars.map((st, i) => {
    const p = pos.get(st.node.id)!;
    return h("button", {
      class: `star ${st.state}` + (st.dim ? " dim" : ""),
      style: `left:${p.x}px;top:${p.y}px;--i:${i}`,
      "aria-label": `${st.node.title} — ${STAR_LABEL[st.state]}`,
      "data-node": st.node.id,
      onclick: () => onOpen(st.node),
    },
      h("span", { class: "star-orb", "aria-hidden": "true" }, GLYPH[st.state]),
      h("span", { class: "star-name" }, st.node.title));
  });

  const sky = h("div", { class: "const-inner", style: `width:${width}px;height:${height}px` },
    s("svg", { width, height, "aria-hidden": "true" }, edges), buttons);
  const frame = h("div", { class: "constellation", style: `--c:${color}`, role: "group", "aria-label": "Skill constellation", "data-of": key }, sky);

  // Open on the frontier: what is being practiced or ready next, else the roots.
  const frontier = stars.find((x) => !x.dim && x.state === "practicing")
    || stars.find((x) => !x.dim && x.state === "ready")
    || stars.find((x) => !x.dim) || stars[0];
  const target = frontier && pos.get(frontier.node.id);
  requestAnimationFrame(() => {
    if (!target) return;
    frame.scrollLeft = target.x + sky.offsetLeft - frame.clientWidth / 2;
    frame.scrollTop = target.y - frame.clientHeight * 0.55;
  });
  return frame;
}
