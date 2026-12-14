// The screen for ages 3-5: pictures and voice, nothing to read, and a grown-up lock.
import { h, type Child } from "../ui/dom.ts";
import { burst } from "../ui/fx.ts";
import { choices, doneOn, finish, mark, places, progressToGoal, safeColor, statusOf, type Kid, type SkillPlace } from "./model.ts";
import { actions, avatar, backends, fail, field, modal, setUnlocked, state, store, toast } from "./ui.ts";
import { recoverModal } from "./auth.ts";

function say(text: string): void {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.85;
  u.pitch = 1.1;
  speechSynthesis.speak(u);
}

/** Leaves the child's locked screen and returns to the teacher view. */
function leaveKidMode(): void {
  store.setKidMode(null);
  open = null;
  setUnlocked(true);
  state.view = "kids";
  state.render();
}

const firstName = (kid: Kid) => kid.name.trim().split(/\s+/)[0] || kid.name;

/** Password off: a plain confirmation, so a grown-up's stray tap still doesn't leave. */
function confirmLeaveModal(kid: Kid): void {
  modal(`Leave ${firstName(kid)}'s account?`, (body, close) => {
    body.append(
      h("p", { class: "muted" }, "You'll go back to the teacher view."),
      actions(
        h("button", { class: "btn", type: "button", onclick: () => { close(); leaveKidMode(); } }, "Leave"),
        h("button", { class: "btn ghost", type: "button", onclick: close }, "Cancel"),
      ),
    );
  });
}

function unlockModal(kid: Kid): void {
  if (!store.prefs().requirePasswordToLeaveKid) return confirmLeaveModal(kid);
  modal("Grown-ups only", (body, close) => {
    // Password managers (iOS Keychain especially) pair a saved password with the username
    // in the same form. Without a username field they treat a lone password box as a new
    // password and offer to generate one. So the form carries the teacher's account name,
    // readonly and shown, with the same autocomplete hints as the sign-in form.
    const backend = backends.active()!;
    const account = backend.account();
    const user = h("input", {
      type: backend.identity.type === "email" ? "email" : "text",
      name: "username", id: "kid-exit-username", autocomplete: "username",
      value: account?.label ?? "", readonly: true, autocapitalize: "none", spellcheck: "false",
    });
    const pw = h("input", {
      type: "password", name: "password", id: "kid-exit-password", autocomplete: "current-password",
    });
    const submit = h("button", { class: "btn", type: "submit" }, "Unlock");
    const go = async (e: Event) => {
      e.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        if (!(await backend.verify(pw.value))) { pw.value = ""; submit.disabled = false; return toast("That's not the password"); }
      } catch (err) { submit.disabled = false; return fail(err); }
      close();
      leaveKidMode();
    };
    body.append(h("form", { method: "post", onsubmit: go },
      account ? field(backend.identity.label === "Email" ? "Teacher email" : "Teacher", user) : null,
      field("Teacher password", pw),
      actions(
        submit,
        h("button", { class: "btn ghost", type: "button", onclick: close }, "Back"),
      ),
      h("p", { class: "muted" }, "Forgotten it?"),
      h("button", { class: "btn ghost sm", type: "button", onclick: () => recoverModal(backends.active()!) }, "Reset password"),
    ));
    setTimeout(() => pw.focus(), 50);
  });
}

// The lesson on screen. Forgotten on reload, which lands back on the cards.
let open: { kidId: string; skillId: string } | null = null;

// Skill titles are written for the grown-up, so the child hears the kind of play instead.
const invite = (p: SkillPlace) =>
  "Let's do " + p.course.title.replace("&", "and").replace(/\bmy(self)?\b/gi, "your$1") + "! Go and get your grown-up.";

function show(next: typeof open): void {
  open = next;
  state.render();
  window.scrollTo(0, 0);
}

const lockButton = (kid: Kid) => h("button", { class: "lock", "aria-label": "Grown-ups", title: "Grown-ups", onclick: () => unlockModal(kid) }, "🔒");

/** A button that has to be held, so a child's stray tap doesn't count. */
function holdButton(cls: string, label: string, run: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => { clearTimeout(timer); timer = undefined; button.classList.remove("holding"); };
  const button = h("button", {
    class: "btn hold " + cls,
    onpointerdown: (e: PointerEvent) => {
      if (timer || (e.pointerType === "mouse" && e.button !== 0)) return;
      button.classList.add("holding");
      timer = setTimeout(() => { stop(); run(); }, 1000);
    },
    onpointerup: () => { if (timer) toast("Press and hold to save"); stop(); },
    onpointerleave: stop,
    onpointercancel: stop,
    oncontextmenu: (e: Event) => e.preventDefault(),
    // Keyboard and screen readers send a click with no pointer.
    onclick: (e: MouseEvent) => { if (!e.detail) run(); },
  }, label);
  return button;
}

