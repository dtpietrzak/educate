// The living sky behind the app. Its colors follow the learner's real local time,
// and every sealed accomplishment becomes a permanent star in it.
import { reducedMotion } from "./dom.ts";

export type SkyMode = "auto" | "day" | "night";
export type SkyPhase = "dawn" | "day" | "dusk" | "night";

export interface EarnedStar { seed: string; color: string }

const MODE_KEY = "educate:v2:sky";
const TAU = Math.PI * 2;

let canvas: HTMLCanvasElement;
let g: CanvasRenderingContext2D;
let w = 0, ht = 0;
let phase: SkyPhase = "day";
let earned: EarnedStar[] = [];
let px = 0, py = 0; // eased pointer parallax, -1..1
let tx = 0, ty = 0;
let shooting: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
let last = 0;

// Deterministic pseudo-random so stars stay put between visits.
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (str: string): number => [...str].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261);

const rnd = seeded(7);
const field = Array.from({ length: 170 }, () => ({ x: rnd(), y: rnd(), r: 0.4 + rnd() * 1.3, z: 0.3 + rnd() * 0.7, t: rnd() * TAU }));
const clouds = Array.from({ length: 7 }, () => ({ x: rnd(), y: 0.06 + rnd() * 0.8, s: 0.6 + rnd() * 0.9, v: 0.002 + rnd() * 0.004 }));

export function skyMode(): SkyMode {
  const m = localStorage.getItem(MODE_KEY);
  return m === "day" || m === "night" ? m : "auto";
}

function phaseNow(): SkyPhase {
  const mode = skyMode();
  if (mode !== "auto") return mode;
  const hr = new Date().getHours();
  if (hr >= 5 && hr < 8) return "dawn";
  if (hr >= 8 && hr < 17) return "day";
  if (hr >= 17 && hr < 20) return "dusk";
  return "night";
}

export function refreshPhase(): void {
  phase = phaseNow();
  const root = document.documentElement;
  root.dataset.phase = phase;
  root.dataset.theme = phase === "day" || phase === "dawn" ? "light" : "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute("content", { dawn: "#ffd9c7", day: "#bfe3ff", dusk: "#3b2a63", night: "#0b1030" }[phase]);
  if (g && reducedMotion()) draw(0);
}

export function cycleSkyMode(): SkyMode {
  const next: SkyMode = skyMode() === "auto" ? "day" : skyMode() === "day" ? "night" : "auto";
  localStorage.setItem(MODE_KEY, next);
  refreshPhase();
  return next;
}

export function setEarnedStars(stars: EarnedStar[]): void {
  earned = stars;
  if (g && reducedMotion()) draw(0);
}

function sparkle(x: number, y: number, r: number): void {
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fill();
}

function ribbon(t: number, baseY: number, color: string, amp: number, speed: number): void {
  const grad = g.createLinearGradient(0, baseY - 120, 0, baseY + 150);
  grad.addColorStop(0, "transparent");
  grad.addColorStop(0.45, color);
  grad.addColorStop(1, "transparent");
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(-20, ht);
  for (let x = -20; x <= w + 40; x += 30) {
    g.lineTo(x, baseY + Math.sin(x * 0.006 + t * speed) * amp + Math.sin(x * 0.013 - t * speed * 1.7) * amp * 0.5 - 100);
  }
  for (let x = w + 40; x >= -20; x -= 30) {
    g.lineTo(x, baseY + Math.sin(x * 0.005 - t * speed) * amp + 120);
  }
  g.fill();
}

