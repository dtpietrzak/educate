// Pure data logic (no DOM). Unit-tested in Node.
export const SCHEMA = 1;
export const STATUSES = ["not_started", "practicing", "mastered"];
export const STATUS_LABEL = { not_started: "Not started", practicing: "Practicing", mastered: "Mastered" };
export const COLORS = ["#e4572e", "#f2a33a", "#e8c547", "#5fad56", "#2f9e8f", "#3a86c8", "#7b6cd9", "#c75fa3", "#8a6d5a", "#5c6b73"];
export const AVATARS = ["", "🦊", "🐻", "🐼", "🦁", "🐯", "🐸", "🐙", "🦄", "🐢", "🚀", "⚽", "🏎️", "🌈", "🦋"];
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function uid() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

const pad = (n) => String(n).padStart(2, "0");
export function dateStr(d = new Date()) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
export function parseDate(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
export function isDateStr(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseDate(s)); }
export function addDays(s, n) { const d = parseDate(s); d.setDate(d.getDate() + n); return dateStr(d); }
export function dow(s) { return parseDate(s).getDay(); }

// Age in years with a fraction (months), for comparing against public-school floors.
export function ageDecimal(kid, today = dateStr()) {
  if (isDateStr(kid.birthdate)) return (parseDate(today).getTime() - parseDate(kid.birthdate).getTime()) / (365.2425 * 86400000);
  return typeof kid.ageYears === "number" ? kid.ageYears : null;
}
export function ageOf(kid, today = dateStr()) {
  if (isDateStr(kid.birthdate)) {
    const b = parseDate(kid.birthdate), t = parseDate(today);
    let a = t.getFullYear() - b.getFullYear();
    if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) a--;
    return Math.max(0, a);
  }
  return typeof kid.ageYears === "number" ? kid.ageYears : null;
}

// A curriculum is competency-based: subjects, each with an ORDERED ladder of skills.
// Array order of skills within a subject = the ladder (easiest/first at the top).
// skill.publicFloor (optional) = { age, grade?, standard? }: the age (in years, decimals ok) by which
// public-school standards (e.g. Indiana) expect the skill to be mastered. Kids move up each ladder at their own pace.
export function defaultCurriculum() {
  return {
    name: "Placeholder (no curriculum loaded yet)",
    subjects: [
      { id: "literacy", name: "Literacy", color: "#e4572e" },
      { id: "math", name: "Math", color: "#3a86c8" },
      { id: "fine-motor", name: "Fine motor", color: "#c75fa3" },
      { id: "science", name: "Science & nature", color: "#5fad56" },
      { id: "social", name: "Social-emotional", color: "#f2a33a" },
      { id: "art-music", name: "Art & music", color: "#7b6cd9" },
      { id: "physical", name: "Physical", color: "#2f9e8f" },
    ],
    skills: [
      { id: "placeholder-1", subject: "literacy", title: "PLACEHOLDER rung 1 (floor age is a dummy value)", publicFloor: { age: 3, grade: "placeholder" }, placeholder: true },
      { id: "placeholder-2", subject: "literacy", title: "PLACEHOLDER rung 2 (floor age is a dummy value)", publicFloor: { age: 5, grade: "placeholder" }, placeholder: true },
      { id: "placeholder-3", subject: "literacy", title: "PLACEHOLDER rung 3 (floor age is a dummy value)", publicFloor: { age: 7, grade: "placeholder" }, placeholder: true },
    ],
    templates: [],
  };
}

export function defaultState() {
  const son = { id: uid(), name: "Son (5)", birthdate: "", ageYears: 5, color: COLORS[5], avatar: "" };
  const daughter = { id: uid(), name: "Daughter (3)", birthdate: "", ageYears: 3, color: COLORS[7], avatar: "" };
  const activities = [];
  for (const kid of [son, daughter]) {
    activities.push(
      { id: uid(), kidId: kid.id, title: "Sample activity: read together (edit me)", subject: "literacy", minutes: 15, days: [1, 2, 3, 4, 5], date: null, order: 1, notes: "" },
      { id: uid(), kidId: kid.id, title: "Sample activity: outside play (edit me)", subject: "physical", minutes: 20, days: [1, 2, 3, 4, 5], date: null, order: 2, notes: "" }
    );
  }
  return {
    format: "school-backup", schemaVersion: SCHEMA, createdAt: new Date().toISOString(),
    kids: [son, daughter], activities, completions: {}, skillProgress: {}, notes: [],
    curriculum: defaultCurriculum(), settings: { ...DEFAULT_SETTINGS },
  };
}

