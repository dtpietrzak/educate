// The teacher's screen for doing activities together: today's subjects, and how each child got on.
import { h, type Child } from "../ui/dom.ts";
import { burst } from "../ui/fx.ts";
import * as M from "../models.ts";
import { assess, classroomDay, membersOf, progressToGoal, safeColor, type RoomKid, type RoomLesson, type SkillPlace, type Status } from "./model.ts";
import { avatar, fail, state, store, toast } from "./ui.ts";

// Subjects added by hand. Once marked they are on the record; until then, forgotten on reload.
let extra: { roomId: string; date: string; areas: string[] } = { roomId: "", date: "", areas: [] };

function record(kidId: string, p: SkillPlace, status: Status, e: Event): void {
  const kid = store.data().kids.find((k) => k.id === kidId);
  if (!kid) return;
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  assess(kid, p, status);
  try { store.saveKid(kid); } catch (err) { return fail(err); }
  if (status === "mastered") burst(r.left + r.width / 2, r.top);
  toast(status === "mastered" ? `⭐ ${kid.name} has got it` : `${kid.name} is practising it`);
  state.render();
}

/** How to run a task. */
const steps = (p: SkillPlace) => p.lesson.blocks.filter((b) => b.type === "offlineTask").map((b) => [
  h("p", { class: "steps" }, b.data.instructions),
  b.data.materials ? h("p", null, h("b", null, "Gather: "), String(b.data.materials)) : null,
  b.data.checklist.length ? [h("b", null, "They've got it when:"), h("ul", null, b.data.checklist.map((c: string) => h("li", null, c)))] : null,
]);

function marks(t: RoomKid) {
  const picked = (status: Status) => t.done && t.status === status;
  const button = (status: Status, label: string) => h("button", {
    class: "btn sm" + (status === "practicing" ? " ghost" : "") + (picked(status) ? " picked" : ""),
    "aria-pressed": String(picked(status)), "aria-label": `${t.kid.name}: ${label}`,
    onclick: (e: Event) => record(t.kid.id, t.place, status, e),
  }, label);
  return h("div", { class: "assess" },
    h("span", { class: "who" }, avatar(t.kid), t.kid.name),
    button("practicing", "◐ Needs practice"),
    button("mastered", "⭐ Got it"));
}

function lessonCard(l: RoomLesson) {
  const finished = l.kids.every((t) => t.done);
  const shared = l.kids[0].place;
  return h("section", { class: "card room-lesson", style: "--area:" + safeColor(l.course.color) },
    h("p", { class: "muted" }, `${finished ? "✅ " : ""}${l.course.icon} ${l.course.title}${l.must ? " · set for today" : ""}${l.split ? " · different tasks" : ""}`),
    l.split
      ? h("div", { class: "split" }, l.kids.map((t) => h("div", null, h("h3", null, `${t.place.skill.icon} ${t.place.skill.title}`), marks(t), steps(t.place))))
      : [h("h2", null, `${shared.skill.icon} ${shared.skill.title}`), steps(shared), l.kids.map(marks)],
  );
}

export function classroomView(): Child[] {
  const data = store.data();
  const room = data.classrooms.find((r) => r.id === state.roomId);
  if (!room) return [h("div", { class: "empty" }, "Open a classroom under Children.")];
  const doc = data.curriculums.find((c) => c.id === room.curriculumId);
  if (!doc) return [h("div", { class: "empty" }, `${room.name} has no curriculum. Pick one under Children.`)];

  const today = M.dateStr();
  if (extra.roomId !== room.id || extra.date !== today) extra = { roomId: room.id, date: today, areas: [] };
  const members = membersOf(room, data.kids);
  const away = new Set(store.away(today));
  const here = members.filter((k) => !away.has(k.id));
  const { lessons, more } = classroomDay(doc, here, today, extra.areas);

  return [
    h("h1", null, room.name),
    h("p", { class: "muted" }, "Tap a name if they aren't here today."),
    h("div", { class: "here" }, members.map((kid) => {
      const goal = progressToGoal(kid, today);
      const gone = away.has(kid.id);
      return h("button", {
        class: "chip" + (gone ? " away" : ""), "aria-pressed": String(!gone),
        onclick: () => {
          gone ? away.delete(kid.id) : away.add(kid.id);
          store.setAway(today, [...away]);
          state.render();
        },
      }, avatar(kid), kid.name, gone ? " · away" : ` · ${goal.today} of ${goal.perDay}`);
    })),
    lessons.map(lessonCard),
    here.length && !lessons.length ? h("div", { class: "empty" }, "Nothing left to do in this curriculum. 🎉") : null,
    more.length ? [
      h("h3", { class: "today-h" }, "Do another subject"),
      h("div", { class: "choose" }, more.map((c) => h("button", { class: "chip", onclick: () => { extra.areas.push(c.id); state.render(); } }, `${c.icon} ${c.title}`))),
    ] : null,
  ];
}
