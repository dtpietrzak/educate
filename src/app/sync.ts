// Two-way merge between the local copy and a plug-in's database, one document per child, curriculum or classroom.
import { canonicalJson } from "../models.ts";
import { parseCurriculum, type Classroom, type CurriculumDoc, type Kid } from "./model.ts";
import { emptyData, mergeKid, type Data, type Store } from "./store.ts";
import type { Remote } from "./backends/types.ts";

const safe = (id: string) => id.replace(/[^\w-]/g, "_");
type Stamped = CurriculumDoc & { updatedAt?: string };

function toDocs(d: Data): Map<string, unknown> {
  return new Map<string, unknown>([
    ...d.kids.map((k) => ["kid-" + safe(k.id), k] as const),
    ...d.curriculums.map((c) => ["cur-" + safe(c.id), c] as const),
    ...d.classrooms.map((r) => ["room-" + safe(r.id), r] as const),
    ...Object.entries(d.deleted).map(([id, at]) => ["gone-" + safe(id), { id, at }] as const),
  ]);
}

export function merge(local: Data, remote: { key: string; json: string }[]): Data {
  const kids = new Map(local.kids.map((k) => [k.id, k]));
  const curriculums = new Map<string, Stamped>(local.curriculums.map((c) => [c.id, c]));
  const classrooms = new Map(local.classrooms.map((r) => [r.id, r]));
  const deleted = { ...local.deleted };

  for (const { key, json } of remote) {
    try {
      const value = JSON.parse(json);
      if (key.startsWith("kid-") && typeof value.id === "string" && Array.isArray(value.log)) {
        const mine = kids.get(value.id);
        kids.set(value.id, mine ? mergeKid(value as Kid, mine) : value);
      } else if (key.startsWith("cur-")) {
        const theirs = parseCurriculum(value) as Stamped;
        const mine = curriculums.get(theirs.id);
        if (!mine || (theirs.updatedAt ?? "") > (mine.updatedAt ?? "")) curriculums.set(theirs.id, theirs);
      } else if (key.startsWith("room-") && typeof value.id === "string" && Array.isArray(value.kidIds)) {
        const mine = classrooms.get(value.id);
        if (!mine || (value.updatedAt ?? "") > (mine.updatedAt ?? "")) classrooms.set(value.id, value as Classroom);
      } else if (key.startsWith("gone-") && typeof value.id === "string" && typeof value.at === "string") {
        if (!deleted[value.id] || value.at > deleted[value.id]) deleted[value.id] = value.at;
      }
    } catch { /* leave a damaged document alone */ }
  }

  // Whichever happened last, the edit or the deletion, wins.
  const alive = (item: { id: string; updatedAt?: string }) => !deleted[item.id] || (item.updatedAt ?? "") > deleted[item.id];
  return { owner: local.owner, kids: [...kids.values()].filter(alive), curriculums: [...curriculums.values()].filter(alive), classrooms: [...classrooms.values()].filter(alive), deleted };
}

/** Returns whether the local copy changed. */
export async function sync(store: Store, remote: Remote): Promise<boolean> {
  const docs = await remote.list();
  const before = store.data();
  const merged = merge(before, docs);
  const changed = canonicalJson(merged) !== canonicalJson(before);
  if (changed) store.replace(merged);

  const theirs = new Map(docs.map((d) => [d.key, d.json]));
  for (const [key, value] of toDocs(merged)) {
    const json = canonicalJson(value);
    const old = theirs.get(key);
    let same = false;
    if (old !== undefined) {
      try { same = canonicalJson(JSON.parse(old)) === json; } catch { /* damaged remote doc: repair by overwriting */ }
    }
    if (!same) await remote.put(key, json);
  }
  return changed;
}

/**
 * After joining a shared space: take what is there, add what only this device has, and sync.
 * Where both have the same thing, such as an edited built-in curriculum, the shared one is kept.
 */
export async function adopt(store: Store, remote: Remote, owner: string): Promise<void> {
  const shared = merge(emptyData(owner), await remote.list());
  const mine = store.data();
  const add = <T extends { id: string }>(theirs: T[], own: T[]) =>
    [...theirs, ...own.filter((x) => !shared.deleted[x.id] && !theirs.some((y) => y.id === x.id))];
  store.replace({
    ...shared,
    kids: add(shared.kids, mine.kids),
    curriculums: add(shared.curriculums, mine.curriculums),
    classrooms: add(shared.classrooms, mine.classrooms),
  });
  await sync(store, remote);
}
