import { readFileSync, readdirSync, statSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { curriculumFiles, rawSubjects } from "./setup.ts";
import { builtinSubjects, preK, PREK_ID, setBuiltinSubjects } from "../src/app/builtin.ts";
import { bundleSubjects, bySubject, checkSubjects, composeSubjects, extractSubject, replaceSubject, subjectsIn, SUBJECT_ORDER } from "../src/app/subjects.ts";
import { choices, mark, parseCurriculum, places, type CurriculumDoc, type Kid } from "../src/app/model.ts";

/** How many skills the built-in curriculum had before it was split into subject files. */
const SKILLS_BEFORE_SPLIT = 102;
/** The math skills from kindergarten to 12th grade (structure only, no activities yet), added after. */
const MATH_SCHOOL_SKILLS = 341;
const TOTAL = SKILLS_BEFORE_SPLIT + MATH_SCHOOL_SKILLS;
const MATH_FILES = ["math/integrated.json", "math/shared.json", "math/traditional.json"];
const MATH_TITLES: Record<string, string> = { "math/integrated.json": "Math (integrated)", "math/shared.json": "Math: shared parts", "math/traditional.json": "Math (traditional)" };

const NAMES: Record<string, string> = {
  "math": "Math", "reading-writing": "Reading & writing", "science": "Science", "social-studies": "Social studies", "art": "Art", "music": "Music", "pe": "PE",
};
/** Each file as it is in curriculum/<subject>/. */
const rawFiles = (): CurriculumDoc[] => rawSubjects.map((r) => parseCurriculum(structuredClone(r)));
/** One per subject: a subject's curricula and shared parts joined, as the app loads them. */
const files = (): CurriculumDoc[] => bundleSubjects(rawFiles());
const legacy = JSON.parse(readFileSync(new URL("./fixtures/prek-legacy.json", import.meta.url), "utf8")) as {
  courses: string[];
  skills: { id: string; title: string; icon: string; requires: string[]; lessonId: string; chapterId: string; stage: number; course: string; blocks: unknown[] }[];
};
const kid = (): Kid => ({ id: "k", name: "Test", birthdate: "2023-06-01", avatar: "", color: "#000000", curriculumId: PREK_ID, progress: {}, log: [] });

test("every subject file is a valid standalone curriculum", () => {
  assert.deepEqual(curriculumFiles, [...SUBJECT_ORDER].flatMap((s) => (s === "math" ? MATH_FILES : [s + "/default.json"])).sort());
  for (const [i, f] of rawFiles().entries()) {
    const slug = curriculumFiles[i].split("/")[0];
    assert.equal(f.subject?.slug, slug, curriculumFiles[i] + ": subject.slug matches the folder name");
    assert.equal(f.subject?.title, NAMES[slug]);
    assert.equal(f.title, MATH_TITLES[curriculumFiles[i]] ?? NAMES[slug]);
    assert.ok(f.summary.trim(), curriculumFiles[i] + " has a short description");
    assert.equal(f.generated?.reviewedByHuman, false, slug + " keeps the not-reviewed note");
    assert.equal(places(f).length, f.skills.length, slug + ": every skill is in an area");
    // A file survives export and import unchanged.
    assert.deepEqual(parseCurriculum(JSON.parse(JSON.stringify(f))), f);
  }
});

test("no duplicate ids, and every prerequisite resolves across the files", () => {
  const all = files();
  assert.deepEqual(checkSubjects(all), []);
  for (const kind of ["courses", "chapters", "lessons", "skills"] as const) {
    const ids = all.flatMap((f) => f[kind].map((x) => x.id));
    assert.equal(new Set(ids).size, ids.length, "duplicate " + kind);
  }
  const skills = new Set(all.flatMap((f) => f.skills.map((s) => s.id)));
  for (const f of all) for (const s of f.skills) for (const r of s.requires) assert.ok(skills.has(r), s.id + " needs missing " + r);
  // The check itself catches both kinds of mistake.
  const broken = files();
  broken[0].skills[0].requires.push("nowhere");
  assert.match(checkSubjects(broken).join("\n"), /nowhere/);
  const twice = files();
  twice[1].skills[0].id = twice[0].skills[0].id;
  assert.match(checkSubjects(twice).join("\n"), /is in both/);
});

test("prerequisites can point into another subject file", () => {
  const all = files();
  const home = (id: string) => all.find((f) => f.skills.some((s) => s.id === id))!.subject!.slug;
  const cross = all.flatMap((f) => f.skills.flatMap((s) => s.requires.filter((r) => home(r) !== f.subject!.slug).map((r) => [s.id, r])));
  assert.deepEqual(cross.sort(), [["prek-create-perform", "prek-create-role"], ["prek-self-contact", "prek-world-home"]].sort());
  // On its own, a file treats a skill from a file that is missing as not in the way.
  const social = all.find((f) => f.subject!.slug === "social-studies")!;
  const k = kid();
  for (const s of social.skills) if (s.id.startsWith("prek-self-") && s.id !== "prek-self-contact") mark(k, s.id, "mastered");
  for (const s of social.skills) if (s.id.startsWith("prek-heart-")) mark(k, s.id, "mastered");
  assert.ok(choices(social, k).some((c) => c.skill.id === "prek-self-contact"), "alone, the missing skill is not in the way");
  // Joined, the same prerequisite holds the skill back until it is mastered.
  const doc = preK();
  assert.ok(!choices(doc, k).some((c) => c.skill.id === "prek-self-contact"));
  mark(k, "prek-world-home", "mastered");
  assert.ok(choices(doc, k).some((c) => c.skill.id === "prek-self-contact"));
});

test("the skill count and every skill are unchanged by the split", () => {
  const all = files();
  assert.equal(all.reduce((n, f) => n + f.skills.length, 0), TOTAL);
  const doc = preK();
  assert.equal(doc.skills.length, TOTAL);
  assert.equal(places(doc).filter((p) => p.level.startsWith("age")).length, SKILLS_BEFORE_SPLIT);
  assert.equal(legacy.skills.length, SKILLS_BEFORE_SPLIT);
  const placed = new Map(places(doc).map((p) => [p.skill.id, p]));
  for (const old of legacy.skills) {
    const p = placed.get(old.id);
    assert.ok(p, "lost " + old.id);
    assert.equal(p.skill.title, old.title);
    assert.equal(p.skill.icon, old.icon);
    assert.deepEqual(p.skill.requires, old.requires);
    assert.equal(p.lesson.id, old.lessonId);
    assert.deepEqual(p.lesson.blocks, old.blocks);
    // The old age stage 3, 4 or 5 is now the age level: Up to 3, Around 4 or Around 5.
    assert.deepEqual([p.level, p.step], ["age" + old.stage, 0]);
    assert.deepEqual([p.chapter.level, p.chapter.step], ["age" + old.stage, undefined]);
  }
});

test("each old area went to the subject it was given", () => {
  const where = new Map<string, string>();
  for (const f of files()) for (const s of f.skills) where.set(s.id, f.subject!.slug);
  const expected: Record<string, string> = {
    talk: "reading-writing", read: "reading-writing", hands: "reading-writing", math: "math", shapes: "math", world: "science",
    heart: "social-studies", self: "social-studies", move: "pe",
  };
  for (const old of legacy.skills) {
    const area = old.course.replace("prek-", "");
    const want = area === "create" ? (["music", "rhythm", "perform"].includes(old.id.split("-")[2]) ? "music" : "art") : expected[area];
    assert.equal(where.get(old.id), want, old.id);
  }
  const count = Object.fromEntries(files().sort((a, b) => bySubject(a.subject!, b.subject!)).map((f) => [f.subject!.slug, f.skills.length]));
  assert.deepEqual(count, { "art": 5, "math": 24 + MATH_SCHOOL_SKILLS, "music": 3, "pe": 8, "reading-writing": 32, "science": 10, "social-studies": 20 });
});

test("the joined built-in keeps its id, its areas and the not-reviewed note", () => {
  const doc = parseCurriculum(JSON.parse(JSON.stringify(preK())));
  assert.equal(doc.id, PREK_ID);
  assert.equal(doc.generated?.reviewedByHuman, false);
  assert.deepEqual(doc.subjects?.map((s) => s.slug), [...SUBJECT_ORDER]);
  assert.ok(doc.courses.every((c) => !!c.subject));
  assert.equal(doc.courses.find((c) => c.id === "prek-move")?.ongoing, true);
  // Every area an old kid's record could name still exists, except the one that was split in two.
  const ids = new Set(doc.courses.map((c) => c.id));
  for (const id of legacy.courses.filter((c) => c !== "prek-create")) assert.ok(ids.has(id), id);
  assert.ok(ids.has("prek-art") && ids.has("prek-music"));
  // Progress saved against the old ids still reads.
  const k = kid();
  mark(k, "prek-math-onetwo", "mastered");
  mark(k, "prek-create-paint", "practicing");
  assert.ok(places(doc).some((p) => p.skill.id === "prek-math-onetwo"));
  assert.ok(choices(doc, k).length > 0);
});

test("a subject taken out of the joined curriculum is the file it came from", () => {
  const doc = preK();
  for (const f of files()) {
    const out = extractSubject(doc, f.subject!.slug);
    assert.deepEqual({ ...out, id: f.id, summary: f.summary }, f);
  }
  assert.deepEqual(subjectsIn(doc).map((s) => [s.slug, s.skills]), files().sort((a, b) => bySubject(a.subject!, b.subject!)).map((f) => [f.subject!.slug, f.skills.length]));
  assert.throws(() => extractSubject(doc, "latin"));
});

test("a new file in curriculum/ shows up, and an empty one is fine", () => {
  try {
    const spanish = { format: "educate/curriculum", specVersion: 1, id: "educate-spanish", title: "Spanish", summary: "", license: "CC-BY-4.0", subject: { slug: "spanish", title: "Spanish" }, courses: [], chapters: [], lessons: [], skills: [] };
    setBuiltinSubjects([...rawSubjects, spanish]);
    const doc = preK();
    assert.equal(doc.skills.length, TOTAL);
    assert.deepEqual(doc.subjects?.map((s) => s.slug), [...SUBJECT_ORDER, "spanish"]);
    assert.equal(builtinSubjects().length, 8);
    parseCurriculum(doc);
  } finally { setBuiltinSubjects(rawSubjects); }
  assert.equal(builtinSubjects().length, 7);
});

test("a file that can't be read is skipped without breaking the rest", () => {
  const error = console.error;
  console.error = () => {};
  try {
    setBuiltinSubjects([...rawSubjects, { format: "nope" }]);
    assert.equal(preK().skills.length, TOTAL);
  } finally { console.error = error; setBuiltinSubjects(rawSubjects); }
});

test("replacing one subject keeps the others and the progress on skills that keep their ids", () => {
  const doc = preK();
  const k = kid();
  mark(k, "prek-math-onetwo", "mastered");
  const math = extractSubject(doc, "math");
  math.skills.find((s) => s.id === "prek-math-onetwo")!.title = "Understands one and two (mine)";
  math.skills = math.skills.filter((s) => s.id !== "prek-math-more");
  math.lessons = math.lessons.filter((l) => l.teaches[0] !== "prek-math-more");
  for (const c of math.chapters) c.lessons = c.lessons.filter((l) => l !== "prek-math-more-l");
  const order = doc.courses.map((c) => c.id);
  replaceSubject(doc, math);
  assert.equal(doc.skills.length, TOTAL - 1);
  assert.deepEqual(doc.courses.map((c) => c.id), order, "same place in the list");
  assert.equal(places(doc).find((p) => p.skill.id === "prek-math-onetwo")!.skill.title, "Understands one and two (mine)");
  assert.equal(k.progress["prek-math-onetwo"].status, "mastered");
  parseCurriculum(doc);
  // The skill that was left out is still named as a prerequisite; the app ignores a prerequisite it can't find.
  assert.deepEqual(checkSubjects(subjectFiles(doc)), ['math: skill "prek-math-compare" needs "prek-math-more", which is in no subject file']);
  assert.ok(choices(doc, k).length > 0);
});

function subjectFiles(doc: CurriculumDoc) { return doc.subjects!.map((s) => extractSubject(doc, s.slug)); }

test("a file whose ids clash with another subject is refused and changes nothing", () => {
  const doc = preK();
  const before = JSON.stringify(doc);
  const art = extractSubject(doc, "art");
  art.skills[0].id = "prek-math-onetwo";
  assert.throws(() => replaceSubject(doc, art), /already has/);
  assert.equal(JSON.stringify(doc), before);
  assert.throws(() => replaceSubject(doc, { ...art, subject: undefined }), /no "subject"/);
});

test("a subject that is not there yet is added in its usual place", () => {
  const doc = preK();
  const music = extractSubject(doc, "music");
  const gone = structuredClone(doc);
  const ids = new Set(gone.courses.filter((c) => c.subject === "music").map((c) => c.id));
  gone.courses = gone.courses.filter((c) => !ids.has(c.id));
  gone.chapters = gone.chapters.filter((c) => !music.chapters.some((m) => m.id === c.id));
  gone.lessons = gone.lessons.filter((l) => !music.lessons.some((m) => m.id === l.id));
  gone.skills = gone.skills.filter((s) => !music.skills.some((m) => m.id === s.id));
  gone.subjects = gone.subjects!.filter((s) => s.slug !== "music");
  replaceSubject(gone, music);
  assert.deepEqual(gone.courses.map((c) => c.id), doc.courses.map((c) => c.id));
  assert.deepEqual(gone.subjects, doc.subjects);
});

test("the subject fields are checked on import", () => {
  const doc = preK();
  assert.throws(() => parseCurriculum({ ...doc, subject: { slug: "Not A Slug", title: "x" } }));
  assert.throws(() => parseCurriculum({ ...doc, subjects: [{ slug: "math" }] }));
  assert.throws(() => parseCurriculum({ ...doc, courses: [{ ...doc.courses[0], subject: 5 }] }));
  // A document with none still loads: everything made before subjects existed.
  const plain = structuredClone(doc);
  delete plain.subjects;
  for (const c of plain.courses) delete c.subject;
  parseCurriculum(plain);
});

test("files in curriculum/ are only subject files", () => {
  const dir = new URL("../curriculum/", import.meta.url);
  const top = readdirSync(dir);
  assert.deepEqual(top.filter((f) => !statSync(new URL(f, dir)).isDirectory() && f !== "README.md"), [], "only subject folders and the README");
  for (const d of top.filter((f) => statSync(new URL(f, dir)).isDirectory())) {
    assert.deepEqual(readdirSync(new URL(d + "/", dir)).filter((f) => !f.endsWith(".json")), [], d + " holds only curriculum files");
  }
});

test("joining the files twice gives the same result", () => {
  const head = { id: "x", title: "x", summary: "", license: "x" };
  assert.deepEqual(composeSubjects(files(), head), composeSubjects(files().reverse(), head));
});
