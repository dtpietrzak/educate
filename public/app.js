import * as S from "./store.js";
import * as DB from "./db.js";

let state;
const ui = {
  view: localStorage.getItem("school:view") || "today",
  kid: localStorage.getItem("school:kid") || "all",
  date: S.dateStr(), planDay: new Date().getDay(), reorder: false, jsubject: "",
};
const app = document.getElementById("app");
const dlg = document.getElementById("dlg");

// ---------- tiny DOM helper (text is always set as text nodes, never HTML) ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k === "value") value = v;
    else if (k === "checked") el.checked = true;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; el.append(c.nodeType ? c : String(c)); }
  if (value !== undefined) el.value = value;
  return el;
}
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600);
}
function commit() { DB.save(state).catch((e) => toast("Could not save: " + e.message)); render(); }
function confirmBox(msg) { return window.confirm(msg); }

// ---------- lookups ----------
const kidById = (id) => state.kids.find((k) => k.id === id);
const subj = (id) => state.curriculum.subjects.find((s) => s.id === id);
function avatar(kid, lg) {
  return h("span", { class: "avatar" + (lg ? " lg" : ""), style: "background:" + kid.color, "aria-hidden": "true" }, kid.avatar || (kid.name || "?").trim().charAt(0).toUpperCase());
}
function tag(subjectId) {
  const s = subj(subjectId);
  return s ? h("span", { class: "tag", style: "background:" + s.color }, s.name) : null;
}
function activeKids() {
  if (ui.kid === "all") return state.kids;
  const k = kidById(ui.kid);
  return k ? [k] : state.kids;
}
function oneKid() { return kidById(ui.kid) || state.kids[0]; } // views that need a single kid
function setKid(id) { ui.kid = id; localStorage.setItem("school:kid", id); render(); }
function setView(v) { ui.view = v; localStorage.setItem("school:view", v); window.scrollTo(0, 0); render(); }
function ageLabel(k) { const a = S.ageOf(k); return a == null ? "" : a + (a === 1 ? " year old" : " years old"); }
function longDate(d) { return S.parseDate(d).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }); }

// ---------- modal ----------
function modal(title, build) {
  const close = () => { if (dlg.open) dlg.close(); };
  const body = h("div", { class: "dlg" }, h("h2", null, title));
  build(body, close);
  dlg.replaceChildren(body);
  if (!dlg.open) dlg.showModal();
}
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
const field = (label, input) => h("label", { class: "f" }, label, input);

// ---------- chrome ----------
function header(title, sub) {
  return h("div", { class: "top" },
    h("div", null, h("h1", null, title), sub ? h("div", { class: "sub" }, sub) : null),
    h("button", { class: "icon-btn", "aria-label": "Settings", onclick: () => setView("settings") }, "⚙️"));
}
function kidBar(allowAll) {
  if (!allowAll && ui.kid === "all") ui.kid = state.kids[0] ? state.kids[0].id : "all";
  const chips = [];
  if (allowAll) chips.push(h("button", { class: "chip plain" + (ui.kid === "all" ? " on" : ""), onclick: () => setKid("all") }, "Everyone"));
  for (const k of state.kids) chips.push(h("button", { class: "chip" + (ui.kid === k.id ? " on" : ""), onclick: () => setKid(k.id) }, avatar(k), k.name));
  return h("div", { class: "kidbar", role: "tablist" }, chips);
}
function nav() {
  const items = [["today", "☀️", "Today"], ["plan", "🗓️", "Plan"], ["skills", "✅", "Skills"], ["journal", "📝", "Journal"], ["progress", "📊", "Progress"]];
  return h("nav", { class: "tabs" }, h("div", { class: "in" }, items.map(([v, i, l]) =>
    h("button", { class: ui.view === v ? "on" : "", onclick: () => setView(v), "aria-current": ui.view === v ? "page" : null }, h("span", null, i), l))));
}