// ---- validation / migration ----
const arr = (x) => (Array.isArray(x) ? x : []);
const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const str = (x, d = "") => (typeof x === "string" ? x : d);

function normFloor(f) {
  if (!f || typeof f !== "object" || typeof f.age !== "number" || !isFinite(f.age)) return null;
  return { age: f.age, grade: str(f.grade), standard: str(f.standard) };
}
function normSkill(s, subject) {
  const out = { id: s.id, subject, title: s.title, description: str(s.description), publicFloor: normFloor(s.publicFloor) };
  if (s.placeholder) out.placeholder = true;
  if (s.custom) out.custom = true;
  return out;
}
function normTemplates(list) {
  return arr(list).filter((t) => t && typeof t.title === "string").map((t) => ({
    id: str(t.id) || uid(), title: t.title, subject: str(t.subject), minutes: Number(t.minutes) > 0 ? Number(t.minutes) : 10,
    days: arr(t.days).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
  }));
}
// Internal form (flat skills with a subject field, ladder order = array order within a subject).
export function normalizeCurriculum(c) {
  c = obj(c);
  return {
    name: str(c.name, "Curriculum"),
    subjects: arr(c.subjects).filter((s) => s && typeof s.id === "string").map((s) => ({ id: s.id, name: str(s.name, s.id), color: str(s.color, "#5c6b73") })),
    skills: arr(c.skills).filter((s) => s && typeof s.id === "string" && typeof s.title === "string").map((s) => normSkill(s, str(s.subject))),
    templates: normTemplates(c.templates),
  };
}

export const DEFAULT_SETTINGS = { riskWindowYears: 0.5 };
function normSettings(s) {
  s = obj(s);
  return { riskWindowYears: typeof s.riskWindowYears === "number" && s.riskWindowYears >= 0 && s.riskWindowYears <= 3 ? s.riskWindowYears : DEFAULT_SETTINGS.riskWindowYears };
}

export function normalize(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.kids)) throw new Error("This file is not a School backup (no kids list found).");
  if (typeof raw.schemaVersion === "number" && raw.schemaVersion > SCHEMA) throw new Error("This backup is from a newer version of the app.");
  const kids = raw.kids.filter((k) => k && typeof k.id === "string").map((k) => ({
    id: k.id, name: str(k.name, "Kid"), birthdate: isDateStr(k.birthdate) ? k.birthdate : "",
    ageYears: typeof k.ageYears === "number" ? k.ageYears : null, color: str(k.color, COLORS[4]), avatar: str(k.avatar),
  }));
  const kidIds = new Set(kids.map((k) => k.id));
  const activities = arr(raw.activities).filter((a) => a && typeof a.id === "string" && kidIds.has(a.kidId)).map((a, i) => ({
    id: a.id, kidId: a.kidId, title: str(a.title, "Activity"), subject: str(a.subject),
    minutes: Number(a.minutes) > 0 ? Math.round(Number(a.minutes)) : 10,
    days: arr(a.days).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6), date: isDateStr(a.date) ? a.date : null,
    order: typeof a.order === "number" ? a.order : i, notes: str(a.notes),
  }));
  const actIds = new Set(activities.map((a) => a.id));
  const completions = {};
  for (const [d, ids] of Object.entries(obj(raw.completions))) {
    if (!isDateStr(d)) continue;
    const keep = arr(ids).filter((id) => actIds.has(id));
    if (keep.length) completions[d] = [...new Set(keep)];
  }
  const skillProgress = {};
  for (const [kid, m] of Object.entries(obj(raw.skillProgress))) {
    if (!kidIds.has(kid)) continue;
    skillProgress[kid] = {};
    for (const [sid, v] of Object.entries(obj(m))) {
      if (v && STATUSES.includes(v.status) && v.status !== "not_started") skillProgress[kid][sid] = { status: v.status, date: isDateStr(v.date) ? v.date : dateStr() };
    }
  }
  const notes = arr(raw.notes).filter((n) => n && typeof n.id === "string" && kidIds.has(n.kidId) && isDateStr(n.date)).map((n) => ({
    id: n.id, kidId: n.kidId, date: n.date, subject: str(n.subject), text: str(n.text), createdAt: str(n.createdAt),
  }));
  return {
    format: "school-backup", schemaVersion: SCHEMA, createdAt: str(raw.createdAt, new Date().toISOString()),
    kids, activities, completions, skillProgress, notes,
    curriculum: raw.curriculum ? normalizeCurriculum(raw.curriculum) : defaultCurriculum(),
    settings: normSettings(raw.settings),
  };
}

