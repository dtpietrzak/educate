// App shell: first run, teacher sign in, children, settings, and the locked child screen.
import "@fontsource-variable/fraunces/soft.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "../styles.css";
import "./app.css";
import { h, type Child } from "../ui/dom.ts";
import { initSky } from "../ui/sky.ts";
import { initSquish } from "../ui/fx.ts";
import * as M from "../models.ts";
import { nextUp, places, type Kid } from "./model.ts";
import { PREK_ID } from "./prek.ts";
import { actions, avatar, backends, closeModal, download, fail, field, modal, pickJson, setUnlocked, state, store, syncNow, toast, unlocked, type TeacherView } from "./ui.ts";
import { curriculumView, llm, openSkill } from "./curriculum.ts";
import { kidView } from "./kid.ts";
import { accountCards, authView, chooseView, openConnectLink, syncBadge } from "./auth.ts";

const app = document.getElementById("app")!;

// ---- Children ----

function kidModal(kid: Kid | null): void {
  const { curriculums, kids } = store.data();
  modal(kid ? `Edit ${kid.name}` : "Add a child", (body, close) => {
    let avatarPick = kid?.avatar ?? "🦊";
    let color: string = kid?.color ?? M.COLORS[(kids.length * 3 + 1) % M.COLORS.length];
    const name = h("input", { value: kid?.name ?? "", maxlength: 48 });
    const birth = h("input", { type: "date", value: kid?.birthdate ?? "", max: M.dateStr() });
    const cur = h("select", { value: kid?.curriculumId ?? (curriculums.some((c) => c.id === PREK_ID) ? PREK_ID : curriculums[0]?.id ?? "") },
      curriculums.map((c) => h("option", { value: c.id }, c.title)));
    const avatars = h("div", { class: "swatches" });
    const colors = h("div", { class: "swatches" });
    const draw = () => {
      avatars.replaceChildren(...M.AVATARS.filter(Boolean).map((a) => h("button", { type: "button", class: a === avatarPick ? "on" : "", "aria-label": a, onclick: () => { avatarPick = a; draw(); } }, a)));
      colors.replaceChildren(...M.COLORS.map((c) => h("button", { type: "button", class: c === color ? "on" : "", style: "background:" + c, "aria-label": "Colour " + c, onclick: () => { color = c; draw(); } })));
    };
    draw();
    body.append(
      field("Name", name), field("Birthday (picks what comes first)", birth), field("Curriculum", cur),
      h("div", { class: "muted" }, "Picture"), avatars, h("div", { class: "muted" }, "Colour"), colors,
      actions(
        h("button", { class: "btn", onclick: () => {
          if (!name.value.trim()) return toast("Name is required");
          try {
            store.saveKid({
              id: kid?.id ?? M.uid(), progress: kid?.progress ?? {}, log: kid?.log ?? [],
              name: name.value.trim(), birthdate: birth.value, avatar: avatarPick, color, curriculumId: cur.value,
            });
          } catch (e) { return fail(e); }
          close();
          state.render();
        } }, "Save"),
        h("button", { class: "btn ghost", onclick: close }, "Cancel"),
        kid ? h("button", { class: "btn danger", onclick: () => {
          if (!confirm(`Delete ${kid.name} and all their progress? Save a backup first if unsure.`)) return;
          store.deleteKid(kid.id);
          close();
          state.render();
        } }, "Delete") : null,
      ),
    );
  });
}

function startKid(kid: Kid): void {
  store.setKidMode(kid.id);
  setUnlocked(false);
  closeModal();
  state.render();
}

function ageText(kid: Kid): string {
  const a = M.ageOf({ birthdate: kid.birthdate });
  return a == null ? "Age not set" : `${a} year${a === 1 ? "" : "s"} old`;
}

function kidsView(): Child[] {
  const { kids, curriculums } = store.data();
  return [
    ...kids.map((kid) => {
      const doc = curriculums.find((c) => c.id === kid.curriculumId);
      const all = doc ? places(doc) : [];
      const got = all.filter((p) => kid.progress[p.skill.id]?.status === "mastered").length;
      const doing = all.filter((p) => kid.progress[p.skill.id]?.status === "practicing").length;
      return h("section", { class: "card" },
        h("div", { class: "card-h" },
          avatar(kid, true),
          h("div", { class: "grow" },
            h("h2", null, kid.name),
            h("div", { class: "muted" }, `${ageText(kid)} · ${doc ? doc.title : "no curriculum"}`),
            h("div", { class: "muted" }, `⭐ ${got} learned · ◐ ${doing} practising · ${all.length} skills`)),
          h("button", { class: "mini", "aria-label": "Edit " + kid.name, onclick: () => kidModal(kid) }, "✎"),
        ),
        h("div", { class: "bar" }, h("i", { style: `width:${all.length ? (got / all.length) * 100 : 0}%` })),
        doc ? h("h3", { class: "today-h" }, "To do together today") : null,
        doc ? nextUp(doc, kid).map((p) => h("button", { class: "today-row", onclick: () => openSkill(doc.id, p.skill.id, kid.id) },
          h("span", { class: "skill-icon" }, p.skill.icon),
          h("span", { class: "grow" }, h("b", null, p.skill.title), h("span", { class: "muted" }, p.course.title)),
          h("span", { "aria-hidden": "true" }, "›"))) : null,
        actions(h("button", { class: "btn", onclick: () => startKid(kid) }, `▶ Open ${kid.name}'s screen`)),
      );
    }),
    kids.length ? null : h("section", { class: "card" }, h("div", { class: "empty" }, "Add your first child to get started.")),
    actions(h("button", { class: kids.length ? "btn ghost" : "btn", onclick: () => kidModal(null) }, "+ Add a child")),
  ];
}