// ---------- activity rows / editor ----------
function reorderBtns(kidId, date, a, list, i) {
  return [
    h("button", { class: "mini", "aria-label": "Move up", disabled: i === 0, onclick: () => { S.moveActivity(state, kidId, date, a.id, -1); commit(); } }, "▲"),
    h("button", { class: "mini", "aria-label": "Move down", disabled: i === list.length - 1, onclick: () => { S.moveActivity(state, kidId, date, a.id, 1); commit(); } }, "▼"),
  ];
}
function editActivity(a, defaults) {
  const isNew = !a;
  const d = a || Object.assign({ title: "", subject: "", minutes: 15, days: [1, 2, 3, 4, 5], date: null, notes: "", kidId: state.kids[0].id }, defaults);
  modal(isNew ? "Add activity" : "Edit activity", (body, close) => {
    const title = h("input", { value: d.title, placeholder: "e.g. Read together", maxlength: 120 });
    const kid = h("select", { value: d.kidId }, state.kids.map((k) => h("option", { value: k.id }, k.name)));
    const sub = h("select", { value: d.subject }, [h("option", { value: "" }, "(no subject)")].concat(state.curriculum.subjects.map((s) => h("option", { value: s.id }, s.name))));
    const mins = h("input", { type: "number", min: 1, max: 600, inputmode: "numeric", value: d.minutes });
    const notes = h("input", { value: d.notes, placeholder: "Optional details" });
    const days = new Set(d.days);
    let once = !!d.date;
    const date = h("input", { type: "date", value: d.date || ui.date });
    const dayRow = h("div", { class: "days" });
    const drawDays = () => dayRow.replaceChildren(...S.DAY_NAMES.map((n, i) => h("button", { type: "button", class: days.has(i) ? "on" : "", "aria-pressed": String(days.has(i)), onclick: () => { days.has(i) ? days.delete(i) : days.add(i); drawDays(); } }, n)));
    drawDays();
    const dateWrap = h("div", null, field("Date", date));
    const weekWrap = h("div", null, h("div", { class: "muted" }, "Repeats weekly on"), dayRow);
    const sched = h("select", { value: once ? "once" : "weekly", onchange: () => { once = sched.value === "once"; sync(); } },
      h("option", { value: "weekly" }, "Repeats every week"), h("option", { value: "once" }, "One time only"));
    const sync = () => { dateWrap.style.display = once ? "" : "none"; weekWrap.style.display = once ? "none" : ""; };
    sync();
    body.append(field("Activity", title), field("For", kid), field("Subject", sub), field("Minutes (estimate)", mins), field("Schedule", sched), weekWrap, dateWrap, field("Notes", notes));
    const save = h("button", { class: "btn", onclick: () => {
      if (!title.value.trim()) { title.focus(); return toast("Give the activity a name"); }
      if (!once && days.size === 0) return toast("Pick at least one day");
      const rec = isNew ? { id: S.uid(), order: 0 } : a;
      Object.assign(rec, { title: title.value.trim(), kidId: kid.value, subject: sub.value, minutes: Math.max(1, Math.round(Number(mins.value) || 10)), notes: notes.value.trim(),
        days: once ? [] : [...days].sort(), date: once ? (S.isDateStr(date.value) ? date.value : ui.date) : null });
      if (isNew || rec.kidId !== d.kidId) rec.order = S.nextOrder(state, rec.kidId);
      if (isNew) state.activities.push(rec);
      close(); commit();
    } }, "Save");
    const acts = h("div", { class: "actions" }, save, h("button", { class: "btn ghost", onclick: close }, "Cancel"));
    if (!isNew) acts.append(h("button", { class: "btn danger", onclick: () => { if (confirmBox("Delete this activity and its checkmarks?")) { S.deleteActivity(state, a.id); close(); commit(); } } }, "Delete"));
    body.append(acts);
  });
}

