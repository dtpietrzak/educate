# The built-in curriculum

This folder is the curriculum that comes with Educate: **one folder per subject**, and in each folder
one or more curricula for that subject. It is laid out as a small library: a subject can offer several
curricula, and each child follows one of them per subject.

| Folder | Subject | Curricula | Areas | Skills |
|---|---|---|---|---|
| [`math/`](math/) | Math | **Math (traditional)** (default): Algebra I, Geometry, Algebra II · **Math (integrated)**: Integrated Math I, II, III | Numbers & counting; Shapes & geometry; Operations & algebraic thinking; Measurement & data; Fractions; Ratios & proportions; The number system; Expressions & equations; Functions; Statistics & probability; the six high school courses; 4th-year courses | 24 (ages 3 to 5) + 341 (K to 12th grade) |
| [`reading-writing/`](reading-writing/) | Reading & writing | default | Talking & listening; Books, sounds & letters; Drawing & busy hands | 32 |
| [`science/`](science/) | Science | default | Science & the world | 10 |
| [`social-studies/`](social-studies/) | Social studies | default | Feelings & friends; Looking after myself | 20 |
| [`art/`](art/) | Art | default | Art & pretend | 5 |
| [`music/`](music/) | Music | default | Music | 3 |
| [`pe/`](pe/) | PE | default | Moving my body | 8 |

A subject with one curriculum has a single `default.json`. Math has two curricula,
[`traditional.json`](math/traditional.json) and [`integrated.json`](math/integrated.json), plus
[`shared.json`](math/shared.json), the parts both have (ages 3 to 5, K to 8th grade, and the 4th-year
courses), written once so they are never copied by hand. Every file can be uploaded, edited, shared or
swapped without touching the rest. The aim is for each subject to grow from nothing all the way up.

**What is here is a start, not a finished curriculum.** Activities so far cover about ages 3 to 5 (the levels Up to 3, Around 4 and Around 5). Math also has its whole skill tree from kindergarten to 12th grade, as structure only: areas, skills, prerequisites and the state standards each skill comes from, with no activities yet (the app shows those skills as coming soon). It
was drafted by AI and **has not been reviewed by an educator**. Each file says so
(`"generated": { "reviewedByHuman": false }`), and the app shows a note until a teacher marks it
reviewed. Content decisions are being made one subject at a time.

This is open and free, and contributions are welcome: fix a skill, write a better activity, review a
subject as a teacher, or add a whole new subject. Open an issue or a pull request at
<https://github.com/dtpietrzak/educate>. Each file declares its own license (CC BY 4.0 by default).

## The format

A subject file is an ordinary Educate curriculum (the same JSON the app exports and imports; see
[`src/app/model.ts`](../src/app/model.ts)) with one extra field, `subject`:

```json
{
  "format": "educate/curriculum",
  "specVersion": 1,
  "id": "math-traditional",
  "title": "Math (traditional)",
  "summary": "Kindergarten to 8th grade, then Algebra I, Geometry and Algebra II, then a 4th-year course.",
  "license": "CC-BY-4.0",
  "subject": { "slug": "math", "title": "Math" },
  "variant": "traditional",
  "default": true,
  "generated": { "model": "claude-sonnet-5-5", "reviewedByHuman": false },
  "courses": [], "chapters": [], "lessons": [], "skills": []
}
```