// ---- Settings ----

function settingsView(): Child[] {
  const cfg = llm.getConfig();
  const provider = h("select", { value: cfg.providerId }, llm.registry.list().map((p) => h("option", { value: p.id }, p.name)));
  const model = h("input", {});
  const base = h("input", {});
  const key = h("input", { type: "password", autocomplete: "off" });
  const fill = () => {
    const p = llm.registry.get(provider.value)!;
    const saved = llm.getConfig().providers[p.id] ?? {};
    model.value = saved.model ?? p.defaultConfig?.model ?? "";
    base.value = saved.baseUrl ?? p.defaultConfig?.baseUrl ?? "";
    key.value = saved.apiKey ?? "";
  };
  provider.addEventListener("change", fill);
  fill();

  const backend = backends.active()!;
  return [
    ...accountCards(backend),
    h("section", { class: "card" }, h("div", { class: "stack" },
      h("h2", null, "Backup"),
      h("p", { class: "muted" }, backend.remote
        ? "A file copy you control, as well as the synced one."
        : "Your children's progress lives only in this browser. Clearing browser data erases it, so save a backup now and then."),
      actions(
        h("button", { class: "btn", onclick: () => download(`school-backup-${M.dateStr()}.json`, store.backup()) }, "Save backup"),
        h("button", { class: "btn ghost", onclick: () => pickJson((raw) => {
          if (!confirm("Restore this backup? Children and curriculums with the same id are replaced.")) return;
          const n = store.restore(raw);
          toast(`Restored ${n.kids} children and ${n.curriculums} curriculums`);
          state.render();
        }) }, "Restore backup"),
      ),
    )),
    h("section", { class: "card" }, h("div", { class: "stack" },
      h("h2", null, "AI helper (optional)"),
      h("p", { class: "muted" }, "Used only when you press Suggest. It sends the skill and an age, never a child's name. The key stays in this browser."),
      field("Service", provider), field("Model", model), field("Address", base), field("API key", key),
      actions(h("button", { class: "btn", onclick: () => {
        const all = llm.getConfig();
        llm.saveConfig({ ...all, providerId: provider.value, providers: { ...all.providers, [provider.value]: { model: model.value.trim(), baseUrl: base.value.trim(), apiKey: key.value.trim() } } });
        toast("Saved");
      } }, "Save AI settings")),
    )),
    h("p", { class: "muted" }, "The earlier version of the app, with its own separate data, is still at ", h("a", { href: "/classic.html" }, "classic"), "."),
  ];
}

// ---- Shell ----

function teacherView(): Child[] {
  const tabs: [TeacherView, string][] = [["kids", "Children"], ["curriculum", "Curriculum"], ["settings", "Settings"]];
  const views = { kids: kidsView, curriculum: curriculumView, settings: settingsView };
  return [
    h("div", { class: "topbar" },
      h("nav", { class: "teacher-tabs" }, tabs.map(([v, label]) => h("button", {
        class: state.view === v ? "on" : "", "aria-current": state.view === v ? "page" : null,
        onclick: () => { state.view = v; state.render(); window.scrollTo(0, 0); },
      }, label))),
      syncBadge(),
      h("button", { class: "btn ghost sm", onclick: () => { setUnlocked(false); state.render(); } }, "Lock"),
    ),
    ...views[state.view](),
  ];
}

function render(): void {
  const backend = backends.active();
  const account = backend?.account() ?? null;
  const owned = !!account && store.data().owner === account.id;
  const kidId = store.kidMode();
  const kid = kidId ? store.data().kids.find((k) => k.id === kidId) : null;
  let screen: string;
  let view: Child[];
  // A locked child screen stays locked whatever else changes.
  if (kid && backend && account) [screen, view] = ["kid", kidView(kid)];
  else if (!backend || state.choosing) [screen, view] = ["choose", chooseView()];
  else if (!account || !owned || !unlocked()) [screen, view] = ["auth", authView(backend)];
  else [screen, view] = [state.view, teacherView()];
  app.dataset.screen = screen;
  const y = window.scrollY;
  app.replaceChildren(...(view.flat().filter(Boolean) as Node[]));
  window.scrollTo(0, y);
}

state.render = render;
state.status = () => document.querySelector(".sync")?.replaceWith(syncBadge() ?? "");
// Don't wipe something half typed when changes arrive from another device.
state.refresh = () => { if (!document.activeElement?.matches("input, textarea, select")) render(); };
initSky();
initSquish();
const dlg = document.getElementById("dlg") as HTMLDialogElement;
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
// Another tab locked or unlocked.
window.addEventListener("storage", (e) => { if (e.key === "school:t1:kid" || e.key === "school:t1:backend") { closeModal(); render(); } });
window.addEventListener("online", () => void syncNow());
document.addEventListener("visibilitychange", () => { if (!document.hidden) void syncNow(); });
window.addEventListener("hashchange", openConnectLink);
render();
openConnectLink();
void syncNow();

if ((import.meta as any).env?.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