// ---------- Today ----------
function flagBanners() {
  const msgs = [];
  for (const k of activeKids()) {
    const f = S.flagged(state, k);
    const bad = f.filter((r) => r.level === "behind").map((r) => r.subject.name), risk = f.filter((r) => r.level === "at-risk").map((r) => r.subject.name);
    if (bad.length) msgs.push(k.name + ": behind the public floor in " + bad.join(", "));
    else if (risk.length) msgs.push(k.name + ": watch " + risk.join(", ") + " (floor skill coming due)");
  }
  return msgs.length ? [h("button", { class: "banner warnbox linkish", onclick: () => setView("progress") }, "⚠ " + msgs.join(" · ") + " — tap for details")] : [];
}
function viewToday() {
  const isToday = ui.date === S.dateStr();
  const out = [header("Today", longDate(ui.date)), kidBar(true), ...flagBanners()];
  out.push(h("div", { class: "datebar" },
    h("button", { class: "icon-btn", "aria-label": "Previous day", onclick: () => { ui.date = S.addDays(ui.date, -1); render(); } }, "‹"),
    h("div", { class: "grow" }, isToday ? "Today" : longDate(ui.date)),
    isToday ? null : h("button", { class: "btn ghost", onclick: () => { ui.date = S.dateStr(); render(); } }, "Today"),
    h("button", { class: "icon-btn", "aria-label": "Next day", onclick: () => { ui.date = S.addDays(ui.date, 1); render(); } }, "›")));
  out.push(h("div", { class: "actions", style: "margin:0 0 4px" },
    h("button", { class: "btn ghost", "aria-pressed": String(ui.reorder), onclick: () => { ui.reorder = !ui.reorder; render(); } }, ui.reorder ? "Done reordering" : "Reorder")));
  for (const k of activeKids()) {
    const list = S.activitiesForDay(state, k.id, ui.date);
    const total = list.reduce((n, a) => n + a.minutes, 0);
    const doneList = list.filter((a) => S.isDone(state, ui.date, a.id));
    const doneMin = doneList.reduce((n, a) => n + a.minutes, 0);
    const card = h("section", { class: "card" },
      h("div", { class: "card-h" }, avatar(k, true), h("div", { class: "grow" }, h("h2", null, k.name),
        h("div", { class: "muted" }, list.length ? doneList.length + " of " + list.length + " done · " + doneMin + " / " + total + " min" : "Nothing planned"))));
    if (!list.length) card.append(h("div", { class: "empty" }, "No activities for this day. Add one below, or set a weekly schedule in Plan."));
    list.forEach((a, i) => {
      const done = S.isDone(state, ui.date, a.id);
      card.append(h("div", { class: "row" + (done ? " done" : "") },
        ui.reorder ? null : h("button", { class: "check" + (done ? " on" : ""), role: "checkbox", "aria-checked": String(done), "aria-label": (done ? "Mark not done: " : "Mark done: ") + a.title, onclick: () => { S.toggleDone(state, ui.date, a.id); commit(); } }, done ? "✓" : ""),
        h("div", { class: "grow" }, h("div", { class: "title" }, a.title), h("div", { class: "muted" }, tag(a.subject), a.minutes + " min", a.date ? " · one time" : "", a.notes ? " · " + a.notes : "")),
        ui.reorder ? reorderBtns(k.id, ui.date, a, list, i) : null,
        h("button", { class: "mini", "aria-label": "Edit " + a.title, onclick: () => editActivity(a) }, "✎")));
    });
    card.append(h("div", { class: "actions" },
      h("button", { class: "btn ghost", onclick: () => editActivity(null, { kidId: k.id, date: ui.date, days: [] }) }, "+ Add activity"),
      h("button", { class: "btn ghost", onclick: () => addNote({ kidId: k.id, date: ui.date }) }, "+ Note")));
    out.push(card);
  }
  return out;
}

// ---------- Plan (weekly recurring schedule) ----------
function viewPlan() {
  const k = oneKid();
  const out = [header("Weekly plan", "Repeating schedule"), kidBar(false)];
  if (!k) return out.concat(h("div", { class: "empty" }, "Add a kid in Settings first."));
  const dayHas = (d) => state.activities.filter((a) => a.kidId === k.id && !a.date && a.days.includes(d)).length;
  out.push(h("div", { class: "days" }, S.DAY_NAMES.map((n, i) => h("button", { class: ui.planDay === i ? "on" : "", onclick: () => { ui.planDay = i; render(); } }, n, h("small", null, dayHas(i) + " act.")))));
  // pick the next real date with this weekday so ordering helpers work on real dates
  let d = S.dateStr(); while (S.dow(d) !== ui.planDay) d = S.addDays(d, 1);
  const list = state.activities.filter((a) => a.kidId === k.id && !a.date && a.days.includes(ui.planDay)).sort((a, b) => a.order - b.order);
  const card = h("section", { class: "card" }, h("div", { class: "card-h" }, avatar(k, true), h("div", { class: "grow" }, h("h2", null, k.name + " · " + ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][ui.planDay]), h("div", { class: "muted" }, list.reduce((n, a) => n + a.minutes, 0) + " min planned"))));
  if (!list.length) card.append(h("div", { class: "empty" }, "Nothing scheduled on this day."));
  list.forEach((a, i) => card.append(h("div", { class: "row" },
    h("div", { class: "grow" }, h("div", { class: "title" }, a.title), h("div", { class: "muted" }, tag(a.subject), a.minutes + " min · " + a.days.map((x) => S.DAY_NAMES[x]).join(" "))),
    reorderBtns(k.id, d, a, list, i),
    h("button", { class: "mini", "aria-label": "Edit " + a.title, onclick: () => editActivity(a) }, "✎"))));
  card.append(h("div", { class: "actions" },
    h("button", { class: "btn", onclick: () => editActivity(null, { kidId: k.id, days: [ui.planDay] }) }, "+ Add activity"),
    state.curriculum.templates.length ? h("button", { class: "btn ghost", onclick: () => pickTemplate(k) }, "From curriculum…") : null));
  out.push(card);
  const once = state.activities.filter((a) => a.kidId === k.id && a.date && a.date >= S.dateStr()).sort((a, b) => a.date.localeCompare(b.date));
  if (once.length) out.push(h("section", { class: "card" }, h("h2", null, "Upcoming one-time"), once.map((a) => h("div", { class: "row" },
    h("div", { class: "grow" }, h("div", { class: "title" }, a.title), h("div", { class: "muted" }, longDate(a.date) + " · " + a.minutes + " min")),
    h("button", { class: "mini", "aria-label": "Edit", onclick: () => editActivity(a) }, "✎")))));
  return out;
}
function pickTemplate(k) {
  modal("Add from curriculum", (body, close) => {
    for (const t of state.curriculum.templates) body.append(h("div", { class: "row" },
      h("div", { class: "grow" }, h("div", { class: "title" }, t.title), h("div", { class: "muted" }, tag(t.subject), t.minutes + " min")),
      h("button", { class: "btn ghost", onclick: () => { state.activities.push({ id: S.uid(), kidId: k.id, title: t.title, subject: t.subject, minutes: t.minutes, days: t.days.length ? t.days : [ui.planDay], date: null, order: S.nextOrder(state, k.id), notes: "" }); commit(); toast("Added"); } }, "Add")));
    body.append(h("div", { class: "actions" }, h("button", { class: "btn ghost", onclick: close }, "Close")));
  });
}