| Field | Meaning |
|---|---|
| `format`, `specVersion` | Always `"educate/curriculum"` and `1`. |
| `id` | Lasts for the life of the file. By convention `educate-<slug>`. |
| `id`, `title`, `summary` | Every file has its own id, a title (for a curriculum, the name a parent picks, such as "Math (traditional)") and a short description. |
| `subject` | The envelope. `slug` is lowercase words joined by hyphens and **must match the folder name** (`math/` has slug `math`). `title` is the subject's name shown in the app. A file without `subject` is just a curriculum, not a subject file. |
| `variant`, `default` | Optional. On a subject with several curricula: `variant` names this one (`"traditional"`), and `default: true` marks the one children start on. |
| `shared` | Optional. `true` on a file of parts every curriculum of the subject has (`math/shared.json`). It is joined into each; on its own it is not a curriculum to follow. |
| `generated` | Who drafted it. `reviewedByHuman: false` makes the app show the not-reviewed note. |
| `courses` | The subject's **areas**, in the order shown. Each lists its chapters. |
| `chapters` | One per area and level (see Levels below). Each lists its lessons. |
| `lessons` | One per skill. A lesson has `teaches` (its skill) and `blocks`: today one `offlineTask` with `instructions`, `materials` and a `checklist` of "they've got it when". Older grades are meant to add `choice` and `shortAnswer` question blocks, with an optional `answerKey` (see Questions below). |
| `skills` | What can be learned: an `id`, `title`, `icon` and `requires` (other skill ids). Optional `standards`: the public standards the skill comes from, as `"IN 3.NS.1"` (Indiana) or `"TN 3.NBT.A.1"` (Tennessee); a Tennessee code may name a whole cluster, such as `"TN 1.OA.C"`. |

On an area (`courses`), two optional fields describe splits:

| Field | Meaning |
|---|---|
| `choice` | `{ "group": "math-fourth", "title": "4th-year course" }`. Areas with the same group are **alternatives**: a child takes one (picked under Placement, or else the one with most learned). Used for the 4th-year math courses. |
| `curricula` | Set by the app when it joins a subject's files: the ids of the curricula an area belongs to (`["math-traditional"]`). Without it, an area is in all of them. You don't write it in the files here. |

The app checks every file with `parseCurriculum`, and unknown fields are kept, so a file may carry extra
notes of its own.

```
Subject file (math/traditional.json)
└─ course (area)    Numbers & counting
   └─ chapter       Around 4          one per level
      └─ lesson     Counts out up to 5 things
         └─ block   the activity      (lesson → teaches → skill)
```

### Levels

Every chapter sits on a **level** of one ladder, from before school to a doctorate:

| `level` | Title |
|---|---|
| `age3` | Up to 3 |
| `age4` | Around 4 |
| `age5` | Around 5 |
| `k` | Kindergarten |
| `g1` … `g12` | 1st grade … 12th grade |
| `undergrad` | Undergrad |
| `grad` | Grad |
| `phd` | PhD |

The levels before kindergarten are named by **age**, not school year, because the school calendar only
starts to matter at K: one 5-year-old can be a year ahead of another on the calendar just because of
their birthday. A chapter may also carry an optional `step`, a whole number that orders chapters
**inside** one level; the built-in files don't use it. For example:

```json
{ "id": "prek-math-ch4", "title": "Around 4", "level": "age4", "lessons": ["…"] }
{ "id": "g3-math-fractions", "title": "Fractions", "level": "g3", "lessons": ["…"] }
```

**Levels order a path; they never lock it.** The app is competency-based. A child can work on any skill
at any level once its prerequisites are mastered, and no level is an age limit. Levels decide the order
skills are listed in (Trees, the Editor, the forecast) and what is offered first: skills at or before
the level a child usually is at come before later ones. That level is set **per subject**: it starts from
the child's real age (under 4 is Up to 3, 4 is Around 4, 5 is Around 5, 6 is K, 7 is 1st grade, and so
on) and placement moves it from there (see below). It never locks anything.

Add a chapter only for a level that has skills in it. A level with no skills in a subject is simply not
shown, so a subject can start at any level and grow upward one file at a time.

Older files still load. Files that name each chapter's `stage` as 3, 4 or 5, and files that use one
`"prek"` level with `step` 3, 4 or 5, both become Up to 3, Around 4 and Around 5 (a `prek` chapter
with no step becomes Around 5). Saved copies and backups are read the same way. The migration is
`migrateStages` in `src/app/model.ts`, and nothing but the chapter's level changes.

### Questions and answer keys

A lesson may hold question blocks as well as activities:

```json
{
  "id": "g3-math-mult-l", "title": "Multiplies within 100", "teaches": ["g3-math-mult"],
  "blocks": [
    { "id": "q1", "type": "choice", "typeVersion": 1, "required": true, "points": 1,
      "data": { "prompt": "What is 7 × 8?", "options": [{ "id": "a", "text": "54" }, { "id": "b", "text": "56" }], "multiple": false } },
    { "id": "q2", "type": "shortAnswer", "typeVersion": 1, "required": true, "points": 1,
      "data": { "prompt": "What is 9 × 6?" } }
  ],
  "answerKey": { "q1": { "type": "choice", "correct": ["b"] }, "q2": { "type": "shortAnswer", "accept": ["54"] } }
}
```

`answerKey` is optional and maps block ids to answers, in the shape of `AnswerKey` in
[`docs/schema.ts`](../docs/schema.ts) (a server may split it out of the lesson later). A choice block is
checked against the key. A short answer is right when it matches an accepted answer (ignoring case,
spacing and a final period); otherwise a person decides. A choice block without a key is marked by a person.

### Placement

Placement is worked out from these files, so it works for any subject and any age with nothing extra to write:

1. A child's real age gives each subject a starting level.
2. Day one is **3 questions per subject** at that level, next to the day's normal work. The 3 skills are
   picked automatically: not yet mastered, **keystones first** (the skills the most other skills build
   on, directly or further along), and from different areas where possible.
3. A skill's question is its lesson's first `choice` block, else its first `shortAnswer` block. A skill
   with only an activity asks the parent "Can they do this?", next to the activity's checklist.
4. A right answer marks that skill mastered, and every skill it builds on too.
5. Once all 3 are answered: all wrong suggests moving the subject **down a level**, all right offers an
   optional check **one level up**, and a mix means stay. These are suggestions the parent takes or leaves.
6. If a subject has no skills at a level yet, the questions come from the nearest level that has some, and the app says so.

### The public-school floor