// ---- curriculum packs (loadable from JSON) ----
// {
//   "format": "school-curriculum", "version": 2, "name": "...",
//   "subjects": [ { "id": "math", "name": "Math", "color": "#3a86c8",
//       "skills": [   // ORDERED ladder: first = earliest competency
//         { "id": "math-001", "title": "...", "description": "...",
//           "publicFloor": { "age": 5, "grade": "Kindergarten", "standard": "IN.K.NS.1" } } ] } ],
//   "templates": [ { "id": "...", "title": "...", "subject": "math", "minutes": 10, "days": [1,3] } ]   // optional
// }
export function validateCurriculum(p) {
  if (!p || typeof p !== "object" || p.format !== "school-curriculum") throw new Error('Not a curriculum file (needs "format": "school-curriculum").');
  if (p.version !== 2) throw new Error("Unsupported curriculum version (expected 2: subjects with nested ordered skills).");
  if (!Array.isArray(p.subjects)) throw new Error('Curriculum needs a "subjects" array.');
  const seen = new Set(), subs = new Set();
  for (const sub of p.subjects) {
    if (!sub || typeof sub.id !== "string") throw new Error("Every subject needs a string id.");
    if (subs.has(sub.id)) throw new Error("Duplicate subject id: " + sub.id);
    subs.add(sub.id);
    if (!Array.isArray(sub.skills)) throw new Error('Subject "' + sub.id + '" needs a "skills" array (its ordered ladder).');
    for (const s of sub.skills) {
      if (!s || typeof s.id !== "string" || typeof s.title !== "string") throw new Error("Every skill needs a string id and title.");
      if (seen.has(s.id)) throw new Error("Duplicate skill id: " + s.id);
      seen.add(s.id);
      if (s.publicFloor != null && !normFloor(s.publicFloor)) throw new Error('Skill "' + s.id + '": publicFloor needs a numeric "age".');
    }
  }
  return true;
}
function flattenPack(p) {
  const subjects = [], skills = [];
  for (const sub of p.subjects) {
    subjects.push({ id: sub.id, name: str(sub.name, sub.id), color: str(sub.color, "#5c6b73") });
    for (const s of sub.skills) skills.push(normSkill(s, sub.id));
  }
  return { name: str(p.name, "Curriculum"), subjects, skills, templates: normTemplates(p.templates) };
}
export function mergeCurriculum(state, pack) {
  validateCurriculum(pack);
  const inc = flattenPack(pack);
  const cur = state.curriculum;
  const removed = cur.skills.filter((s) => s.placeholder).map((s) => s.id);
  cur.skills = cur.skills.filter((s) => !s.placeholder);
  for (const kid of Object.keys(state.skillProgress)) for (const id of removed) delete state.skillProgress[kid][id];
  const existing = new Set(cur.skills.map((s) => s.id));
  let added = 0, updated = 0;
  for (const s of inc.skills) existing.has(s.id) ? updated++ : added++;
  for (const sub of inc.subjects) {
    const i = cur.subjects.findIndex((x) => x.id === sub.id);
    if (i >= 0) cur.subjects[i] = sub; else cur.subjects.push(sub);
  }
  // The pack's order defines each included subject's ladder; skills you added yourself stay at the end.
  const packSubjects = new Set(inc.subjects.map((s) => s.id)), packIds = new Set(inc.skills.map((s) => s.id));
  const kept = cur.skills.filter((s) => !packIds.has(s.id));
  const result = kept.filter((s) => !packSubjects.has(s.subject));
  for (const sub of inc.subjects) {
    result.push(...inc.skills.filter((s) => s.subject === sub.id), ...kept.filter((s) => s.subject === sub.id));
  }
  cur.skills = result;
  for (const t of inc.templates) {
    const i = cur.templates.findIndex((x) => x.id === t.id);
    if (i >= 0) cur.templates[i] = t; else cur.templates.push(t);
  }
  cur.name = inc.name;
  return { added, updated, removedPlaceholders: removed.length, templates: inc.templates.length };
}
export function exportCurriculum(state) {
  const c = state.curriculum;
  return {
    format: "school-curriculum", version: 2, name: c.name,
    subjects: c.subjects.map((s) => ({ ...s, skills: ladder(state, s.id).filter((k) => !k.placeholder).map((k) => { const o = { id: k.id, title: k.title }; if (k.description) o.description = k.description; if (k.publicFloor) o.publicFloor = k.publicFloor; return o; }) })),
    templates: c.templates,
  };
}