// ---------- Skills ----------
function floorText(sk) {
  const f = sk.publicFloor;
  if (!f) return "";
  return "Public floor: age " + f.age + (f.grade ? " · " + f.grade : "") + (f.standard ? " · " + f.standard : "");
}
function editSkill(sk, subjectId) {
  const isNew = !sk;
  modal(isNew ? "Add a skill" : "Edit skill", (body, close) => {
    const title = h("input", { value: sk ? sk.title : "", placeholder: "e.g. Counts to 20", maxlength: 160 });
    const sub = h("select", { value: sk ? sk.subject : (subjectId || "") }, [h("option", { value: "" }, "(no subject)")].concat(state.curriculum.subjects.map((s) => h("option", { value: s.id }, s.name))));
    const f = (sk && sk.publicFloor) || {};
    const age = h("input", { type: "number", min: 0, max: 19, step: "0.25", inputmode: "decimal", value: f.age == null ? "" : f.age, placeholder: "e.g. 5" });
    const grade = h("input", { value: f.grade || "", placeholder: "e.g. Kindergarten (Indiana)", maxlength: 60 });
    body.append(field("Skill", title), field("Subject", sub),
      h("div", { class: "muted" }, "Optional public-school floor: the age by which public standards expect this skill to be mastered. Used to flag subjects at risk of falling behind."),
      field("Public floor age (years)", age), field("Public floor label", grade));
    const acts = h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => {
      if (!title.value.trim()) return toast("Give the skill a name");
      const floor = age.value === "" ? null : { age: Number(age.value), grade: grade.value.trim(), standard: (f.standard || "") };
      if (isNew) state.curriculum.skills.push({ id: "custom-" + S.uid(), subject: sub.value, title: title.value.trim(), description: "", publicFloor: floor, custom: true });
      else { sk.title = title.value.trim(); sk.subject = sub.value; sk.publicFloor = floor; delete sk.placeholder; }
      close(); commit();
    } }, "Save"), h("button", { class: "btn ghost", onclick: close }, "Cancel"));
    if (!isNew) acts.append(h("button", { class: "btn danger", onclick: () => { if (confirmBox("Remove this skill (and its progress for everyone)?")) {
      state.curriculum.skills = state.curriculum.skills.filter((s) => s.id !== sk.id);
      for (const m of Object.values(state.skillProgress)) delete m[sk.id];
      close(); commit(); } } }, "Remove"));
    body.append(acts);
  });
}
// A strip with one segment per rung (mastered / practicing / not started) and a line at the public floor.
function ladderStrip(r, kidId) {
  const kids = [];
  r.skills.forEach((sk, i) => {
    const s = S.skillStatus(state, kidId, sk.id).status;
    kids.push(h("i", { class: s, style: s === "mastered" ? "background:" + r.subject.color : s === "practicing" ? "background:" + r.subject.color + ";opacity:.45" : null, title: sk.title }));
    if (i + 1 === r.expectedPos) kids.push(h("b", { class: "floorline", title: "Public-school floor for this age" }));
  });
  return h("div", { class: "strip", role: "img", "aria-label": r.subject.name + ": rung " + r.position + " of " + r.total + ", public floor at rung " + r.expectedPos }, kids);
}
function badge(level) { return h("span", { class: "lvl lvl-" + level }, S.LEVEL_LABEL[level]); }
function viewSkills() {
  const k = oneKid();
  const out = [header("Skills", state.curriculum.name), kidBar(false)];
  if (!k) return out.concat(h("div", { class: "empty" }, "Add a kid in Settings first."));
  if (state.curriculum.skills.some((s) => s.placeholder)) out.push(h("div", { class: "banner" }, "These are placeholder items only. Real skill ladders will be loaded later from a curriculum JSON file (Settings → Curriculum). You can also add your own skills here."));
  out.push(h("div", { class: "actions", style: "margin:0" },
    h("button", { class: "btn ghost", "aria-pressed": String(!!ui.ladderEdit), onclick: () => { ui.ladderEdit = !ui.ladderEdit; render(); } }, ui.ladderEdit ? "Done ordering" : "Reorder ladders"),
    h("button", { class: "btn ghost", onclick: () => editSkill(null) }, "+ Add skill")));
  const known = new Set(state.curriculum.subjects.map((s) => s.id));
  const subjects = state.curriculum.subjects.concat(state.curriculum.skills.some((s) => !known.has(s.subject)) ? [{ id: "", name: "Other", color: "#5c6b73" }] : []);
  let any = false;
  for (const sub of subjects) {
    const list = state.curriculum.skills.filter((s) => (sub.id === "" ? !known.has(s.subject) : s.subject === sub.id));
    if (!list.length) continue;
    any = true;
    const r = S.subjectStatus(state, k, { ...sub, id: sub.id }, S.dateStr());
    const card = h("section", { class: "card" },
      h("div", { class: "card-h" }, h("h2", { class: "grow" }, sub.name), r ? badge(r.level) : null),
      r ? ladderStrip(r, k.id) : null,
      r ? h("div", { class: "muted" }, "Rung " + r.position + " of " + r.total + " mastered in order") : null);
    list.forEach((sk, i) => {
      const cur = S.skillStatus(state, k.id, sk.id);
      const overdue = r && r.overdue.includes(sk);
      card.append(h("div", { class: "row", style: "align-items:flex-start" },
        h("div", { class: "rung" }, String(i + 1)),
        h("div", { class: "grow" }, h("div", { class: "title" }, sk.title),
          sk.description ? h("div", { class: "muted" }, sk.description) : null,
          sk.publicFloor ? h("div", { class: "muted" + (overdue ? " warn" : "") }, (overdue ? "⚠ Past public floor · " : "") + floorText(sk)) : null,
          cur.date ? h("div", { class: "muted" }, S.STATUS_LABEL[cur.status] + " since " + longDate(cur.date)) : null,
          h("div", { class: "seg", role: "group", "aria-label": "Status of " + sk.title }, S.STATUSES.map((st) =>
            h("button", { class: (cur.status === st ? "on " : "") + st, "aria-pressed": String(cur.status === st), onclick: () => { S.setSkillStatus(state, k.id, sk.id, st); commit(); } }, S.STATUS_LABEL[st])))),
        ui.ladderEdit ? [
          h("button", { class: "mini", "aria-label": "Move up", disabled: i === 0, onclick: () => { S.moveSkill(state, sk.id, -1); commit(); } }, "▲"),
          h("button", { class: "mini", "aria-label": "Move down", disabled: i === list.length - 1, onclick: () => { S.moveSkill(state, sk.id, 1); commit(); } }, "▼")] : null,
        h("button", { class: "mini", "aria-label": "Edit skill", onclick: () => editSkill(sk) }, "✎")));
    });
    card.append(h("div", { class: "actions" }, h("button", { class: "btn ghost", onclick: () => editSkill(null, sub.id) }, "+ Add to " + sub.name)));
    out.push(card);
  }
  if (!any) out.push(h("div", { class: "empty" }, "No skills yet."));
  return out;
}