function draw(t: number): void {
  g.clearRect(0, 0, w, ht);
  px += (tx - px) * 0.05;
  py += (ty - py) * 0.05;
  const dark = phase === "night" || phase === "dusk";

  if (dark) {
    g.globalCompositeOperation = "lighter";
    ribbon(t, ht * 0.24, "rgba(60,230,190,0.11)", 46, 0.22);
    ribbon(t, ht * 0.38, "rgba(140,100,255,0.12)", 62, 0.16);
    ribbon(t, ht * 0.16, "rgba(255,110,190,0.06)", 34, 0.3);
    g.globalCompositeOperation = "source-over";
    for (const s of field) {
      const tw = 0.55 + 0.45 * Math.sin(t * 1.4 + s.t);
      g.globalAlpha = (phase === "dusk" ? 0.55 : 0.9) * tw * s.z;
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(s.x * w + px * 14 * s.z, s.y * ht + py * 10 * s.z, s.r, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  } else {
    for (const c of clouds) {
      const x = (((c.x + t * c.v) % 1.3) - 0.15) * w + px * 18 * c.s;
      const y = c.y * ht + py * 8;
      const r = 54 * c.s;
      g.fillStyle = "rgba(255,255,255,0.55)";
      g.beginPath();
      g.ellipse(x, y, r * 1.7, r * 0.5, 0, 0, TAU);
      g.arc(x - r * 0.5, y - r * 0.2, r * 0.55, 0, TAU);
      g.arc(x + r * 0.35, y - r * 0.35, r * 0.7, 0, TAU);
      g.fill();
    }
  }

  // Stars the learner has earned.
  for (const e of earned) {
    const r = seeded(hash(e.seed));
    // Keep them mostly in the side margins and upper sky, where content doesn't cover them.
    const side = r() < 0.5;
    const x = (side ? r() * 0.18 : 0.82 + r() * 0.18) * w + px * 24;
    const y = (0.04 + r() * 0.82) * ht + py * 16;
    const size = 7 + r() * 5 + Math.sin(t * 1.6 + r() * TAU) * 1.5;
    g.save();
    g.shadowColor = e.color;
    g.shadowBlur = 18;
    g.fillStyle = e.color;
    sparkle(x, y, size);
    g.fillStyle = "#fff";
    sparkle(x, y, size * 0.45);
    g.restore();
  }

  if (dark && shooting) {
    const s = shooting;
    const grad = g.createLinearGradient(s.x, s.y, s.x - s.vx * 9, s.y - s.vy * 9);
    grad.addColorStop(0, `rgba(255,255,255,${s.life})`);
    grad.addColorStop(1, "transparent");
    g.strokeStyle = grad;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(s.x, s.y);
    g.lineTo(s.x - s.vx * 9, s.y - s.vy * 9);
    g.stroke();
    s.x += s.vx;
    s.y += s.vy;
    s.life -= 0.025;
    if (s.life <= 0) shooting = null;
  }
}

export function startShootingStar(): void {
  if (reducedMotion()) return;
  shooting = { x: Math.random() * w * 0.6, y: Math.random() * ht * 0.3, vx: 11, vy: 4.5, life: 1 };
}

export function initSky(): void {
  canvas = document.createElement("canvas");
  canvas.id = "sky";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  g = canvas.getContext("2d")!;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nw = window.innerWidth;
    const nh = window.innerHeight;
    // Setting canvas.width/height wipes the canvas, even when the size is unchanged.
    // iOS fires resize events during scroll rubberbanding, and the sky only redraws
    // about 30 times a second, so a needless reset left the clouds blank on every
    // other frame (visible flickering). Skip resets that change nothing.
    if (nw === w && nh === ht && canvas.width === Math.round(nw * dpr) && canvas.height === Math.round(nh * dpr)) return;
    w = nw;
    ht = nh;
    canvas.width = w * dpr;
    canvas.height = ht * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Repaint right away so a real resize never shows an empty sky for a frame.
    draw(performance.now() / 1000);
  };
  refreshPhase();
  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", (e) => {
    if (w <= 0 || ht <= 0) return;
    tx = (e.clientX / w) * 2 - 1;
    ty = (e.clientY / ht) * 2 - 1;
  }, { passive: true });
  setInterval(refreshPhase, 5 * 60_000);

  if (reducedMotion()) return;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if (document.hidden || now - last < 32) return; // ~30fps is plenty for a sky
    last = now;
    if (!shooting && Math.random() < 0.003) startShootingStar();
    draw(now / 1000);
  };
  requestAnimationFrame(loop);
}