// ---- activities ----
export function activitiesForDay(state, kidId, date) {
  const d = dow(date);
  return state.activities
    .filter((a) => a.kidId === kidId && (a.date ? a.date === date : a.days.includes(d)))
    .sort((a, b) => a.order - b.order);
}
export function isDone(state, date, actId) { return (state.completions[date] || []).includes(actId); }
export function toggleDone(state, date, actId) {
  const list = state.completions[date] || (state.completions[date] = []);
  const i = list.indexOf(actId);
  if (i >= 0) list.splice(i, 1); else list.push(actId);
  if (!list.length) delete state.completions[date];
}
export function nextOrder(state, kidId) { return Math.max(0, ...state.activities.filter((a) => a.kidId === kidId).map((a) => a.order)) + 1; }
// Move an activity up (-1) or down (+1) among the activities shown for that kid/date.
export function moveActivity(state, kidId, date, actId, dir) {
  const list = activitiesForDay(state, kidId, date);
  const i = list.findIndex((a) => a.id === actId), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return false;
  // Renumber the visible list so ties never block a swap.
  const all = state.activities.filter((a) => a.kidId === kidId).sort((a, b) => a.order - b.order);
  all.forEach((a, n) => (a.order = n + 1));
  const x = list[i], y = list[j];
  [x.order, y.order] = [y.order, x.order];
  return true;
}
export function deleteActivity(state, actId) {
  state.activities = state.activities.filter((a) => a.id !== actId);
  for (const d of Object.keys(state.completions)) {
    state.completions[d] = state.completions[d].filter((id) => id !== actId);
    if (!state.completions[d].length) delete state.completions[d];
  }
}
export function deleteKid(state, kidId) {
  state.kids = state.kids.filter((k) => k.id !== kidId);
  for (const a of state.activities.filter((a) => a.kidId === kidId)) deleteActivity(state, a.id);
  state.notes = state.notes.filter((n) => n.kidId !== kidId);
  delete state.skillProgress[kidId];
}

// ---- skills & ladders ----
export function ladder(state, subjectId) { return state.curriculum.skills.filter((s) => s.subject === subjectId); }
export function skillStatus(state, kidId, skillId) { return (state.skillProgress[kidId] || {})[skillId] || { status: "not_started", date: null }; }
export function setSkillStatus(state, kidId, skillId, status, date = dateStr()) {
  const m = state.skillProgress[kidId] || (state.skillProgress[kidId] = {});
  if (status === "not_started") delete m[skillId]; else m[skillId] = { status, date };
}
// Move a skill up/down its subject's ladder.
export function moveSkill(state, skillId, dir) {
  const sk = state.curriculum.skills, i = sk.findIndex((s) => s.id === skillId);
  if (i < 0) return false;
  let j = i + dir;
  while (j >= 0 && j < sk.length && sk[j].subject !== sk[i].subject) j += dir;
  if (j < 0 || j >= sk.length) return false;
  [sk[i], sk[j]] = [sk[j], sk[i]];
  return true;
}