// ---------- Journal ----------
function addNote(defaults, existing) {
  const n = existing || Object.assign({ kidId: state.kids[0].id, date: S.dateStr(), subject: "", text: "" }, defaults);
  modal(existing ? "Edit note" : "New note", (body, close) => {
    const kid = h("select", { value: n.kidId }, state.kids.map((k) => h("option", { value: k.id }, k.name)));
    const date = h("input", { type: "date", value: n.date });
    const sub = h("select", { value: n.subject }, [h("option", { value: "" }, "(no subject)")].concat(state.curriculum.subjects.map((s) => h("option", { value: s.id }, s.name))));
    const text = h("textarea", { placeholder: "What happened? What did they love, or find hard?" }, n.text);
    body.append(field("Kid", kid), field("Date", date), field("Subject tag (optional)", sub), field("Note", text));
    const acts = h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => {
      if (!text.value.trim()) return toast("Write something first");
      if (!S.isDateStr(date.value)) return toast("Pick a date");
      const rec = existing || { id: S.uid(), createdAt: new Date().toISOString() };
      Object.assign(rec, { kidId: kid.value, date: date.value, subject: sub.value, text: text.value.trim() });
      if (!existing) state.notes.push(rec);
      close(); commit();
    } }, "Save"), h("button", { class: "btn ghost", onclick: close }, "Cancel"));
    if (existing) acts.append(h("button", { class: "btn danger", onclick: () => { if (confirmBox("Delete this note?")) { state.notes = state.notes.filter((x) => x.id !== existing.id); close(); commit(); } } }, "Delete"));
    body.append(acts);
  });
}
function viewJournal() {
  const out = [header("Journal", "Notes & observations"), kidBar(true)];
  const filter = h("select", { "aria-label": "Filter by subject", value: ui.jsubject, onchange: (e) => { ui.jsubject = e.target.value; render(); } },
    [h("option", { value: "" }, "All subjects")].concat(state.curriculum.subjects.map((s) => h("option", { value: s.id }, s.name))));
  out.push(h("div", { class: "actions", style: "margin:0" },
    h("button", { class: "btn", onclick: () => addNote(ui.kid === "all" ? {} : { kidId: ui.kid }) }, "+ New note"), filter));
  const ids = new Set(activeKids().map((k) => k.id));
  const notes = state.notes.filter((n) => ids.has(n.kidId) && (!ui.jsubject || n.subject === ui.jsubject))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  if (!notes.length) out.push(h("div", { class: "empty" }, "No notes yet."));
  for (const n of notes) {
    const k = kidById(n.kidId);
    out.push(h("section", { class: "card" },
      h("div", { class: "card-h" }, avatar(k), h("div", { class: "grow" }, h("b", null, k.name), h("div", { class: "muted" }, longDate(n.date), " ", tag(n.subject))),
        h("button", { class: "mini", "aria-label": "Edit note", onclick: () => addNote(null, n) }, "✎")),
      h("div", { style: "white-space:pre-wrap;overflow-wrap:anywhere" }, n.text)));
  }
  return out;
}

