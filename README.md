# educate

Live at **https://edu.davidp.dev**

A free, open-source homeschool app for children aged about 3 to 5. An adult (the "teacher": a parent,
tutor or classroom teacher) picks what to do, does each activity with the child, and records how it
went. It is an installable web app, built with TypeScript and Vite and no UI framework.

It works in one browser with no account or internet service beyond loading the app, or syncs between
devices through storage you own.

## What it does

- **Children.** Add each child with a birthday, a curriculum and a goal (activities a day, days a week).
- **Placement.** A new child (of any age, 3 or 12) starts each subject at the level for their real age,
  and day one is 3 placement questions per subject next to the normal work. The questions come from the
  curriculum itself. All wrong suggests moving that subject down a level, all right offers an optional
  check a level up, and you decide. Placement is per subject.
- **Public-school floor.** On the Forecast, each subject shows whether the child is on track, ahead or
  behind on what public school expects by the end of the grade a public-school child with the same
  birthday would be in (the stricter of Indiana's and Tennessee's cutoffs).
- **Child screen.** A locked screen with picture cards and voice, so the child needs no reading. The
  grown-up sees the steps, and the teacher password is needed to get back.
- **Classrooms.** Do activities with several children together, and record each one separately.
- **Week, Trees and Forecast.** See what is planned, how skills build on each other, and about when
  each level (Up to 3, Around 4, Around 5, K, 1st to 12th grade, undergrad, grad, PhD) is likely to be finished. Levels order a
  path; they never lock it.
- **Editor.** Change any area, skill or activity. Create, duplicate, import and export curriculums, and
  give an area set lesson days.
- **Built-in curriculum (activities for ages 3 to 5 so far).** 102 skills with activities across seven subjects (math, reading & writing, science, social
  studies, art, music and PE), one folder per subject in [`curriculum/`](curriculum/README.md). Math also maps
  all 341 skills from kindergarten to 12th grade (activities to come), from Indiana's and Tennessee's
  standards, as two curricula: **Math (traditional)** and **Math (integrated)**. Each child follows one per
  subject. It was drafted by AI and has **not been reviewed by an educator**.
- **AI suggestions (optional).** "Suggest an activity" uses an OpenAI-compatible service, Google Gemini
  or Anthropic Claude with your own key. It sends the skill and an approximate age, never a child's
  name. The key stays in the browser.

## Where data is saved

The app always reads and writes a copy in the browser. You choose where that copy goes:

| Choice | What happens |
|---|---|
| **This device only** | Nothing is uploaded. Clearing browser data erases it, so save backups. |
| **Your Firebase** | Email sign-in and sync through your own Firebase project. |

The device-only password keeps children out. It does not encrypt anything.

### Teaching together and other devices

With Firebase, you can sign in on another phone or computer from **Settings → Add another phone or
computer → Create a login link** (a one-time QR code or link that expires in 10 minutes), or open
**Sign in from another device** on the welcome screen to paste it.

A partner or co-teacher can have their own sign-in and share everything: children, classrooms,
curriculums and records. Open **Settings → Teachers → Invite a teacher** and send them the link.
It works once, for 7 days. Children already in their account are added to yours. You can remove
them again in the same place.

If your project was set up before this, publish the new [`firestore.rules`](firestore.rules) first.

**Settings → Save backup** downloads children, curriculums and classrooms as one JSON file, and
**Restore backup** adds it back.

### Firebase setup

The app shows these steps when you choose Firebase:

1. Create a project at [console.firebase.google.com](https://console.firebase.google.com).
2. Turn on Email/Password sign-in under Authentication.
3. Create a Firestore database and publish the rules in [`firestore.rules`](firestore.rules).
4. Add a Web app and paste its config into Educate.

A build can ship with a project already filled in by setting `VITE_FIREBASE_API_KEY` and
`VITE_FIREBASE_PROJECT_ID`.

### Other storage

A storage plug-in is one file in `src/app/backends/`. See
[Add your own storage](docs/08-storage-plugins.md), or choose **Add your own storage** in the app for a
prompt to give a coding agent.

## Curriculum files

A curriculum is a JSON file with `"format": "educate/curriculum"`: **courses** (the areas) contain
**chapters** (one per level, from Up to 3 up to PhD), which list **lessons**. Each lesson teaches a **skill**, and skills
can require other skills. The types are in [`src/app/model.ts`](src/app/model.ts).

To make one, export an existing curriculum from the Editor, change it and import it.

The built-in curriculum is a small library in [`curriculum/`](curriculum/README.md): a folder per subject,
with one or more curricula in each. Swap, edit or add a single subject without touching the others. That README covers the format, levels, how
prerequisites work across subjects, and how to contribute.

## Project layout

| Path | Holds |
|---|---|
| `src/app/` | The app: screens, data rules and sync |
| `curriculum/` | The built-in curriculum: a folder per subject, one JSON file per curriculum (plus shared parts) |
| `scripts/math-tree.py` | Writes the K to 12 math tree in `curriculum/math/` from one table |
| `src/app/backends/` | Storage plug-ins |
| `src/ai/` | AI providers |
| `src/ui/` | Shared DOM helpers and effects |
| `src/docs/`, `docs/` | The `/docs/` page and the notes it shows |
| `test/` | Tests, including checks on the curriculum files |

## Design docs

[`docs/`](docs/README.md), also served at `/docs/`, describes a proposed next version. Apart from
storage plug-ins, the app does not follow it yet.

## Develop, test and deploy

```bash
npm install
npm run dev        # dev server at http://localhost:5183
npm run typecheck  # tsc --noEmit
npm test           # node --test "test/*.test.ts"
npm run build      # typecheck and build to ./dist
npm run deploy     # build, then cf deploy ./dist
```

Bump `CACHE` in `public/sw.js` when a cached file changes.

## License

Code is [MIT](LICENSE). Curriculums are CC BY 4.0 by default, and each one may choose another.
