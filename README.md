# school

Live at **https://school.davidp.dev**

A lifelong learning & homeschool manager shell built with **TypeScript + Vite** (PWA). No hardcoded learners or curriculums — create or import any person, load any custom branching skill-tree curriculum, personalize lessons with an LLM, seal immutable accomplishment records, and plug in your preferred storage backend.

## Architecture: Three Separated Data Shapes + Pluggable APIs

### 1. Person Storage API (`public/storage/registry.js`)
All mutable learner state is stored **per person** (isolated `school-person` documents: profile, daily/weekly activities, completions, skill progress, draft AI personalizations, journal notes, and a reference to their chosen curriculum).

Built-in providers:
- **Browser + File Export (`local-file`)**: Stores each person in `localStorage` (`school:v2:person:<id>`). Tracks unexported changes so you can export a person's `.json` file to persist permanently or import it on another device.
- **Firebase Cloud (`firebase`)**: Zero-SDK Firebase Auth REST + Cloud Firestore REST sync (`users/{uid}/people/{personId}`). Bring your own Firebase Web API Key and Project ID in Settings.

Anyone can add a custom storage backend by registering a provider on `window.SchoolAPI.personRegistry.register(provider)` implementing:
`listPeople()`, `loadPerson(id)`, `savePerson(person)`, `deletePerson(id)`, `exportPerson(id)`, `importPerson(raw)`.

### 2. Curriculum API (`public/storage/registry.js`)
Curriculums are stored **completely separately** from person progress and modeled as **lifelong branching skill trees (DAGs)** per subject.

Built-in providers:
- **Local Curriculums (`local-curriculum`)**: Import/export curriculum JSON files or author custom subject trees in `localStorage`.
- **Remote URL (`url-curriculum`)**: Connect to any HTTPS curriculum JSON URL and cache it offline.
- **Firebase Curriculums (`firebase-curriculum`)**: Sync shared curriculums via Firestore (`users/{uid}/curriculums/{id}`).

Anyone can register custom curriculum sources on `window.SchoolAPI.curriculumRegistry.register(provider)` implementing:
`listCurriculums()`, `loadCurriculum(id)`, `saveCurriculum(cur)`, `deleteCurriculum(id)`, `importCurriculum(raw)`, `exportCurriculum(id)`.

### 3. Accomplishment Record API (`school-record`, immutable proof ledger)
When a skill node or personalized lesson is completed and marked **Mastered**, an immutable snapshot (exact curriculum node + any AI personalization + completion date + evidence) is appended to the learner's **Accomplishment Record** with a **SHA-256 hash chain** (`prevHash` → `hash`). Once sealed, completed lessons are locked in the UI and cannot be altered. Export and verify records anytime from **Settings → Accomplishment Record**.

Built-in providers: `local-record` (`localStorage` + JSON export/import/verify) and `firebase-record` (Firestore `users/{uid}/records/{personId}`), extensible via `window.SchoolAPI.recordRegistry.register(provider)`.

### 4. AI / LLM Personalization Hookup (`public/ai/llm.js`)
Configure **OpenAI / Compatible** (OpenAI, OpenRouter, Groq, Ollama, LM Studio), **Google Gemini**, **Anthropic Claude**, or register a custom agent on `window.SchoolAPI.llm.registry.register(provider)`. API keys stay strictly in local browser storage and are never included in exported files.

## Lifelong Skill Tree Curriculum Format (`version: 3`)

Each subject defines a directed acyclic graph of skill nodes using `prerequisites` and optional `branch` tracks (e.g., Math branching from Algebra into Statistics, Linear Algebra, and Calculus). Older `version: 2` linear ladder files are automatically upgraded on import.

```json
{
  "format": "school-curriculum",
  "version": 3,
  "id": "my-lifelong-path",
  "name": "My Lifelong Path",
  "subjects": [
    {
      "id": "math",
      "name": "Mathematics",
      "color": "#3a86c8",
      "nodes": [
        { "id": "math-algebra", "title": "Algebra & Functions", "prerequisites": [], "branch": "Core", "publicFloor": { "age": 14, "grade": "Grade 8-9" } },
        { "id": "math-stats", "title": "Probability & Statistics", "prerequisites": ["math-algebra"], "branch": "Statistics Track" },
        { "id": "math-linalg", "title": "Linear Algebra", "prerequisites": ["math-algebra"], "branch": "Linear Algebra Track" },
        { "id": "math-calc", "title": "Calculus", "prerequisites": ["math-algebra"], "branch": "Calculus Track" }
      ]
    }
  ],
  "templates": [
    { "id": "t1", "title": "Math practice", "subject": "math", "minutes": 20, "days": [1, 2, 3, 4, 5] }
  ]
}
```

## Design docs

The design of the next version is in [`docs/`](docs/README.md), also served at `/docs/`.

## Develop / Test / Deploy

```bash
npm install
npm run dev        # Vite dev server with HMR at http://localhost:5183
npm run typecheck  # tsc --noEmit (strict TypeScript)
npm run build      # Typecheck + production bundle to ./dist
npm test           # node --test "test/*.test.ts"
npm run deploy     # Build + cf deploy ./dist
```

Bump `CACHE` in `public/sw.js` whenever any precached file changes.