// ---------- Progress ----------
function ageText(a) { if (a == null) return "age unknown"; const y = Math.floor(a), m = Math.floor((a - y) * 12); return y + "y" + (m ? " " + m + "m" : ""); }
function viewProgress() {
  const out = [header("Progress", "Position on each ladder vs the public floor"), kidBar(true)];
  for (const k of activeKids()) {
    const st = S.streak(state, k.id), rows = S.progress(state, k), bad = rows.filter((r) => r.level === "behind"), risk = rows.filter((r) => r.level === "at-risk");
    const card = h("section", { class: "card" },
      h("div", { class: "card-h" }, avatar(k, true), h("div", { class: "grow" }, h("h2", null, k.name), h("div", { class: "muted" }, "Age " + ageText(S.ageDecimal(k))))),
      bad.length || risk.length ? h("div", { class: "banner warnbox" },
        bad.length ? h("div", null, "⚠ Behind the public floor: ", h("b", null, bad.map((r) => r.subject.name).join(", "))) : null,
        risk.length ? h("div", null, "Watch (a floor skill comes due within " + Math.round(state.settings.riskWindowYears * 12) + " months): ", h("b", null, risk.map((r) => r.subject.name).join(", "))) : null) : null,
      h("div", { class: "stats" },
        h("div", { class: "stat" }, h("b", null, (st.current ? "🔥 " : "") + st.current), h("span", null, "day streak")),
        h("div", { class: "stat" }, h("b", null, st.total), h("span", null, "days logged")),
        h("div", { class: "stat" }, h("b", null, S.activitiesDoneLast7(state, k.id)), h("span", null, "activities, last 7 days"))),
      h("div", { class: "muted" }, "Longest streak: " + st.longest + " day" + (st.longest === 1 ? "" : "s") + ". A day counts when an activity is checked off, a note is written, or a skill is updated."));
    if (!rows.length) card.append(h("div", { class: "empty" }, "No skills to show yet."));
    for (const r of rows) {
      card.append(h("div", { style: "margin-top:14px" },
        h("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:8px" }, h("b", null, r.subject.name), badge(r.level)),
        ladderStrip(r, k.id),
        h("div", { class: "muted" }, "You: rung " + r.position + " of " + r.total + " · " + r.mastered + " mastered, " + r.practicing + " practicing" + (r.frontier ? " · next: " + r.frontier.title : " · ladder complete")),
        r.level === "unknown" ? h("div", { class: "muted" }, "Set public floor ages on this subject's skills to compare.") : h("div", { class: "muted" }, "Public floor at " + ageText(r.age) + ": rung " + r.expectedPos + (r.position >= r.expectedPos ? " (" + (r.position - r.expectedPos) + " rung" + (r.position - r.expectedPos === 1 ? "" : "s") + " ahead of it)" : "")),
        r.overdue.length ? h("div", { class: "muted warn" }, "Behind on: " + r.overdue.map((s) => s.title).join("; ")) : null,
        !r.overdue.length && r.upcoming.length ? h("div", { class: "muted" }, "Coming due soon: " + r.upcoming.map((s) => s.title).join("; ")) : null));
    }
    if (rows.length) card.append(h("div", { class: "muted", style: "margin-top:10px" }, "Strip: one block per skill in ladder order (solid = mastered, light = practicing). The black line marks where public-school standards put a child this age."));
    out.push(card);
  }
  return out;
}

