# Content model

## Two structures

**Content** is how something is taught:

```
Subject (a label)  Math
└─ Course          Algebra
   └─ Chapter      Slopes
      └─ Lesson    Intro to slopes
         └─ Block  video, question, task ...
```

**Skills** are what can be proven: small claims such as "find the slope through two points", with
prerequisites between them. Lessons list the skills they teach and assess. Different authors can
teach the same skill in different ways, and proof of it means the same thing.

Two authors share a skill by using the same skill id, which in practice means importing a common
skill package. Mapping between separate skill sets can be added later as its own document type.

## Subjects in the app today

The built-in curriculum is split into one folder per subject, in [`curriculum/`](https://github.com/dtpietrzak/educate/tree/master/curriculum).
A subject file is a normal curriculum document with a `subject` (`slug` and `title`), so it can be
uploaded, edited, replaced or shared by itself. A subject can offer **several curricula**: math has
Math (traditional) and Math (integrated), which share everything up to 8th grade (written once, in a
shared file) and differ in high school. Each student follows one curriculum per subject, and smaller
splits inside one (the 4th-year course) are alternative courses (`choice`). School skills can name the
state standards they come from (`standards`). Prerequisites may name a skill in another subject by its
skill id; a file on its own ignores a prerequisite it can't find. The app joins the files into one
curriculum and tags each course with its subject. The format, levels, ids and how to contribute are in
[curriculum/README.md](https://github.com/dtpietrzak/educate/blob/master/curriculum/README.md).

## Levels

Every chapter sits on a **level** of one ladder: Up to 3, Around 4, Around 5, K, 1st to 12th grade,
Undergrad, Grad, PhD (`age3`, `age4`, `age5`, `k`, `g1` … `g12`, `undergrad`, `grad`, `phd`). The levels
before K are named by age, because the school calendar only matters from K. A chapter may also have a
`step`, a number that orders chapters inside a level.

Levels only put a path in order, for the Trees screen, the forecast and what is offered first. They are
**not gates and not age limits**. A student can work on any skill, at any level, once its
prerequisites are mastered. Levels with no skills in a subject are simply not shown.

Older files still load: a chapter's `stage` 3, 4 or 5, or a `"prek"` level with step 3, 4 or 5, becomes
Up to 3, Around 4 or Around 5.

Where a student starts is set **per subject**. Their real age gives a first guess, and placement checks
(three questions picked from the curriculum, keystone skills first) suggest moving each subject up or
down. Separately, a public-school floor tracks each subject against the date a public-school student of
the same birthday would finish their grade (August 15 cutoff, school year ending June 1), so no subject
falls below public school. Both are described in
[curriculum/README.md](https://github.com/dtpietrzak/educate/blob/master/curriculum/README.md).

## Blocks

A lesson is an ordered list of blocks. Blocks are the only extension point. "YouTube video with
questions" is a lesson template (a video block and some question blocks), not a lesson type.

Each block type is defined once, in the app, and that definition supplies:

- the data schema and TypeScript type
- validation with per-field errors
- the create and edit form
- the student view
- the grader, if it is graded
- the schema given to an LLM when generating

Curriculum authors cannot add block types; contributors to the project can. A document using a
type this app lacks keeps the block, shows it as unsupported, and cannot be completed if the
block is required.

## Completion

Lessons, chapters and courses each have a rule: all required items, a minimum score, a number of
items, a teacher's sign-off, or a combination. A chapter is "automatic" or "manual" purely through
its rule. Rules are a closed list evaluated by the rules engine, and the list is versioned.

## Editing anything, any time

There is one operation: **edit**. It works the same on your own course and on one you got from
someone else.

- You change the thing in front of you. Behind the scenes the app saves your own version of that
  lesson, then of the chapter and course that contain it. The original is untouched.
- You choose whether a change is for one student or all of yours. Each student can be on a different
  version.
- Skills and prerequisites are editable the same way. Prerequisites suggest an order and never
  lock anything.
- When the original author publishes an update, you can take all of it, some of it or none.
  Blocks have ids, so changes merge block by block, and your edits win unless you say otherwise.

There is no list of settings a teacher may override, because everything is editable.

## Identity and sharing

- A document has a random `id` that lasts across versions and a content hash for each version.
  Two forks can never claim the same version.
- Publishing pins every child to an exact hash. A published version never changes; editing makes
  the next one. This is what lets records say exactly what was done.
- Edited versions record `derivedFrom`, so the original author keeps their credit.
- Sharing is a **package**: a manifest, its documents and its files. Import verifies every hash
  and treats all content as untrusted.

## Limits on content

- Links are `https` only. Videos are stored as a provider and id, not as embed code.
- Markdown is rendered without raw HTML.
- External content (a video, a website) can change or disappear and is outside what a hash
  covers. Proof can show which link was assigned, not what it contained.
