// The built-in curriculum: the files in curriculum/, one per subject, joined into one curriculum.
// Drafted by AI and not reviewed by an educator: each file says so, and the app shows it.
// The files are loaded by builtin-files.ts (the app) or test/setup.ts (tests).
import { parseCurriculum, type CurriculumDoc } from "./model.ts";
import { checkSubjects, composeSubjects } from "./subjects.ts";

/** The id the joined curriculum has always had. Saved children and classrooms point at it. */
export const PREK_ID = "educate-prek";

let joined: CurriculumDoc | null = null;
let files: CurriculumDoc[] = [];

/** Hand over the parsed contents of curriculum/*.json. A file that can't be read is skipped, with a warning. */
export function setBuiltinSubjects(raw: unknown[]): void {
  files = [];
  for (const r of raw) {
    try { files.push(parseCurriculum(r)); } catch (e) { console.error("Skipping a curriculum file:", e); }
  }
  for (const problem of checkSubjects(files)) console.warn("Curriculum files:", problem);
  joined = composeSubjects(files, {
    id: PREK_ID,
    title: "Educate (ages 3 to 5 so far)",
    summary: "From the first days of preschool to ready for kindergarten. Every activity is done together with an adult.",
    license: files[0]?.license ?? "CC-BY-4.0",
  });
}

/** The subject files, as loaded. */
export function builtinSubjects(): CurriculumDoc[] {
  if (!joined) throw new Error("The curriculum files are not loaded");
  return structuredClone(files);
}

/** A fresh copy of the built-in curriculum. */
export function preK(): CurriculumDoc {
  if (!joined) throw new Error("The curriculum files are not loaded");
  return structuredClone(joined);
}