// ---------- Settings ----------
function editKid(k) {
  const isNew = !k;
  const d = k || { name: "", birthdate: "", ageYears: 4, color: S.COLORS[state.kids.length % S.COLORS.length], avatar: "" };
  modal(isNew ? "Add a kid" : "Edit " + d.name, (body, close) => {
    let color = d.color, av = d.avatar;
    const name = h("input", { value: d.name, maxlength: 40, placeholder: "Name" });
    const bd = h("input", { type: "date", value: d.birthdate || "", max: S.dateStr() });
    const age = h("input", { type: "number", min: 0, max: 19, inputmode: "numeric", value: d.ageYears == null ? "" : d.ageYears });
    const sw = h("div", { class: "swatches" }), avs = h("div", { class: "swatches" });
    const draw = () => {
      sw.replaceChildren(...S.COLORS.map((c) => h("button", { type: "button", class: c === color ? "on" : "", style: "background:" + c, "aria-label": "Color " + c, onclick: () => { color = c; draw(); } })));
      avs.replaceChildren(...S.AVATARS.map((a) => h("button", { type: "button", class: a === av ? "on" : "", "aria-label": a || "Use initial", onclick: () => { av = a; draw(); } }, a || "Aa")));
    };
    draw();
    body.append(field("Name", name), field("Birthdate (optional)", bd), field("Age in years (used when no birthdate)", age), h("div", { class: "muted" }, "Color"), sw, h("div", { class: "muted" }, "Avatar"), avs);
    const acts = h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => {
      if (!name.value.trim()) return toast("Name is required");
      const rec = k || { id: S.uid() };
      Object.assign(rec, { name: name.value.trim(), birthdate: bd.value || "", ageYears: age.value === "" ? null : Number(age.value), color, avatar: av });
      if (!k) { state.kids.push(rec); ui.kid = rec.id; }
      close(); commit();
    } }, "Save"), h("button", { class: "btn ghost", onclick: close }, "Cancel"));
    if (k) acts.append(h("button", { class: "btn danger", onclick: () => {
      if (state.kids.length <= 1) return toast("Keep at least one kid");
      if (confirmBox("Delete " + k.name + " and all their activities, notes and skill progress? Export a backup first if unsure.")) { S.deleteKid(state, k.id); if (ui.kid === k.id) ui.kid = "all"; close(); commit(); } } }, "Delete"));
    body.append(acts);
  });
}
function download(name, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function pickFile(onText) {
  const inp = h("input", { type: "file", accept: "application/json,.json", style: "display:none" });
  inp.addEventListener("change", async () => { const f = inp.files[0]; inp.remove(); if (f) { try { await onText(await f.text(), f.name); } catch (e) { toast(e.message); } } });
  document.body.append(inp); inp.click();
}
function importAny(text) {
  let raw;
  try { raw = JSON.parse(text); } catch (e) { throw new Error("That file is not valid JSON."); }
  if (raw && raw.format === "school-curriculum") {
    S.validateCurriculum(raw);
    if (!confirmBox('Load curriculum "' + raw.name + '" (' + raw.subjects.reduce((n, s) => n + s.skills.length, 0) + " skills in " + raw.subjects.length + " subjects)? Existing progress is kept; placeholder skills are replaced.")) return;
    const r = S.mergeCurriculum(state, raw);
    commit(); toast("Curriculum loaded: " + r.added + " new, " + r.updated + " updated skills");
    return;
  }
  const next = S.normalize(raw);
  if (!confirmBox("Replace ALL data on this device with this backup (" + next.kids.length + " kids, " + next.notes.length + " notes)?")) return;
  state = next; ui.kid = "all"; commit(); toast("Backup restored");
}
function viewSettings() {
  const out = [h("div", { class: "top" }, h("div", null, h("h1", null, "Settings"), h("div", { class: "sub" }, "Kids, backup & curriculum")), h("button", { class: "btn ghost", onclick: () => setView("today") }, "Done"))];
  out.push(h("section", { class: "card" }, h("h2", null, "Kids"),
    state.kids.map((k) => h("div", { class: "row" }, avatar(k, true), h("div", { class: "grow" }, h("div", null, k.name), h("div", { class: "muted" }, ageLabel(k))), h("button", { class: "mini", "aria-label": "Edit " + k.name, onclick: () => editKid(k) }, "✎"))),
    h("div", { class: "actions" }, h("button", { class: "btn ghost", onclick: () => editKid(null) }, "+ Add kid"))));
  out.push(h("section", { class: "card" }, h("h2", null, "Backup"),
    h("p", { class: "muted" }, "Everything is stored only on this device (in the browser). Export a backup regularly, and use it to move to another phone or tablet."),
    h("div", { class: "actions" },
      h("button", { class: "btn", onclick: () => { download("school-backup-" + S.dateStr() + ".json", state); toast("Backup downloaded"); } }, "Export backup"),
      h("button", { class: "btn ghost", onclick: () => pickFile((t) => importAny(t)) }, "Import backup"))));
  const c = state.curriculum;
  out.push(h("section", { class: "card" }, h("h2", null, "Curriculum"),
    h("p", { class: "muted" }, c.name + " · " + c.subjects.length + " subjects · " + c.skills.length + " skills · " + c.templates.length + " activity templates"),
    h("p", { class: "muted" }, "Competency-based: each subject is an ordered ladder of skills, each with an optional public-school floor age. Ladders and activity templates load from a curriculum JSON file (format: school-curriculum, version 2). Loading one adds or updates skills by id and keeps all progress."),
    h("div", { class: "actions" },
      h("button", { class: "btn", onclick: () => pickFile((t) => importAny(t)) }, "Load curriculum JSON"),
      h("button", { class: "btn ghost", onclick: () => { download("school-curriculum.json", S.exportCurriculum(state)); } }, "Export curriculum JSON")),
    field("Flag a skill as “at risk” when its public floor is due within", h("select", { value: String(state.settings.riskWindowYears), onchange: (e) => { state.settings.riskWindowYears = Number(e.target.value); commit(); } },
      [["0.25", "3 months"], ["0.5", "6 months"], ["1", "12 months"]].map(([v, l]) => h("option", { value: v }, l))))));
  out.push(h("section", { class: "card" }, h("h2", null, "Danger zone"),
    h("div", { class: "actions" }, h("button", { class: "btn danger", onclick: () => { if (confirmBox("Erase everything on this device and start fresh?") && confirmBox("Really erase all data? This cannot be undone.")) { state = S.defaultState(); ui.kid = "all"; commit(); toast("Reset"); } } }, "Erase all data"))));
  return out;
}

// ---------- render ----------
function render() {
  const views = { today: viewToday, plan: viewPlan, skills: viewSkills, journal: viewJournal, progress: viewProgress, settings: viewSettings };
  const v = views[ui.view] || viewToday;
  const keep = window.scrollY;
  app.replaceChildren(...v().filter(Boolean));
  if (ui.view !== "settings") app.append(nav()); else app.append(nav());
  window.scrollTo(0, keep);
}

async function init() {
  const raw = await DB.load();
  try { state = raw ? S.normalize(raw) : S.defaultState(); } catch (e) { state = S.defaultState(); }
  if (!raw) DB.save(state);
  render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // Roll the "today" date over if the app stays open past midnight.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && ui.view === "today" && ui.date !== S.dateStr() && ui.date === ui.lastToday) { ui.date = S.dateStr(); } ui.lastToday = S.dateStr(); render(); });
  ui.lastToday = S.dateStr();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}
window.__school = { get state() { return state; } };
init();
