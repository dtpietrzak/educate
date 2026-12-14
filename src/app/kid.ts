// The screen for ages 3-5: pictures and voice, nothing to read, and a grown-up lock.
import { h, type Child } from "../ui/dom.ts";
import { burst } from "../ui/fx.ts";
import { nextUp, safeColor, statusOf, type Kid } from "./model.ts";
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

function unlockModal(): void {
  modal("Grown-ups only", (body, close) => {
    const pw = h("input", { type: "password", autocomplete: "current-password" });
    const go = async (e: Event) => {
      e.preventDefault();
      try {
        if (!(await backends.active()!.verify(pw.value))) { pw.value = ""; return toast("That's not the password"); }
      } catch (err) { return fail(err); }
      store.setKidMode(null);
      setUnlocked(true);
      close();
      state.view = "kids";
      state.render();
    };
    body.append(h("form", { onsubmit: go },
      field("Teacher password", pw),
      actions(
        h("button", { class: "btn", type: "submit" }, "Unlock"),
        h("button", { class: "btn ghost", type: "button", onclick: close }, "Back"),
      ),
      h("p", { class: "muted" }, "Forgotten it?"),
      h("button", { class: "btn ghost sm", type: "button", onclick: () => recoverModal(backends.active()!) }, "Reset password"),
    ));
    setTimeout(() => pw.focus(), 50);
  });
}

export function kidView(kid: Kid): Child[] {
  const doc = store.data().curriculums.find((c) => c.id === kid.curriculumId);
  const picks = doc ? nextUp(doc, kid) : [];
  const stars = Object.values(kid.progress).filter((p) => p.status === "mastered").length;
  const first = kid.name.trim().split(/\s+/)[0];

  return [
    h("header", { class: "kid-head" },
      h("button", { class: "kid-me", "aria-label": "Say hello", onclick: () => say(`Hi ${first}! You have ${stars} stars.`) },
        avatar(kid, true), h("h1", null, `Hi, ${first}!`)),
      h("button", { class: "lock", "aria-label": "Grown-ups", title: "Grown-ups", onclick: unlockModal }, "🔒"),
    ),
    h("div", { class: "kid-cards" },
      picks.map((p) => h("button", {
        class: "kid-card" + (statusOf(kid, p.skill.id) ? " doing" : ""),
        style: "--area:" + safeColor(p.course.color),
        "aria-label": p.skill.title,
        onclick: (e: Event) => {
          // Skill titles are written for the grown-up, so the child hears the kind of play instead.
          say("Let's do " + p.course.title.replace("&", "and").replace(/\bmy(self)?\b/gi, "your$1") + "!");
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          burst(r.left + r.width / 2, r.top + r.height / 2);
        },
      }, h("span", { class: "big" }, p.skill.icon), h("span", null, p.course.icon))),
      picks.length ? null : h("div", { class: "kid-card done" }, h("span", { class: "big" }, "🎉")),
    ),
    h("div", { class: "kid-stars", "aria-label": `${stars} stars` }, stars ? "⭐".repeat(Math.min(stars, 40)) + (stars > 40 ? ` ${stars}` : "") : "✨"),
  ];
}
