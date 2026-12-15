// Subjects: the built-in curriculum is one file per subject (see curriculum/README.md). These are
// the pure rules for joining the files, taking one back out, and swapping one for another.
// No DOM, storage or network.
import { parseCurriculum, places, type CurriculumDoc, type SubjectInfo } from "./model.ts";

/** The usual subjects, in the order they are shown. Any other subject file comes after them, by slug. */
export const SUBJECT_ORDER = ["math", "reading-writing", "science", "social-studies", "art", "music", "pe"] as const;

export function subjectRank(slug: string): number {
  const i = (SUBJECT_ORDER as readonly string[]).indexOf(slug);
  return i < 0 ? SUBJECT_ORDER.length : i;
}

/** Known subjects first, in their order, then the rest by slug. */
export const bySubject = (a: SubjectInfo, b: SubjectInfo): number => subjectRank(a.slug) - subjectRank(b.slug) || a.slug.localeCompare(b.slug);

/** The name to show for a subject slug. */
export function subjectTitle(doc: CurriculumDoc, slug: string): string {
  return doc.subjects?.find((s) => s.slug === slug)?.title
    ?? slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/** Subjects in a curriculum with how many areas and skills each has, in the order they appear. Areas with no subject are left out. */
export function subjectsIn(doc: CurriculumDoc): (SubjectInfo & { areas: number; skills: number })[] {
  const out = new Map<string, SubjectInfo & { areas: number; skills: number }>();
  const placed = places(doc);
  for (const c of doc.courses) {
    if (!c.subject) continue;
    const s = out.get(c.subject) ?? { slug: c.subject, title: subjectTitle(doc, c.subject), areas: 0, skills: 0 };
    s.areas++;
    s.skills += placed.filter((p) => p.course.id === c.id).length;
    out.set(c.subject, s);
  }
  return [...out.values()];
}

/** The subject's name when area number `index` starts a new subject group, or null. */
export function subjectStart(doc: CurriculumDoc, index: number): string | null {
  const c = doc.courses[index];
  if (!c?.subject || doc.courses[index - 1]?.subject === c.subject) return null;
  return subjectTitle(doc, c.subject);
}

const kinds = ["courses", "chapters", "lessons", "skills"] as const;

/** Every problem across a set of subject files: duplicate ids, references that don't resolve, loops. Empty means fine. */
export function checkSubjects(files: CurriculumDoc[]): string[] {
  const problems: string[] = [];
  const slugs = new Map<string, string>();
  const owner = new Map<string, string>();
  for (const f of files) {
    const slug = f.subject?.slug;
    if (!slug) { problems.push(f.id + ': no "subject"'); continue; }
    if (slugs.has(slug)) problems.push('subject "' + slug + '" is in both ' + slugs.get(slug) + " and " + f.id);
    slugs.set(slug, f.id);
    for (const kind of kinds) for (const item of f[kind]) {
      const key = kind + ":" + item.id;
      if (owner.has(key)) problems.push(kind.slice(0, -1) + ' id "' + item.id + '" is in both ' + owner.get(key) + " and " + slug);
      owner.set(key, slug);
    }
    if (places(f).length !== f.skills.length) problems.push(slug + ": some skills are not reachable from an area");
  }
  const skills = new Set(files.flatMap((f) => f.skills.map((s) => s.id)));
  for (const f of files) for (const s of f.skills) for (const r of s.requires) {
    if (!skills.has(r)) problems.push((f.subject?.slug ?? f.id) + ': skill "' + s.id + '" needs "' + r + '", which is in no subject file');
  }
  if (!problems.length) {
    try { parseCurriculum(composeSubjects(files, { id: "check", title: "check", summary: "", license: "" })); }
    catch (e) { problems.push(e instanceof Error ? e.message : String(e)); }
  }
  return problems;
}

/** Joins subject files into one curriculum. Areas are tagged with their subject. Throws if ids clash. */
export function composeSubjects(files: CurriculumDoc[], head: { id: string; title: string; summary: string; license: string }): CurriculumDoc {
  const sorted = files.filter((f) => f.subject).sort((a, b) => bySubject(a.subject!, b.subject!));
  const doc: CurriculumDoc = {
    format: "educate/curriculum", specVersion: 1, ...head,
    subjects: sorted.map((f) => ({ ...f.subject! })),
    courses: [], chapters: [], lessons: [], skills: [],
  };
  const seen = new Set<string>();
  for (const f of sorted) {
    for (const kind of kinds) for (const item of f[kind]) {
      const key = kind + ":" + item.id;
      if (seen.has(key)) throw new Error("Two subject files use the " + kind.slice(0, -1) + ' id "' + item.id + '"');
      seen.add(key);
    }
    doc.courses.push(...f.courses.map((c) => ({ ...c, subject: f.subject!.slug })));
    doc.chapters.push(...f.chapters);
    doc.lessons.push(...f.lessons);
    doc.skills.push(...f.skills);
  }
  // Not reviewed unless every file says it was.
  const gen = sorted.map((f) => f.generated).filter((g) => !!g);
  if (gen.length) doc.generated = { model: gen[0].model, reviewedByHuman: gen.length === sorted.length && gen.every((g) => g.reviewedByHuman) };
  return doc;
}

/** One subject of a joined curriculum as a file of its own. Prerequisites in other subjects stay as they are. */
export function extractSubject(doc: CurriculumDoc, slug: string): CurriculumDoc {
  const courses = doc.courses.filter((c) => c.subject === slug);
  if (!courses.length) throw new Error('No "' + slug + '" subject in this curriculum');
  const chapterIds = new Set(courses.flatMap((c) => c.chapters));
  const chapters = doc.chapters.filter((c) => chapterIds.has(c.id));
  const lessonIds = new Set(chapters.flatMap((c) => c.lessons));
  const lessons = doc.lessons.filter((l) => lessonIds.has(l.id));
  const skillIds = new Set(lessons.flatMap((l) => l.teaches));
  const title = subjectTitle(doc, slug);
  return structuredClone({
    format: doc.format, specVersion: doc.specVersion, id: "educate-" + slug, title, summary: "",
    license: doc.license, subject: { slug, title },
    ...(doc.generated ? { generated: doc.generated } : {}),
    courses: courses.map(({ subject: _, ...c }) => c), chapters, lessons, skills: doc.skills.filter((s) => skillIds.has(s.id)),
  });
}

/**
 * Puts a subject file into a curriculum, replacing that subject's areas if it has them. Progress is
 * kept for any skill that keeps its id. Throws, changing nothing, if the file's ids clash with
 * another subject's.
 */
export function replaceSubject(doc: CurriculumDoc, incoming: CurriculumDoc): void {
  const subject = incoming.subject;
  if (!subject) throw new Error('This file is not a subject file: it has no "subject".');
  const slug = subject.slug;
  const drop = doc.courses.filter((c) => c.subject === slug);
  const chapterIds = new Set(drop.flatMap((c) => c.chapters));
  const lessonIds = new Set(doc.chapters.filter((c) => chapterIds.has(c.id)).flatMap((c) => c.lessons));
  const skillIds = new Set(doc.lessons.filter((l) => lessonIds.has(l.id)).flatMap((l) => l.teaches));

  const keep = {
    courses: doc.courses.filter((c) => !drop.includes(c)),
    chapters: doc.chapters.filter((c) => !chapterIds.has(c.id)),
    lessons: doc.lessons.filter((l) => !lessonIds.has(l.id)),
    skills: doc.skills.filter((s) => !skillIds.has(s.id)),
  };
  for (const kind of kinds) {
    const used = new Set(keep[kind].map((x) => x.id));
    for (const item of incoming[kind]) {
      if (used.has(item.id)) throw new Error('This curriculum already has "' + item.title + '" (id ' + item.id + ") outside the " + subject.title + " subject, so the file can't be added. A curriculum made before subjects existed can't take subject files: add the built-in curriculum again, or import the file as its own curriculum.");
    }
  }

  const fresh = structuredClone(incoming.courses).map((c) => ({ ...c, subject: slug }));
  let at: number;
  if (drop.length) {
    // Where the old one was.
    const first = doc.courses.indexOf(drop[0]);
    at = keep.courses.findIndex((c) => doc.courses.indexOf(c) > first);
  } else {
    // Among the subjects, in the usual order.
    at = keep.courses.findIndex((c) => !!c.subject && bySubject({ slug: c.subject, title: "" }, { slug, title: "" }) > 0);
  }
  keep.courses.splice(at < 0 ? keep.courses.length : at, 0, ...fresh);
  doc.courses = keep.courses;
  doc.chapters = [...keep.chapters, ...structuredClone(incoming.chapters)];
  doc.lessons = [...keep.lessons, ...structuredClone(incoming.lessons)];
  doc.skills = [...keep.skills, ...structuredClone(incoming.skills)];
  doc.subjects = [...(doc.subjects ?? []).filter((s) => s.slug !== slug), { slug, title: subject.title }].sort(bySubject);
  // Anything not reviewed by a person keeps the banner.
  if (incoming.generated && !incoming.generated.reviewedByHuman) doc.generated = { model: doc.generated?.model ?? incoming.generated.model, reviewedByHuman: false };
}