// ---- progress: position on each ladder vs the public-school floor ----
// position   = number of consecutive mastered skills from the bottom of the ladder
// overdue    = skills whose public floor age has passed but are not mastered   -> "behind"
// upcoming   = skills coming due within the risk window that are not even being practiced -> "at-risk"
// "ahead"    = next skill to learn is due later than the risk window (or ladder complete)
export const LEVEL_LABEL = { behind: "Behind", "at-risk": "At risk", "on-track": "On track", ahead: "Ahead", unknown: "No floor set" };
export function subjectStatus(state, kid, subject, today = dateStr()) {
  const skills = ladder(state, subject.id);
  if (!skills.length) return null;
  const age = ageDecimal(kid, today), win = (state.settings && state.settings.riskWindowYears) ?? DEFAULT_SETTINGS.riskWindowYears;
  const st = (s) => skillStatus(state, kid.id, s.id).status;
  let position = 0;
  while (position < skills.length && st(skills[position]) === "mastered") position++;
  const frontier = skills[position] || null;
  const fl = (s) => (s.publicFloor && !s.placeholder ? s.publicFloor.age : null); // placeholder floors are dummy values: never flag
  let expectedPos = 0;
  skills.forEach((s, i) => { if (fl(s) != null && age != null && fl(s) <= age) expectedPos = i + 1; });
  const overdue = age == null ? [] : skills.filter((s) => fl(s) != null && fl(s) <= age && st(s) !== "mastered");
  const upcoming = age == null ? [] : skills.filter((s) => fl(s) != null && fl(s) > age && fl(s) <= age + win && st(s) === "not_started");
  let level = "unknown";
  if (age != null && skills.some((s) => fl(s) != null)) {
    if (overdue.length) level = "behind";
    else if (upcoming.length) level = "at-risk";
    else if (!frontier || (fl(frontier) != null && fl(frontier) > age + win)) level = "ahead";
    else level = "on-track";
  }
  return {
    subject, skills, age, position, expectedPos, frontier, overdue, upcoming, level, total: skills.length,
    mastered: skills.filter((s) => st(s) === "mastered").length, practicing: skills.filter((s) => st(s) === "practicing").length,
  };
}
export function progress(state, kid, today = dateStr()) {
  return state.curriculum.subjects.map((s) => subjectStatus(state, kid, s, today)).filter(Boolean);
}
export function flagged(state, kid, today = dateStr()) { return progress(state, kid, today).filter((r) => r.level === "behind" || r.level === "at-risk"); }

// ---- days logged / streak ----
export function daysLogged(state, kidId) {
  const set = new Set();
  const mine = new Set(state.activities.filter((a) => a.kidId === kidId).map((a) => a.id));
  for (const [d, ids] of Object.entries(state.completions)) if (ids.some((id) => mine.has(id))) set.add(d);
  for (const n of state.notes) if (n.kidId === kidId) set.add(n.date);
  for (const v of Object.values(state.skillProgress[kidId] || {})) set.add(v.date);
  return set;
}
export function streak(state, kidId, today = dateStr()) {
  const days = daysLogged(state, kidId);
  let d = days.has(today) ? today : addDays(today, -1), current = 0;
  while (days.has(d)) { current++; d = addDays(d, -1); }
  let longest = 0, run = 0, prev = null;
  for (const x of [...days].sort()) { run = prev && addDays(prev, 1) === x ? run + 1 : 1; longest = Math.max(longest, run); prev = x; }
  return { current, longest, total: days.size };
}
export function activitiesDoneLast7(state, kidId, today = dateStr()) {
  const mine = new Set(state.activities.filter((a) => a.kidId === kidId).map((a) => a.id));
  let n = 0;
  for (let i = 0; i < 7; i++) n += (state.completions[addDays(today, -i)] || []).filter((id) => mine.has(id)).length;
  return n;
}