function didIt(kid: Kid, p: SkillPlace, gotIt: boolean): void {
  const before = progressToGoal(kid);
  finish(kid, p);
  if (gotIt) mark(kid, p.skill.id, "mastered");
  try { store.saveKid(kid); } catch (e) { return fail(e); }
  const after = progressToGoal(kid);
  const reached = before.today < before.perDay && after.today >= after.perDay;
  say(reached ? "Hooray! You did it all today!" : "Great job!");
  burst(innerWidth / 2, innerHeight / 2);
  show(null);
}

/** One activity: a picture and voice for the child, the steps for the grown-up beside them. */
function lessonView(kid: Kid, p: SkillPlace): Child[] {
  return [
    h("header", { class: "kid-head" },
      h("button", { class: "kid-back", "aria-label": "Back", onclick: () => { if ("speechSynthesis" in window) speechSynthesis.cancel(); show(null); } }, "⬅️"),
      lockButton(kid),
    ),
    h("section", { class: "kid-lesson", style: "--area:" + safeColor(p.course.color) },
      h("button", { class: "kid-hero", "aria-label": "Hear it again", onclick: () => say(invite(p)) },
        h("span", { class: "big" }, p.skill.icon), h("span", null, "🔊")),
      h("div", { class: "kid-grownup" },
        h("p", { class: "muted" }, "For the grown-up · " + p.course.title),
        h("h2", null, p.skill.title),
        p.lesson.blocks.filter((b) => b.type === "offlineTask").map((b) => [
          h("p", { class: "steps" }, b.data.instructions),
          b.data.materials ? h("p", null, h("b", null, "Gather: "), b.data.materials) : null,
          b.data.checklist.length ? [h("b", null, "Got it when:"), h("ul", null, b.data.checklist.map((c: string) => h("li", null, c)))] : null,
        ]),
        h("p", { class: "muted" }, "When you've finished, press and hold:"),
        actions(
          holdButton("", "✓ We did it", () => didIt(kid, p, false)),
          holdButton("ghost", "⭐ Did it, and they've got it", () => didIt(kid, p, true)),
        ),
      ),
    ),
  ];
}

export function kidView(kid: Kid): Child[] {
  const doc = store.data().curriculums.find((c) => c.id === kid.curriculumId);
  const picks = doc ? choices(doc, kid) : [];
  const goal = progressToGoal(kid);
  const met = goal.today >= goal.perDay && !picks.some((p) => p.due);
  // A locked card is either done for today, or waiting behind today's lessons.
  const had = new Set(doc ? doneOn(kid).map((d) => d.areaId) : []);
  const stars = Object.values(kid.progress).filter((p) => p.status === "mastered").length;
  const first = kid.name.trim().split(/\s+/)[0];
  const current = doc && open?.kidId === kid.id ? places(doc).find((p) => p.skill.id === open!.skillId) : undefined;
  if (current) return lessonView(kid, current);

  return [
    h("header", { class: "kid-head" },
      h("button", { class: "kid-me", "aria-label": "Say hello", onclick: () => say(`Hi ${first}! You have ${stars} stars.`) },
        avatar(kid, true), h("h1", null, `Hi, ${first}!`)),
      lockButton(kid),
    ),
    h("div", { class: "kid-goal", role: "img", "aria-label": `${goal.today} of ${goal.perDay} done today` },
      Array.from({ length: goal.perDay }, (_, i) => h("span", { class: i < goal.today ? "on" : "" }, i < goal.today ? "⭐" : "")),
      goal.today > goal.perDay ? h("b", null, "+" + (goal.today - goal.perDay)) : null),
    h("div", { class: "kid-week", role: "img", "aria-label": `${goal.days} of ${goal.daysPerWeek} days this week` },
      Array.from({ length: goal.daysPerWeek }, (_, i) => h("i", { class: i < goal.days ? "on" : "" }))),
    met ? h("button", { class: "kid-allDone", onclick: () => say("You did it all today! You can stop, or pick some more.") },
      "🎉 All done for today!") : null,
    h("div", { class: "kid-cards" },
      picks.map((p) => h("button", {
        class: "kid-card" + (statusOf(kid, p.skill.id) ? " doing" : "") + (p.locked ? " locked" : ""),
        style: "--area:" + safeColor(p.course.color),
        "aria-label": p.locked ? p.course.title + (had.has(p.course.id) ? ", done for now" : ", for later") : p.skill.title,
        onclick: (e: Event) => {
          if (p.locked) return say(had.has(p.course.id) ? "You did that one today. Pick a different one!" : "That one is for later. Pick a different one!");
          say(invite(p));
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          burst(r.left + r.width / 2, r.top + r.height / 2);
          show({ kidId: kid.id, skillId: p.skill.id });
        },
      }, h("span", { class: "big" }, p.locked && had.has(p.course.id) ? "✅" : p.skill.icon), h("span", null, p.course.icon))),
      picks.length ? null : h("div", { class: "kid-card done" }, h("span", { class: "big" }, "🎉")),
    ),
    h("div", { class: "kid-stars", "aria-label": `${stars} stars` }, stars ? "⭐".repeat(Math.min(stars, 40)) + (stars > 40 ? ` ${stars}` : "") : "✨"),
  ];
}