The Forecast also tracks each subject against public school: by the end of the grade a public-school
child with the same birthday would be in, have they learned that grade's floor? Dates use the
**August 15** kindergarten cutoff (Tennessee's, the stricter of Indiana's and Tennessee's) and a school
year ending **June 1**. **Every skill on a grade's level counts as that grade's floor**, and a grade's
floor includes the grades before it from K. Where the math tree puts a skill already follows the
stricter state (below). The levels before K are not part of the floor. Pace is measured against moving
evenly through each school year, for example "Behind by 3 skills · 5 months left · about 1.5 skills a week".

Only what the child follows counts: the curriculum chosen for the subject, and of a group of
alternatives (the 4th-year course) the one picked, or else the one with most learned. A split never
asks for both sides.

## Curricula: more than one way through a subject

Some subjects split. Math in high school goes either the **traditional** way (Algebra I, Geometry,
Algebra II) or the **integrated** way (Integrated Math I, II, III), so math is two curricula that share
everything up to 8th grade.

- **Files.** `curriculum/<subject>/<variant>.json`, each with its own `id`, `title`, `summary`,
  `subject` and `variant`, plus any number of `shared: true` files with the parts they all have.
  `bundleSubjects` in [`src/app/subjects.ts`](../src/app/subjects.ts) joins a subject's files into one
  subject: shared areas belong to every curriculum, and each curriculum's own areas are tagged with its
  id (`curricula`). The subject lists its curricula (`subject.curricula`: id, title, summary, default).
- **Ids are shared, not copied.** A shared skill exists once, so it has one id in every curriculum and a
  child who switches keeps every mark. A prerequisite may name skills from several curricula (Precalculus
  needs Algebra II's or Integrated Math III's inverse functions); in a given curriculum, one that isn't
  part of it is ignored, like a prerequisite in a missing file.
- **Each child picks one per subject**, stored with their placement
  (`placement.math.curriculum: "math-traditional"`, defaulting to the subject's default). It can be changed
  in the child's **🧭 Placement** screen or in **Editor → Subjects**. Placement questions, the floor, the
  forecast and the daily picks use only the chosen curriculum. The other curriculum's areas can still be
  opened in Trees; nothing is locked.
- **Smaller splits stay inside a curriculum** as alternative areas (`choice`), like the 4th-year course.
  The pick is stored as `placement.math.choices["math-fourth"]`.

## The K to 12 math tree

[`scripts/math-tree.py`](../scripts/math-tree.py) writes the three math files from one table, so the
tree is easy to review and change in one place (`python3 scripts/math-tree.py`). It keeps the age 3 to 5
skills and activities in `shared.json` as they are and links the K skills to them.

It is **structure only**: about one skill per cluster or major standard (roughly 20 to 25 a grade from K
to 8th grade, 12 to 20 per high school course). Areas follow the usual domains: K to 5th grade in
Numbers & counting, Operations & algebraic thinking, Fractions, Measurement & data and Shapes &
geometry; 6th to 8th grade in Ratios & proportions, The number system, Expressions & equations,
Functions, Statistics & probability and Shapes & geometry.

**Sources.** Indiana's 2026 Academic Standards for Mathematics (in place from 2027-28), K to 8th grade
and each high school course, from <https://www.in.gov/doe/students/indiana-academic-standards/mathematics/>,
and Tennessee's revised math standards, K to 4th-year courses (adopted 2021, in place from 2023-24),
<https://www.tn.gov/content/dam/tn/education/standards/math/TN_Revised_Standards_K-4th_year_math_6-9-2022.pdf>.
Both are built on Common Core, so most skills sit at the same grade in both.

**The stricter state wins.** A skill sits at the earliest grade either state asks for it. Some places they differ:

| Earlier in Tennessee | Earlier in Indiana |
|---|---|
| Naming coins (K), adding and subtracting within 10 fluently (K), composing shapes (K) | Ordinal numbers and time words (K, 1st), calendar (2nd) |
| Properties of addition (1st), fluency within 30 (2nd) | Story problems within 100 (1st; Tennessee 2nd) |
| Lines of symmetry (4th) | Reading and comparing numbers to 100,000 (3rd; Tennessee 4th) |
| GCF and LCM (6th) | Mean, median, mode and range (5th; Tennessee 6th) |
| Systems of linear equations (8th; Indiana in Algebra I) | Prime factorization and square roots of perfect squares (7th; Tennessee 8th) |
| Conditional probability in Geometry (10th; Indiana in Algebra II) | Surface area of pyramids and spheres (8th); simplifying square roots in Algebra I |

**Which paths each state offers.**

| | Indiana | Tennessee |
|---|---|---|
| Traditional: Algebra I, Geometry, Algebra II | Yes | Yes |
| Integrated: Math I, II, III | No | Yes |
| Other 3rd-year course | Analytical Algebra II (not modeled: Tennessee requires Algebra II or Math III) | — |
| 4th-year courses | Precalculus (Algebra and Trigonometry), Calculus, Probability & Statistics, Quantitative Reasoning, Finite Mathematics | Precalculus, Calculus, Statistics (taught as Statewide Dual Credit; no standards in the document), Mathematical Reasoning for Decision Making |

The integrated curriculum is Tennessee's own, so its high school follows Tennessee's course order (for
example, quadratics come in Math II, 10th grade, not Math I). The 4th-year areas are Precalculus,
Calculus, Statistics, Quantitative reasoning (Indiana's Quantitative Reasoning with Tennessee's
Mathematical Reasoning for Decision Making) and Finite math, at 12th grade, shared by both curricula.

**Algebra I in 8th grade.** Both states let middle schoolers take Algebra I for high school credit,
but neither publishes accelerated or compacted standards for it, so there is no separate branch:
levels never lock anything, so a child moves on to Algebra I (or Math I) skills whenever they are ready,
and setting math's starting level to 9th grade in Placement makes those come first.

### Skill ids must stay put

Children's progress is saved against **skill ids** (and activity records name the area). So:

- Never rename or reuse a skill id once children may have progress on it. Change the `title` instead.
- Ids must be **unique across all the files**, not just inside one. The built-in ids start with
  `prek-` and the area, for example `prek-math-count5rote`, or for school math `math-` and the grade or
  course, for example `math-g3-unitfrac` or `math-a1-quadratics`. Keep your own ids to a prefix of your own.
- Keep the same ids when you replace a subject and anything marked on those skills is kept.

## Prerequisites across subjects

`requires` is a list of **full skill ids**, and it may name a skill in another subject file. For example
`prek-self-contact` (social studies, "Knows names and how to get help") needs
`prek-world-home` (science, "Knows their place and people"), and `prek-create-perform` (music) needs
`prek-create-role` (art).

- Joined with the others (how the app runs), a prerequisite in another file works exactly like one in the
  same file.
- On its own, a file whose prerequisite lives in a file that isn't there is still valid. The missing skill
  is simply ignored, so nothing is held back. So you can upload `music/default.json` alone.
- Prerequisites never lock anything. They suggest an order.
- The tests fail if a prerequisite doesn't resolve across the files in this folder, if the same id is used twice, or if a loop is made.

## How the app loads it

At build time Vite reads every `curriculum/<subject>/*.json` (`import.meta.glob`). `src/app/builtin.ts` joins
each subject's files into one subject (its curricula and shared parts), then the subjects into one
curriculum, "Educate (activities for ages 3 to 5 so far)", with the id `educate-prek` it has always had:

- Subjects are in the usual order (math, reading & writing, science, social studies, art, music, PE), then any other
  subject by slug.
- Each area is tagged with its subject (`"subject": "math"` on the course) and the joined curriculum lists them (`"subjects"`). The Editor and
  Trees screens group areas under the subject name.
- **Adding a folder with a file is all it takes** for a new subject (or a new curriculum of a subject) to appear in the next build. No code lists the files.
- A file that can't be read is skipped (with a console warning) and the others still load.

A curriculum already saved on someone's device or account is its own copy and is **never changed by an app
update**, so existing children and their progress keep working. To bring in a newer built-in subject
(such as the K to 12 math tree), open **Editor → Subjects** and press **Use built-in** on that subject:
it replaces just that subject, and progress carries over because the skill ids are unchanged. Or use
**Editor → Built-in curriculum** for a whole fresh copy.

## Editing, replacing and uploading a subject

**In the app.** In the Editor, change any skill, activity, prerequisite or area, or add your own. On a curriculum that came
from these files, **Subjects** lets you
- **Export** a subject as its own file (the same format as the files here, with all its curricula),
- **Use built-in** to bring in the built-in version of a subject,
- pick which curriculum each child follows in a subject that has several, and
- **Add or replace from a file**: choose a subject file and it replaces that subject's areas (or is added
  if the curriculum doesn't have it yet). Everything else in the curriculum is untouched, and progress
  on skills that keep their ids is kept. A file whose ids clash with another subject's is refused.

**Import** (also in the Editor) loads a file as a curriculum of its own instead, which is handy to try one out.

**In the repository.** Edit the JSON directly, then run:

```bash
npm test        # every file parses, ids are unique, every prerequisite resolves
python3 scripts/math-tree.py   # after changing the math table, rewrites curriculum/math/*.json
npm run dev     # see it in the app
```

**A new subject.** Add `curriculum/<slug>/default.json` with its `subject` envelope and, to start, empty lists
(a second curriculum for a subject is another file in its folder with `variant`, and its shared parts move to a `shared: true` file):

```json
{
  "format": "educate/curriculum", "specVersion": 1,
  "id": "educate-spanish", "title": "Spanish", "summary": "", "license": "CC-BY-4.0",
  "subject": { "slug": "spanish", "title": "Spanish" },
  "courses": [], "chapters": [], "lessons": [], "skills": []
}
```

An empty subject is valid. It shows nothing until it has an area with skills.

## Checks

`test/curriculum.test.ts` checks that every file in this folder is a valid standalone curriculum whose
`subject.slug` matches its folder, that there are no duplicate ids, that every prerequisite resolves, that
joining and taking a subject back out gives the same file, and that no skill was lost when the content was
first split out of one file into these (102 skills). `test/math-tree.test.ts` checks the math tree: no
loops, every prerequisite resolves and comes no later than the skill, every level from K to 12th grade
has skills in both curricula, each curriculum stands on its own, every school skill names its standards,
and the floor, placement and 4th-year choice follow the child's curriculum.
