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

**What is here is a start, not a finished curriculum.** So far it is Pre-K (about ages 3 to 5) only. It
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
| `chapters` | One per area and level, and step (see Levels below). Each lists its lessons. |
| `lessons` | One per skill: the activity. A lesson has `teaches` (its skill) and `blocks` (today one `offlineTask` with `instructions`, `materials` and a `checklist` of "they've got it when"). |
| `skills` | What can be learned: an `id`, `title`, `icon` and `requires` (other skill ids). |

The app checks every file with `parseCurriculum`, and unknown fields are kept, so a file may carry extra
notes of its own.

```
Subject file (math.json)
└─ course (area)    Numbers & counting
   └─ chapter       Pre-K · Around 4  one per level (and step)
      └─ lesson     Counts out up to 5 things
         └─ block   the activity      (lesson → teaches → skill)
```

### Levels

Every chapter sits on a **level** of one ladder, from before school to a doctorate:

| `level` | Title |
|---|---|
| `prek` | Pre-K |
| `k` | Kindergarten |
| `g1` … `g12` | 1st grade … 12th grade |
| `undergrad` | Undergrad |
| `grad` | Grad |
| `phd` | PhD |

A chapter may also carry a `step`: a whole number that orders chapters **inside** one level. Pre-K uses
3, 4 and 5 ("Around 3", "Around 4", "Ready for K"), so Pre-K reads in the same order as before. Other
levels need no step. For example:

```json
{ "id": "prek-math-ch4", "title": "Around 4", "level": "prek", "step": 4, "lessons": ["…"] }
{ "id": "g3-math-fractions", "title": "Fractions", "level": "g3", "lessons": ["…"] }
```

**Levels order a path; they never lock it.** The app is competency-based. A child can work on any skill
at any level once its prerequisites are mastered, and no level is an age limit. Levels decide the order
skills are listed in (Trees, the Editor, the forecast) and what is offered first: skills at or before
the level a child usually is at come before later ones. That level is a suggestion worked out from the
birthday the usual US way (kindergarten at 5 by August 1, then a grade a year), and it is used for nothing else.

Add a chapter only for a level that has skills in it. A level with no skills in a subject is simply not
shown, so a subject can start at any level and grow upward one file at a time.

Older files that name each chapter's `stage` as 3, 4 or 5 still load. They become Pre-K, with the number
kept as `step`. The migration is `migrateStages` in `src/app/model.ts`.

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
into one curriculum, "Pre-K (ages 3-5)", with the id `educate-prek` it has always had:

- Subjects are in the usual order (math, reading & writing, science, social studies, art, music, PE), then any other
  subject by slug.
- Each area is tagged with its subject (`"subject": "math"` on the course) and the joined curriculum lists them (`"subjects"`). The Editor and
  Trees screens group areas under the subject name.
- **Adding a file to this folder is all it takes** for a new subject to appear in the next build. No code lists the files.
- A file that can't be read is skipped (with a console warning) and the others still load.

A curriculum already saved on someone's device or account is its own copy and is **never changed by an app
update**, so existing children and their progress keep working. To get the subject-based version, use
**Editor → Built-in Pre-K** for a fresh copy, then move children onto it. Progress carries over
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
