// Hand-drawn line icons (24px grid), so the chrome looks the same on every device.
import { s } from "./dom.ts";

const PATHS = {
  today: "M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z M12 2v2.5 M12 19.5V22 M2 12h2.5 M19.5 12H22 M4.9 4.9l1.8 1.8 M17.3 17.3l1.8 1.8 M19.1 4.9l-1.8 1.8 M6.7 17.3l-1.8 1.8",
  plan: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M3 10h18 M8 3v4 M16 3v4 M8 14h.01 M12 14h.01 M16 14h.01 M8 17.5h.01 M12 17.5h.01",
  skills: "M5 19l5-7 5 3 4-10 M5 17.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 0 0 0-3z M10 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 0 0 0-3z M15 13.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 0 0 0-3z M19 3.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 0 0 0-3z",
  journal: "M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M8 3v18 M12 8h4 M12 12h4",
  progress: "M12 3a9 9 0 1 0 9 9 M12 7.5a4.5 4.5 0 1 0 4.5 4.5 M12 12l8-8",
  settings: "M4 6h9 M17 6h3 M4 12h3 M11 12h9 M4 18h11 M19 18h1 M15 4v4 M9 10v4 M17 16v4",
  swap: "M7 4L3 8l4 4 M3 8h14 M17 12l4 4-4 4 M21 16H7",
  sun: "M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.4 1.4 M17.6 17.6L19 19 M19 5l-1.4 1.4 M6.4 17.6L5 19",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
  auto: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M12 3v18 M12 7h5 M12 11h7 M12 15h6",
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName) {
  return s("svg", { class: "ico", viewBox: "0 0 24 24", "aria-hidden": "true" },
    s("path", { d: PATHS[name] }));
}
