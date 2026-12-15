// Loads curriculum/<subject>/*.json the way the app does at build time. Import first in any test that uses the built-in curriculum.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { setBuiltinSubjects } from "../src/app/builtin.ts";

const dir = new URL("../curriculum/", import.meta.url);
/** Each file as "subject/name.json". */
export const curriculumFiles = readdirSync(dir).filter((d) => statSync(new URL(d, dir)).isDirectory()).sort()
  .flatMap((d) => readdirSync(new URL(d + "/", dir)).filter((f) => f.endsWith(".json")).sort().map((f) => d + "/" + f));
export const rawSubjects: unknown[] = curriculumFiles.map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
setBuiltinSubjects(rawSubjects);
