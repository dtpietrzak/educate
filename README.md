# school

Live at **https://school.davidp.dev**

A homeschool manager PWA (v1 shell). Everything is stored in the browser (IndexedDB) and works offline once installed. No backend, no accounts, no build step. **Curriculum content is placeholder only** (3 dummy skills); real content loads later from a JSON file.

## Model: competency-based, not year-based

- **Subjects**, each with an **ordered ladder of skills** (competencies). A kid's status per skill: not started / practicing / mastered (with date). Kids move up each ladder at their own pace.
- Each skill may carry an optional **publicFloor**: `{ age, grade?, standard? }` = the age by which public-school standards (e.g. Indiana) expect it mastered.
- **Progress** compares each kid's position on each ladder against the floor for their age and flags subjects:
  - **Behind**: a skill whose floor age has passed isn't mastered.
  - **At risk**: no overdue skill, but an unstarted skill is due within the risk window (default 6 months; Settings).
  - **On track** / **Ahead**: working on the next skill / next skill isn't due within the window.
- Placeholder skills' floors are dummy values and never flag anything.

## Screens

Today (per-kid checklist, add/edit/reorder, one-time or weekly) · Plan (weekly recurring schedule) · Skills (ladders, reorder, edit floors) · Journal (notes tagged by subject) · Progress (position vs floor, streak, days logged) · Settings (kids, backup, curriculum).

## Backup

Settings → Export backup / Import backup (JSON, `format: school-backup`). Use it to move between devices.

## Curriculum JSON (Settings → Load curriculum JSON)

```json
{
  "format": "school-curriculum", "version": 2, "name": "My curriculum",
  "subjects": [
    { "id": "math", "name": "Math", "color": "#3a86c8",
      "skills": [
        { "id": "math-001", "title": "…", "description": "…",
          "publicFloor": { "age": 5, "grade": "Kindergarten", "standard": "IN.K.NS.1" } }
      ] }
  ],
  "templates": [ { "id": "t1", "title": "Counting game", "subject": "math", "minutes": 10, "days": [1, 3] } ]
}
```

Array order within a subject = ladder order. Loading adds/updates skills by id, keeps all progress, and removes the placeholder skills. "Export curriculum JSON" writes the current ladders in the same format.

## Develop / deploy

```bash
npm install
npm run dev      # http://localhost:5183
npm test         # store + IndexedDB tests (node:test, fake-indexeddb)
npm run deploy   # cf deploy ./public  (assets-only Worker "school", domain school.davidp.dev)
```

Bump `CACHE` in `public/sw.js` whenever any precached file changes.
