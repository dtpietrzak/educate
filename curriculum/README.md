# The built-in curriculum

This folder is the curriculum that comes with Educate, with **one file per subject**:

| File | Subject | Areas | Skills |
|---|---|---|---|
| [`math.json`](math.json) | Math | Numbers & counting; Shapes, sorting & patterns | 24 |
| [`reading-writing.json`](reading-writing.json) | Reading & writing | Talking & listening; Books, sounds & letters; Drawing & busy hands | 32 |
| [`science.json`](science.json) | Science | Science & the world | 10 |
| [`social-studies.json`](social-studies.json) | Social studies | Feelings & friends; Looking after myself | 20 |
| [`art.json`](art.json) | Art | Art & pretend | 5 |
| [`music.json`](music.json) | Music | Music | 3 |
| [`pe.json`](pe.json) | PE | Moving my body | 8 |

Every file is a complete curriculum on its own, so any one of them can be uploaded into the app, edited,
shared or swapped for a different one without touching the rest. The aim is for each subject to grow
from nothing all the way up, one file at a time.

**What is here is a start, not a finished curriculum.** So far it covers about ages 3 to 5 only (the levels Up to 3, Around 4 and Around 5). It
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
  "id": "educate-math",
  "title": "Math",
  "summary": "Math for ages 3 to 5 so far: numbers, counting, shapes, sorting and patterns.",
  "license": "CC-BY-4.0",
  "subject": { "slug": "math", "title": "Math" },
  "generated": { "model": "claude-sonnet-5-5", "reviewedByHuman": false },
  "courses": [], "chapters": [], "lessons": [], "skills": []
}
```

| Field | Meaning |
|---|---|
| `format`, `specVersion` | Always `"educate/curriculum"` and `1`. |
| `id` | Lasts for the life of the file. By convention `educate-<slug>`. |
| `subject` | The envelope. `slug` is lowercase words joined by hyphens and **must match the file name** (`math.json` has slug `math`). `title` is the name shown in the app. A file without `subject` is just a curriculum, not a subject file. |
| `generated` | Who drafted it. `reviewedByHuman: false` makes the app show the not-reviewed note. |
| `courses` | The subject's **areas**, in the order shown. Each lists its chapters. |
| `chapters` | One per area and level (see Levels below). Each lists its lessons. |
| `lessons` | One per skill. A lesson has `teaches` (its skill) and `blocks`: today one `offlineTask` with `instructions`, `materials` and a `checklist` of "they've got it when". Older grades are meant to add `choice` and `shortAnswer` question blocks, with an optional `answerKey` (see Questions below). |
| `skills` | What can be learned: an `id`, `title`, `icon` and `requires` (other skill ids). |

The app checks every file with `parseCurriculum`, and unknown fields are kept, so a file may carry extra
notes of its own.

```
Subject file (math.json)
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
year ending **June 1**. There is no marker yet for which skills a state requires, so **every skill on a
grade's level counts as that grade's floor**, and a grade's floor includes the grades before it from K.
The levels before K are not part of the floor. Pace is measured against moving evenly through each
school year, for example "Behind by 3 skills · 5 months left · about 1.5 skills a week".

### Skill ids must stay put

Children's progress is saved against **skill ids** (and activity records name the area). So:

- Never rename or reuse a skill id once children may have progress on it. Change the `title` instead.
- Ids must be **unique across all the files**, not just inside one. The built-in ids start with
  `prek-` and the area, for example `prek-math-count5rote`. Keep your own ids to a prefix of your own.
- Keep the same ids when you replace a subject and anything marked on those skills is kept.

## Prerequisites across subjects

`requires` is a list of **full skill ids**, and it may name a skill in another subject file. For example
`prek-self-contact` (social studies, "Knows names and how to get help") needs
`prek-world-home` (science, "Knows their place and people"), and `prek-create-perform` (music) needs
`prek-create-role` (art).

- Joined with the others (how the app runs), a prerequisite in another file works exactly like one in the
  same file.
- On its own, a file whose prerequisite lives in a file that isn't there is still valid. The missing skill
  is simply ignored, so nothing is held back. So you can upload `music.json` alone.
- Prerequisites never lock anything. They suggest an order.
- The tests fail if a prerequisite doesn't resolve across the files in this folder, if the same id is used twice, or if a loop is made.

## How the app loads it

At build time Vite reads every `curriculum/*.json` (`import.meta.glob`) and `src/app/builtin.ts` joins them
into one curriculum, "Educate (ages 3 to 5 so far)", with the id `educate-prek` it has always had:

- Subjects are in the usual order (math, reading & writing, science, social studies, art, music, PE), then any other
  subject by slug.
- Each area is tagged with its subject (`"subject": "math"` on the course) and the joined curriculum lists them (`"subjects"`). The Editor and
  Trees screens group areas under the subject name.
- **Adding a file to this folder is all it takes** for a new subject to appear in the next build. No code lists the files.
- A file that can't be read is skipped (with a console warning) and the others still load.

A curriculum already saved on someone's device or account is its own copy and is **never changed by an app
update**, so existing children and their progress keep working. To get the subject-based version, use
**Editor → Built-in curriculum** for a fresh copy, then move children onto it. Progress carries over
because the skill ids are unchanged.

## Editing, replacing and uploading a subject

**In the app.** In the Editor, change any skill, activity, prerequisite or area, or add your own. On a curriculum that came
from these files, **Subjects** lets you
- **Export** a subject as its own file (the same format as the files here), and
- **Add or replace from a file**: choose a subject file and it replaces that subject's areas (or is added
  if the curriculum doesn't have it yet). Everything else in the curriculum is untouched, and progress
  on skills that keep their ids is kept. A file whose ids clash with another subject's is refused.

**Import** (also in the Editor) loads a file as a curriculum of its own instead, which is handy to try one out.

**In the repository.** Edit the JSON directly, then run:

```bash
npm test        # every file parses, ids are unique, every prerequisite resolves
npm run dev     # see it in the app
```

**A new subject.** Add `curriculum/<slug>.json` with its `subject` envelope and, to start, empty lists:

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
`subject.slug` matches its name, that there are no duplicate ids, that every prerequisite resolves, that
joining and taking a subject back out gives the same file, and that no skill was lost when the content was
first split out of one file into these (102 skills).
