// Clean-URL History API router: pure parse/format functions plus browser navigation helpers.
import { isLevel, type Level } from "./levels.ts";

export type Route =
  | { screen: "kids"; kidId?: string; skillId?: string; docId?: string }
  | { screen: "week"; kidId?: string; day?: string; skillId?: string; docId?: string }
  | { screen: "trees"; kidId?: string; areaId?: string; level?: Level; skillId?: string; docId?: string }
  | { screen: "forecast"; kidId?: string }
  | { screen: "editor"; kidId?: string; curriculumId?: string; areaId?: string; skillId?: string; docId?: string }
  | { screen: "settings" }
  | { screen: "classroom"; roomId: string }
  | { screen: "kid"; kidId: string; skillId?: string }
  | { screen: "storage"; mode: "choose" | "custom" | "setup" | "connect" };

export interface NavOptions {
  replace?: boolean;
  /** Scroll to top on path change. Defaults to true when the pathname changes, false otherwise. */
  scroll?: boolean;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function decode(segment: string): string {
  try { return decodeURIComponent(segment); } catch { return segment; }
}

/**
 * A level id such as "age4" or "g3". Older links still open: the first named levels by age (3, 4 or 5),
 * which are now Up to 3, Around 4 and Around 5, and the next had one "prek" level, now Up to 3.
 */
function parseLevel(raw: string | undefined): Level | undefined {
  if (raw === "3" || raw === "4" || raw === "5") return ("age" + raw) as Level;
  if (raw === "prek") return "age3";
  return isLevel(raw) ? raw : undefined;
}

function nonEmpty(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/** Parses a pathname and optional query string into a canonical Route. Unknown paths fall back to "kids". */
export function parseRoute(pathname: string, search = ""): Route {
  const segs = pathname.split("/").filter(Boolean).map(decode);
  const q = new URLSearchParams(search);
  const kidId = nonEmpty(q.get("kid"));
  const skillId = nonEmpty(q.get("skill"));
  const docId = skillId ? nonEmpty(q.get("doc")) : undefined;
  const head = segs[0] ?? "";

  switch (head) {
    case "":
    case "kids":
      return { screen: "kids", ...(kidId ? { kidId } : {}), ...(skillId ? { skillId } : {}), ...(docId ? { docId } : {}) };
    case "week": {
      const rawDay = nonEmpty(q.get("day"));
      const day = rawDay && DATE_RE.test(rawDay) ? rawDay : undefined;
      return { screen: "week", ...(kidId ? { kidId } : {}), ...(day ? { day } : {}), ...(skillId ? { skillId } : {}), ...(docId ? { docId } : {}) };
    }
    case "trees": {
      const areaId = segs[1];
      const level = areaId ? parseLevel(segs[2]) : undefined;
      return {
        screen: "trees",
        ...(kidId ? { kidId } : {}),
        ...(areaId ? { areaId } : {}),
        ...(level ? { level } : {}),
        ...(skillId ? { skillId } : {}),
        ...(docId ? { docId } : {}),
      };
    }
    case "forecast":
      return { screen: "forecast", ...(kidId ? { kidId } : {}) };
    case "editor": {
      const curriculumId = segs[1];
      const areaId = curriculumId ? segs[2] : undefined;
      return {
        screen: "editor",
        ...(kidId ? { kidId } : {}),
        ...(curriculumId ? { curriculumId } : {}),
        ...(areaId ? { areaId } : {}),
        ...(skillId ? { skillId } : {}),
        ...(docId ? { docId } : {}),
      };
    }
    case "settings":
      return { screen: "settings" };
    case "classroom":
      return segs[1] ? { screen: "classroom", roomId: segs[1] } : { screen: "kids" };
    case "kid": {
      if (!segs[1]) return { screen: "kids" };
      const lessonSkillId = segs[2] === "lesson" && segs[3] ? segs[3] : undefined;
      return { screen: "kid", kidId: segs[1], ...(lessonSkillId ? { skillId: lessonSkillId } : {}) };
    }
    case "storage": {
      const mode = segs[1] === "custom" ? "custom" : segs[1] === "setup" ? "setup" : segs[1] === "connect" ? "connect" : "choose";
      return { screen: "storage", mode };
    }
    default:
      return { screen: "kids" };
  }
}

/** Formats a Route into a clean path + query URL. */
export function formatRoute(route: Route): string {
  const q = new URLSearchParams();
  let path = "/kids";

  switch (route.screen) {
    case "kids":
      path = "/kids";
      if (route.kidId) q.set("kid", route.kidId);
      if (route.skillId) q.set("skill", route.skillId);
      if (route.skillId && route.docId) q.set("doc", route.docId);
      break;
    case "week":
      path = "/week";
      if (route.kidId) q.set("kid", route.kidId);
      if (route.day && DATE_RE.test(route.day)) q.set("day", route.day);
      if (route.skillId) q.set("skill", route.skillId);
      if (route.skillId && route.docId) q.set("doc", route.docId);
      break;
    case "trees":
      path = "/trees";
      if (route.areaId) {
        path += "/" + encodeURIComponent(route.areaId);
        if (route.level) path += "/" + route.level;
      }
      if (route.kidId) q.set("kid", route.kidId);
      if (route.skillId) q.set("skill", route.skillId);
      if (route.skillId && route.docId) q.set("doc", route.docId);
      break;
    case "forecast":
      path = "/forecast";
      if (route.kidId) q.set("kid", route.kidId);
      break;
    case "editor":
      path = "/editor";
      if (route.curriculumId) {
        path += "/" + encodeURIComponent(route.curriculumId);
        if (route.areaId) path += "/" + encodeURIComponent(route.areaId);
      }
      if (route.kidId) q.set("kid", route.kidId);
      if (route.skillId) q.set("skill", route.skillId);
      if (route.skillId && route.docId) q.set("doc", route.docId);
      break;
    case "settings":
      path = "/settings";
      break;
    case "classroom":
      path = "/classroom/" + encodeURIComponent(route.roomId);
      break;
    case "kid":
      path = "/kid/" + encodeURIComponent(route.kidId) + (route.skillId ? "/lesson/" + encodeURIComponent(route.skillId) : "");
      break;
    case "storage":
      path = route.mode === "custom" ? "/storage/custom" : route.mode === "setup" ? "/storage/setup" : route.mode === "connect" ? "/storage/connect" : "/storage";
      break;
  }

  const qs = q.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Returns a copy of a route with its skill modal query params updated or cleared. */
export function withSkill(route: Route, skillId?: string, docId?: string, kidId?: string): Route {
  if (route.screen !== "kids" && route.screen !== "week" && route.screen !== "trees" && route.screen !== "editor") {
    return route;
  }
  const next: any = { ...route };
  if (skillId) {
    next.skillId = skillId;
    if (docId) next.docId = docId; else delete next.docId;
    if (kidId && route.screen === "kids") next.kidId = kidId;
  } else {
    delete next.skillId;
    delete next.docId;
    if (route.screen === "kids") delete next.kidId;
  }
  return next;
}

export function isTeacherRoute(route: Route): boolean {
  return route.screen !== "kid" && route.screen !== "storage";
}

export function routeTitle(route: Route, labels: { room?: string; kid?: string } = {}): string {
  switch (route.screen) {
    case "kids": return "Children · Educate";
    case "week": return "Week · Educate";
    case "trees": return "Trees · Educate";
    case "forecast": return "Forecast · Educate";
    case "editor": return "Editor · Educate";
    case "settings": return "Settings · Educate";
    case "classroom": return labels.room ? `${labels.room} · Educate` : "Classroom · Educate";
    case "kid": return labels.kid ? `${labels.kid} · Educate` : "Educate";
    case "storage": return route.mode === "custom" ? "Add storage · Educate" : route.mode === "connect" ? "Connect device · Educate" : "Storage · Educate";
  }
}

// ---- Browser integration ----

type Listener = (route: Route, info: { fromPop: boolean; pathChanged: boolean }) => void;

let listener: Listener | null = null;
let initialized = false;
let lastPath = "";

export function currentRoute(): Route {
  return parseRoute(location.pathname, location.search);
}

export const href = formatRoute;

export function navigate(route: Route, opts: NavOptions = {}): void {
  const url = formatRoute(route);
  const current = location.pathname + location.search;
  const nextPath = url.split("?")[0];
  const pathChanged = nextPath !== location.pathname;
  if (url !== current) {
    if (opts.replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
  }
  lastPath = location.pathname;
  const parsed = parseRoute(nextPath, url.includes("?") ? url.slice(url.indexOf("?")) : "");
  listener?.(parsed, { fromPop: false, pathChanged });
  if (opts.scroll ?? pathChanged) window.scrollTo(0, 0);
}

/** Click handler for <a> links: intercepts plain left-clicks for SPA routing while preserving new-tab/copy-link behavior. */
export function linkClick(route: Route, opts: NavOptions = {}): (e: MouseEvent) => void {
  return (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(route, opts);
  };
}

export function initRouter(onChange: Listener): void {
  listener = onChange;
  lastPath = location.pathname;
  if (initialized) return;
  initialized = true;
  window.addEventListener("popstate", () => {
    const pathChanged = location.pathname !== lastPath;
    lastPath = location.pathname;
    listener?.(currentRoute(), { fromPop: true, pathChanged });
    if (pathChanged) window.scrollTo(0, 0);
  });
}
