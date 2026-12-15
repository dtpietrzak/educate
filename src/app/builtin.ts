// The built-in curriculum: the files in curriculum/<subject>/, joined into one curriculum. A subject
// has one file (default.json), or several curricula and the parts they share (math: traditional.json,
// integrated.json and shared.json); see bundleSubjects in subjects.ts and curriculum/README.md.
// Drafted by AI and not reviewed by an educator: each file says so, and the app shows it.
// The files are loaded by builtin-files.ts (the app) or test/setup.ts (tests).
import { parseCurriculum, type CurriculumDoc } from "./model.ts";
import { bundleSubjects, checkSubjects, composeSubjects } from "./subjects.ts";

/** The id the joined curriculum has always had. Saved children and classrooms point at it. */
export const PREK_ID = "educate-prek";

let joined: CurriculumDoc | null = null;
let files: CurriculumDoc[] = [];

/** Hand over the parsed contents of curriculum/<subject>/*.json. A file that can't be read is skipped, with a warning. */
export function setBuiltinSubjects(raw: unknown[]): void {
  const parsed: CurriculumDoc[] = [];
  for (const r of raw) {
    try { parsed.push(parseCurriculum(r)); } catch (e) { console.error("Skipping a curriculum file:", e); }
  }
  files = bundleSubjects(parsed);
  for (const problem of checkSubjects(files)) console.warn("Curriculum files:", problem);
  joined = composeSubjects(files, {
    id: PREK_ID,
    title: "Educate (activities for ages 3 to 5 so far)",
    summary: "From the first days of preschool on. Activities so far run to ready for kindergarten, done together with an adult; math maps every skill through 12th grade, with activities to come.",
    license: files[0]?.license ?? "CC-BY-4.0",
  });
}

/** The subjects, each as one subject file (a subject's curricula and shared parts joined). */
export function builtinSubjects(): CurriculumDoc[] {
  if (!joined) throw new Error("The curriculum files are not loaded");
  return structuredClone(files);
}

/** A fresh copy of the built-in curriculum. */
export function preK(): CurriculumDoc {
  if (!joined) throw new Error("The curriculum files are not loaded");
  return structuredClone(joined);
}
