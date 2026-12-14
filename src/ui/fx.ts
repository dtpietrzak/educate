// Celebration particles, plus the pointer tracking behind the glow and squish.
import { reducedMotion } from "./dom.ts";

interface Spark { x: number; y: number; vx: number; vy: number; life: number; size: number; color: string; spin: number }

const HUES = ["#ffd166", "#ff7a90", "#7be0c3", "#8fb8ff", "#c79bff"];
let canvas: HTMLCanvasElement | null = null;
let sparks: Spark[] = [];
let running = false;

function frame(): void {
  const c = canvas!;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, c.width, c.height);
  sparks = sparks.filter((p) => p.life > 0);
  for (const p of sparks) {
    p.vy += 0.16;
    p.vx *= 0.985;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= 0.016;
    const r = p.size * Math.max(0, p.life) * (0.7 + 0.3 * Math.sin((p.spin += 0.3)));
    g.globalAlpha = Math.min(1, p.life * 1.6);
    g.fillStyle = p.color;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + p.spin * 0.1;
      const rad = i % 2 ? r * 0.4 : r;
      g.lineTo(p.x + Math.cos(a) * rad, p.y + Math.sin(a) * rad);
    }
    g.fill();
  }
  if (sparks.length) requestAnimationFrame(frame);
  else { running = false; canvas!.remove(); canvas = null; }
}

export function burst(x: number, y: number, count = 36, color?: string): void {
  if (reducedMotion()) return;
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.id = "fx";
    canvas.setAttribute("aria-hidden", "true");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    document.body.append(canvas);
  }
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 2 + Math.random() * 7;
    sparks.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3,
      life: 0.7 + Math.random() * 0.5, size: 4 + Math.random() * 7,
      color: color && i % 2 ? color : HUES[i % HUES.length], spin: Math.random() * 6,
    });
  }
  if (!running) { running = true; requestAnimationFrame(frame); }
}

export function fireworks(): void {
  const w = window.innerWidth, ht = window.innerHeight;
  [[0.5, 0.35], [0.22, 0.28], [0.78, 0.3], [0.35, 0.5], [0.68, 0.48]]
    .forEach(([fx, fy], i) => setTimeout(() => burst(w * fx, ht * fy, 60), i * 180));
}

const SURFACES = ".card, .person-card, .provider-opt, .stat, .legend, .tree-node, .banner";
const SQUISHY = "button, " + SURFACES;
const FIELDS = "input, select, textarea, label";

/** Tells CSS where the pointer is on whatever it is over, for the glow and the hover lean. */
function initLean(): void {
  const touched = new Set<HTMLElement>();
  const release = (keep: Set<HTMLElement>) => {
    for (const el of touched) {
      if (keep.has(el)) continue;
      el.style.removeProperty("--px");
      el.style.removeProperty("--py");
      touched.delete(el);
    }
  };
  const track = (e: PointerEvent) => {
    // The innermost control and every surface around it all respond.
    const hit = new Set<HTMLElement>();
    let el = (e.target as Element | null)?.closest<HTMLElement>(SQUISHY);
    while (el) {
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      el.style.setProperty("--mx", `${x}px`);
      el.style.setProperty("--my", `${y}px`);
      if (!reducedMotion() && r.width > 0 && r.height > 0) {
        const unit = (v: number) => Math.max(-1, Math.min(1, v * 2 - 1)).toFixed(3);
        el.style.setProperty("--px", unit(x / r.width));
        el.style.setProperty("--py", unit(y / r.height));
        hit.add(el);
        touched.add(el);
      }
      el = el.parentElement?.closest<HTMLElement>(SQUISHY);
    }
    release(hit);
  };
  const none = new Set<HTMLElement>();
  document.addEventListener("pointermove", track, { passive: true });
  // A finger doesn't hover, so let go when it lifts.
  document.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") release(none); }, { passive: true });
  document.addEventListener("pointercancel", () => release(none), { passive: true });
  document.documentElement.addEventListener("pointerleave", () => release(none));
}

interface Press { el: HTMLElement; box: DOMRect; pose: string; rest: string; held: Animation }

// After a rebuild, "the same thing" is in the same place at the same width. Labels and
// classes change with state, and a card can grow or shrink, so none of those are compared.
const samePlace = (a: DOMRect, b: DOMRect) => [a.x - b.x, a.y - b.y, a.width - b.width].every((d) => Math.abs(d) < 6);

/** What was pressed, then every card and panel around it. */
function chain(from: Element | null | undefined): HTMLElement[] {
  const found: HTMLElement[] = [];
  let el = from?.closest<HTMLElement>(SQUISHY);
  while (el) {
    found.push(el);
    el = el.parentElement?.closest<HTMLElement>(SURFACES);
  }
  return found;
}

/** The pressed pose: the spot under the pointer dips away, the rest follows. */
function poses(el: HTMLElement, x: number, y: number): { pose: string; rest: string } {
  const r = el.getBoundingClientRect();
  const big = !el.matches("button") || el.matches(SURFACES);
  const side = (v: number) => Math.max(-1, Math.min(1, v * 2 - 1));
  // Tilt by a few pixels of depth, so small and wide things feel equally soft.
  const angle = (length: number) => Math.min(9, (Math.atan((big ? 3 : 2.5) / (length / 2)) * 180) / Math.PI);
  const rx = r.height > 0 ? -side((y - r.top) / r.height) * angle(r.height) : 0;
  const ry = r.width > 0 ? side((x - r.left) / r.width) * angle(r.width) : 0;
  const lens = `perspective(${big ? 1100 : 500}px)`;
  return {
    pose: `${lens} rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${big ? 0.996 : 0.975})`,
    rest: `${lens} rotateX(0deg) rotateY(0deg) scale(1)`,
  };
}

// composite "add" layers the squish on top of whatever transform already positions the element.
function spring(el: HTMLElement, pose: string, rest: string): void {
  el.animate([{ transform: pose }, { transform: rest }],
    { duration: 460, easing: "cubic-bezier(.34, 1.9, .64, 1)", composite: "add" });
}

function initPress(): void {
  let presses: Press[] = [];
  let x = 0, y = 0;
  const cancelAll = () => {
    for (const p of presses) p.held.cancel();
    presses = [];
  };
  document.addEventListener("pointerdown", (e) => {
    const target = e.target as Element | null;
    if (reducedMotion() || e.button !== 0 || !target?.closest || target.closest(FIELDS)) return;
    cancelAll();
    x = e.clientX;
    y = e.clientY;
    presses = chain(target).filter((el) => !el.matches(":disabled")).map((el) => {
      const { pose, rest } = poses(el, x, y);
      const held = el.animate([{ transform: rest }, { transform: pose }],
        { duration: 90, easing: "ease-out", fill: "forwards", composite: "add" });
      return { el, box: el.getBoundingClientRect(), pose, rest, held };
    });
  }, { passive: true });
  window.addEventListener("blur", cancelAll);

  const release = () => {
    const let_go = presses;
    if (!let_go.length) return;
    presses = [];
    // Wait for the click to do its work: it often rebuilds the view under the pointer.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const now = chain(document.elementFromPoint(x, y));
      for (const p of let_go) {
        p.held.cancel();
        const el = p.el.isConnected ? p.el : now.find((n) => samePlace(n.getBoundingClientRect(), p.box));
        if (el) spring(el, p.pose, p.rest);
      }
    }));
  };
  document.addEventListener("pointerup", release, { passive: true });
  document.addEventListener("pointercancel", release, { passive: true });
}

export function initSquish(): void {
  initLean();
  initPress();
}
