// The local copy of children and curriculums. Storage plug-ins sync it; screens read only this.
import * as M from "../models.ts";
import type { StorageLike } from "../types.ts";
import { migrateStages, parseCurriculum, type Classroom, type CurriculumDoc, type Kid } from "./model.ts";

const DATA = "educate:t1:data";
const KID = "educate:t1:kid";
const AWAY = "educate:t1:away";
const PREFS = "educate:t1:prefs";

export interface Data {
  /** Account this copy belongs to. */
  owner: string;
  curriculums: CurriculumDoc[];
  kids: Kid[];
  classrooms: Classroom[];
  /** Deleted ids and when, so a deletion reaches other devices. */
  deleted: Record<string, string>;
}

export interface Prefs {
  /** Ask for the teacher password when leaving a child's locked screen. */
  requirePasswordToLeaveKid: boolean;
}

export const DEFAULT_PREFS: Prefs = { requirePasswordToLeaveKid: true };

export const emptyData = (owner = ""): Data => ({ owner, curriculums: [], kids: [], classrooms: [], deleted: {} });

/** Both sides' marks are kept; for each skill the latest one wins. */
export function mergeKid(a: Kid, b: Kid): Kid {
  const newer = (b.updatedAt ?? "") >= (a.updatedAt ?? "") ? b : a;
  const log = [...new Map([...a.log, ...b.log].map((e) => [`${e.at}|${e.skillId}|${e.status}`, e])).values()]
    .sort((x, y) => x.at.localeCompare(y.at));
  const progress = { ...(newer === a ? b : a).progress, ...newer.progress };
  for (const e of log) {
    if (e.status === "cleared") delete progress[e.skillId];
    else progress[e.skillId] = { status: e.status, date: M.dateStr(new Date(e.at)) };
  }
  const done = [...new Map([...(a.done ?? []), ...(b.done ?? [])].map((e) => [`${e.at}|${e.skillId}`, e])).values()]
    .sort((x, y) => x.at.localeCompare(y.at));
  return { ...newer, log, progress, done };
}

export function createStore(storage: StorageLike) {
  const data = (): Data => {
    try {
      const raw = storage.getItem(DATA);
      const parsed = raw ? JSON.parse(raw) : null;
      if (!parsed || typeof parsed !== "object") return emptyData();
      const out = { ...emptyData(), ...parsed };
      // Copies saved by older versions name levels by stage (3, 4, 5) or as "prek"; read them as the age levels.
      if (Array.isArray(out.curriculums)) out.curriculums = out.curriculums.map(migrateStages);
      return out;
    } catch { return emptyData(); }
  };
  const write = (d: Data) => storage.setItem(DATA, JSON.stringify(d));
  const now = () => new Date().toISOString();

  const api = {
    data,
    /** Called after a change made here (not by syncing). */
    changed: () => {},
    /** For syncing: replaces the copy without counting as a change. */
    replace: write,

    saveKid(kid: Kid, replace = false): void {
      const d = data();
      const i = d.kids.findIndex((k) => k.id === kid.id);
      const stamped = { ...kid, updatedAt: now() };
      if (i < 0) d.kids.push(stamped); else d.kids[i] = replace ? stamped : mergeKid(d.kids[i], stamped);
      delete d.deleted[kid.id];
      write(d);
      api.changed();
    },

    /** A seed is the built-in copy: it loses to any edited or deleted version elsewhere. */
    saveCurriculum(doc: CurriculumDoc, seed = false): void {
      const d = data();
      const stamped = { ...doc, updatedAt: seed ? new Date(0).toISOString() : now() };
      const i = d.curriculums.findIndex((c) => c.id === doc.id);
      if (i < 0) d.curriculums.push(stamped); else d.curriculums[i] = stamped;
      if (!seed) delete d.deleted[doc.id];
      write(d);
      api.changed();
    },

    saveClassroom(room: Classroom): void {
      const d = data();
      const stamped = { ...room, updatedAt: now() };
      const i = d.classrooms.findIndex((r) => r.id === room.id);
      if (i < 0) d.classrooms.push(stamped); else d.classrooms[i] = stamped;
      delete d.deleted[room.id];
      write(d);
      api.changed();
    },

    deleteKid(id: string): void { remove(id); },
    deleteClassroom(id: string): void { remove(id); },
    deleteCurriculum(id: string): void { remove(id); },

    /** The child whose screen is locked on, if any. Survives reloads. */
    kidMode: () => storage.getItem(KID),
    setKidMode(id: string | null): void {
      if (id) storage.setItem(KID, id); else storage.removeItem(KID);
    },

    /** Teacher preferences for this device only. Missing means the default. */
    prefs(): Prefs {
      try {
        const saved = JSON.parse(storage.getItem(PREFS) ?? "null");
        return { ...DEFAULT_PREFS, ...(saved && typeof saved === "object" ? saved : {}) };
      } catch { return { ...DEFAULT_PREFS }; }
    },
    setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
      storage.setItem(PREFS, JSON.stringify({ ...api.prefs(), [key]: value }));
    },

    /** Children not here on a day, for classroom screens. Kept on this device only. */
    away(date: string): string[] {
      try {
        const raw = storage.getItem(AWAY);
        const saved = raw ? JSON.parse(raw) : null;
        return saved?.date === date && Array.isArray(saved.ids) ? saved.ids : [];
      } catch { return []; }
    },
    setAway(date: string, ids: string[]): void { storage.setItem(AWAY, JSON.stringify({ date, ids })); },

    backup() {
      const { kids, curriculums, classrooms } = data();
      return { format: "educate/backup", specVersion: 1, savedAt: now(), kids, curriculums, classrooms };
    },

    /** Adds or replaces by id; nothing already here is removed. */
    restore(raw: any): { kids: number; curriculums: number } {
      if (raw?.format !== "educate/backup" || !Array.isArray(raw.kids) || !Array.isArray(raw.curriculums)) {
        throw new Error("Not an Educate backup file.");
      }
      const curriculums = raw.curriculums.map(parseCurriculum);
      const kids: Kid[] = raw.kids.filter((k: any) => k && typeof k.id === "string" && typeof k.name === "string")
        .map((k: any) => ({ birthdate: "", avatar: "", color: M.COLORS[4], curriculumId: "", ...k, progress: k.progress ?? {}, log: k.log ?? [] }));
      for (const c of curriculums) api.saveCurriculum(c);
      for (const k of kids) api.saveKid(k, true);
      // Older backups have no classrooms.
      for (const r of raw.classrooms ?? []) {
        if (r && typeof r.id === "string" && typeof r.name === "string" && Array.isArray(r.kidIds)) {
          api.saveClassroom({ curriculumId: "", ...r });
        }
      }
      return { kids: kids.length, curriculums: curriculums.length };
    },
  };

  function remove(id: string): void {
    const d = data();
    d.kids = d.kids.filter((k) => k.id !== id);
    d.curriculums = d.curriculums.filter((c) => c.id !== id);
    d.classrooms = d.classrooms.filter((r) => r.id !== id);
    d.deleted[id] = now();
    write(d);
    api.changed();
  }

  return api;
}

export type Store = ReturnType<typeof createStore>;
