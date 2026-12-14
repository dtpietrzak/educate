// Two-way merge between the local copy and a plug-in's database, one document per child or curriculum.
import { canonicalJson } from "../models.ts";
import { parseCurriculum, type CurriculumDoc, type Kid } from "./model.ts";
import { mergeKid, type Data, type Store } from "./store.ts";
import type { Remote } from "./backends/types.ts";

const safe = (id: string) => id.replace(/[^\w-]/g, "_");
type Stamped = CurriculumDoc & { updatedAt?: string };

function toDocs(d: Data): Map<string, unknown> {
  return new Map<string, unknown>([
    ...d.kids.map((k) => ["kid-" + safe(k.id), k] as const),
    ...d.curriculums.map((c) => ["cur-" + safe(c.id), c] as const),
    ...Object.entries(d.deleted).map(([id, at]) => ["gone-" + safe(id), { id, at }] as const),
  ]);
}

export function merge(local: Data, remote: { key: string; json: string }[]): Data {
  const kids = new Map(local.kids.map((k) => [k.id, k]));
  const curriculums = new Map<string, Stamped>(local.curriculums.map((c) => [c.id, c]));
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
      } else if (key.startsWith("gone-") && typeof value.id === "string" && typeof value.at === "string") {
        if (!deleted[value.id] || value.at > deleted[value.id]) deleted[value.id] = value.at;
      }
    } catch { /* leave a damaged document alone */ }
  }

  // Whichever happened last, the edit or the deletion, wins.
  const alive = (item: { id: string; updatedAt?: string }) => !deleted[item.id] || (item.updatedAt ?? "") > deleted[item.id];
  return { owner: local.owner, kids: [...kids.values()].filter(alive), curriculums: [...curriculums.values()].filter(alive), deleted };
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
    if (old === undefined || canonicalJson(JSON.parse(old)) !== json) await remote.put(key, json);
  }
  return changed;
}
