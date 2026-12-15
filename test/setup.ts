// Loads curriculum/*.json the way the app does at build time. Import first in any test that uses the built-in curriculum.
import { readdirSync, readFileSync } from "node:fs";
import { setBuiltinSubjects } from "../src/app/builtin.ts";

const dir = new URL("../curriculum/", import.meta.url);
export const curriculumFiles = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
export const rawSubjects: unknown[] = curriculumFiles.map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
setBuiltinSubjects(rawSubjects);
