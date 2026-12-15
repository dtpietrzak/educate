// App shell: first run, teacher sign in, children, settings, and the locked child screen.
import "@fontsource-variable/fraunces/soft.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "../styles.css";
import "./app.css";
import { h, type Child } from "../ui/dom.ts";
import { initSky } from "../ui/sky.ts";
import { initSquish } from "../ui/fx.ts";
import * as M from "../models.ts";
import { DEFAULT_GOAL, membersOf, places, progressToGoal, type Classroom, type Kid } from "./model.ts";
import { PREK_ID } from "./builtin.ts";
import "./builtin-files.ts";
import { actions, avatar, backends, closeModal, currentKid, currentModalKey, download, fail, field, modal, passwordField, pickJson, setUnlocked, state, store, syncNow, toast, unlocked, type TeacherView } from "./ui.ts";
import { curriculumView, llm, showSkillModal } from "./curriculum.ts";
import { treesView } from "./trees.ts";
import { todayLessons, weekView } from "./week.ts";
import { forecastView } from "./forecast-view.ts";
import { kidView } from "./kid.ts";
import { openPlacement, placementSummary } from "./placement-view.ts";
import { setUpPlacement } from "./placement.ts";
import { classroomView } from "./classroom.ts";
import { accountCards, authView, chooseView, hasPendingConnect, openConnectLink, pendingConnectView, syncBadge } from "./auth.ts";
import { currentRoute, href, initRouter, linkClick, navigate, routeTitle, type Route } from "./router.ts";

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
    const goal = kid?.goal ?? DEFAULT_GOAL;
    const count = (value: number, max: number) => h("select", { value: String(value) },
      Array.from({ length: max }, (_, i) => h("option", { value: String(i + 1) }, String(i + 1))));
    const perDay = count(goal.perDay, 6);
    const daysPerWeek = count(goal.daysPerWeek, 7);
    const avatars = h("div", { class: "swatches" });
    const colors = h("div", { class: "swatches" });
    const draw = () => {
      avatars.replaceChildren(...M.AVATARS.filter(Boolean).map((a) => h("button", { type: "button", class: a === avatarPick ? "on" : "", "aria-label": a, onclick: () => { avatarPick = a; draw(); } }, a)));
      colors.replaceChildren(...M.COLORS.map((c) => h("button", { type: "button", class: c === color ? "on" : "", style: "background:" + c, "aria-label": "Color " + c, onclick: () => { color = c; draw(); } })));
    };
    draw();
    body.append(
      field("Name", name), field("Birthday (picks what comes first)", birth), field("Curriculum", cur),
      field("Activities in a day", perDay), field("Days in a week", daysPerWeek),
      h("div", { class: "muted" }, "Picture"), avatars, h("div", { class: "muted" }, "Color"), colors,
      actions(
        h("button", { class: "btn", onclick: () => {
          if (!name.value.trim()) return toast("Name is required");
          const saved: Kid = {
            ...(kid ?? {}),
            id: kid?.id ?? M.uid(), progress: kid?.progress ?? {}, log: kid?.log ?? [], done: kid?.done ?? [],
            goal: { perDay: Number(perDay.value), daysPerWeek: Number(daysPerWeek.value) },
            name: name.value.trim(), birthdate: birth.value, avatar: avatarPick, color, curriculumId: cur.value,
          };
          // A new child starts each subject at the level for their age, with 3 placement questions for day one.
          const doc = !kid ? curriculums.find((c) => c.id === cur.value) : undefined;
          const placed = doc ? setUpPlacement(doc, saved).length > 0 : false;
          try { store.saveKid(saved); } catch (e) { return fail(e); }
          close();
          state.render();
          if (placed) openPlacement(saved.id);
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
  closeModal(true);
  navigate({ screen: "kid", kidId: kid.id });
}

function ageText(kid: Kid): string {
  const a = M.ageOf({ birthdate: kid.birthdate });
  return a == null ? "Age not set" : `${a} year${a === 1 ? "" : "s"} old`;
}

// ---- Classrooms ----

function roomModal(room: Classroom | null): void {
  const { curriculums, kids } = store.data();
  modal(room ? `Edit ${room.name}` : "Add a classroom", (body, close) => {
    const picked = new Set(room?.kidIds);
    const name = h("input", { value: room?.name ?? "", maxlength: 48, placeholder: "e.g. Morning group" });
    const cur = h("select", { value: room?.curriculumId ?? (curriculums.some((c) => c.id === PREK_ID) ? PREK_ID : curriculums[0]?.id ?? "") },
      curriculums.map((c) => h("option", { value: c.id }, c.title)));
    const members = h("div", { class: "check-list" }, kids.map((k) => {
      const box = h("input", { type: "checkbox", checked: picked.has(k.id), onchange: () => { box.checked ? picked.add(k.id) : picked.delete(k.id); } });
      return h("label", null, box, `${k.avatar} ${k.name}`);
    }));
    body.append(
      field("Name", name), field("Curriculum for doing together", cur),
      h("div", { class: "muted" }, "Who is in it"),
      kids.length ? members : h("div", { class: "muted" }, "No children yet. Add them, then come back."),
      actions(
        h("button", { class: "btn", onclick: () => {
          if (!name.value.trim()) return toast("Name is required");
          try {
            store.saveClassroom({ id: room?.id ?? M.uid(), name: name.value.trim(), curriculumId: cur.value, kidIds: [...picked] });
          } catch (e) { return fail(e); }
          close();
          state.render();
        } }, "Save"),
        h("button", { class: "btn ghost", onclick: close }, "Cancel"),
        room ? h("button", { class: "btn danger", onclick: () => {
          if (!confirm(`Delete the classroom ${room.name}? The children and their progress are kept.`)) return;
          store.deleteClassroom(room.id);
          close();
          state.render();
        } }, "Delete") : null,
      ),
    );
  });
}

function roomCards(): Child[] {
  const { classrooms, kids, curriculums } = store.data();
  return classrooms.map((room) => {
    const members = membersOf(room, kids);
    const doc = curriculums.find((c) => c.id === room.curriculumId);
    const target: Route = { screen: "classroom", roomId: room.id };
    return h("section", { class: "card" },
      h("div", { class: "card-h" },
        h("div", { class: "grow" },
          h("h2", null, room.name),
          h("div", { class: "muted" }, `Classroom · ${doc ? doc.title : "no curriculum"}`)),
        h("button", { class: "mini", "aria-label": "Edit " + room.name, onclick: () => roomModal(room) }, "✎"),
      ),
      h("div", { class: "used-by" }, members.length
        ? members.map((k) => h("span", { class: "chip" }, avatar(k), k.name))
        : h("span", { class: "muted" }, "Nobody in it yet. Press ✎ to add children.")),
      actions(members.length && doc
        ? h("a", { class: "btn", href: href(target), onclick: linkClick(target) }, "▶ Open classroom screen")
        : h("button", { class: "btn", disabled: true }, "▶ Open classroom screen")),
    );
  });
}

function kidsView(): Child[] {
  const { kids, curriculums } = store.data();
  return [
    ...roomCards(),
    ...kids.map((kid) => {
      const goal = progressToGoal(kid);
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
            h("div", { class: "muted" }, `⭐ ${got} learned · ◐ ${doing} practicing · ${all.length} skills`)),
          h("button", { class: "mini", "aria-label": "Edit " + kid.name, onclick: () => kidModal(kid) }, "✎"),
        ),
        h("div", { class: "bar" }, h("i", { style: `width:${all.length ? (got / all.length) * 100 : 0}%` })),
        h("div", null, h("b", null, `Today ${goal.today} of ${goal.perDay}`), goal.today >= goal.perDay ? " 🎉 done" : "",
          ` · This week ${goal.days} of ${goal.daysPerWeek} days`),
        doc ? placementSummary(doc, kid) : null,
        doc ? todayLessons(doc, kid) : null,
        actions(h("button", { class: "btn", onclick: () => startKid(kid) }, `▶ Open ${kid.name}'s screen`),
          doc ? h("button", { class: "btn ghost", onclick: () => openPlacement(kid.id) }, "🧭 Placement") : null),
      );
    }),
    kids.length ? null : h("section", { class: "card" }, h("div", { class: "empty" }, "Add your first child to get started.")),
    actions(
      h("button", { class: kids.length ? "btn ghost" : "btn", onclick: () => kidModal(null) }, "+ Add a child"),
      kids.length ? h("button", { class: "btn ghost", onclick: () => roomModal(null) }, "+ Add a classroom") : null,
    ),
  ];
}

// ---- Settings ----

/** Whether leaving a child's locked screen asks for the teacher password. Kept on this device. */
function childLockCard(): HTMLElement {
  const box = h("input", { type: "checkbox", checked: store.prefs().requirePasswordToLeaveKid, onchange: (e: Event) => {
    const next = (e.currentTarget as HTMLInputElement).checked;
    store.setPref("requirePasswordToLeaveKid", next);
    toast(next ? "Leaving a child's account will ask for your password" : "Leaving a child's account will only ask you to confirm");
  } });
  return h("section", { class: "card" }, h("div", { class: "stack" },
    h("h2", null, "Child accounts"),
    h("label", { class: "tick-row" }, box, h("span", null, "Require password to leave a child's account")),
    h("p", { class: "muted" }, "When this is off, leaving a child's account asks you to confirm instead of asking for your password. This setting stays on this device."),
  ));
}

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
    childLockCard(),
    h("section", { class: "card" }, h("div", { class: "stack" },
      h("h2", null, "Backup"),
      h("p", { class: "muted" }, backend.remote
        ? "A file copy you control, as well as the synced one."
        : "Your children's progress lives only in this browser. Clearing browser data erases it, so save a backup now and then."),
      actions(
        h("button", { class: "btn", onclick: () => download(`educate-backup-${M.dateStr()}.json`, store.backup()) }, "Save backup"),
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
      field("Service", provider), field("Model", model), field("Address", base), field("API key", passwordField(key)),
      actions(h("button", { class: "btn", onclick: () => {
        const all = llm.getConfig();
        llm.saveConfig({ ...all, providerId: provider.value, providers: { ...all.providers, [provider.value]: { model: model.value.trim(), baseUrl: base.value.trim(), apiKey: key.value.trim() } } });
        toast("Saved");
      } }, "Save AI settings")),
    )),
  ];
}

// ---- Shell ----

/** The pages that show one child at a time. */
const PER_CHILD: TeacherView[] = ["week", "trees", "forecast", "editor"];

/** Shows the child in view. With more than one, it opens a list of the others. */
function childPicker(): HTMLElement {
  const current = currentKid();
  const others = store.data().kids.filter((k) => k.id !== current?.id);
  const pick = (k: Kid) => {
    state.trackKidId = k.id;
    let next: Route;
    if (state.view === "week") {
      next = { screen: "week", kidId: k.id, ...(state.weekDay ? { day: state.weekDay } : {}) };
    } else if (state.view === "trees") {
      const sameCurriculum = k.curriculumId === current?.curriculumId;
      next = {
        screen: "trees",
        kidId: k.id,
        ...(sameCurriculum && state.treeAreaId ? { areaId: state.treeAreaId } : {}),
        ...(sameCurriculum && state.treeAreaId && state.treeLevel ? { level: state.treeLevel } : {}),
      };
    } else if (state.view === "forecast") {
      next = { screen: "forecast", kidId: k.id };
    } else {
      // The editor follows to the curriculum this child uses.
      state.curriculumId = k.curriculumId;
      state.areaId = "";
      next = { screen: "editor", kidId: k.id, ...(k.curriculumId ? { curriculumId: k.curriculumId } : {}) };
    }
    navigate(next, { scroll: false });
  };
  return h("div", { class: "child-picker" },
    !current || !PER_CHILD.includes(state.view) ? null
      : !others.length ? h("span", { class: "chip" }, avatar(current), current.name)
      : [
          h("button", { class: "chip", "aria-label": `Child: ${current.name}. Change child`, popovertarget: "kids" }, avatar(current), current.name, h("span", { "aria-hidden": "true" }, "▾")),
          h("div", { class: "kid-menu", id: "kids", popover: "auto" },
            others.map((k) => h("button", { class: "chip", onclick: () => pick(k) }, avatar(k), k.name))),
        ]);
}

function tabRoute(v: TeacherView): Route {
  const kidId = state.trackKidId || currentKid()?.id || undefined;
  switch (v) {
    case "kids": return { screen: "kids" };
    case "week": return { screen: "week", ...(kidId ? { kidId } : {}) };
    case "trees": return { screen: "trees", ...(kidId ? { kidId } : {}) };
    case "forecast": return { screen: "forecast", ...(kidId ? { kidId } : {}) };
    case "editor": return {
      screen: "editor",
      ...(kidId ? { kidId } : {}),
      ...(state.curriculumId ? { curriculumId: state.curriculumId } : {}),
      ...(state.curriculumId && state.areaId ? { areaId: state.areaId } : {}),
    };
    case "settings": return { screen: "settings" };
    case "classroom": return state.roomId ? { screen: "classroom", roomId: state.roomId } : { screen: "kids" };
  }
}

function teacherView(): Child[] {
  const tabs: [TeacherView, string][] = [["kids", "Children"], ["week", "Week"], ["trees", "Trees"], ["forecast", "Forecast"], ["editor", "Editor"], ["settings", "Settings"]];
  const views = { kids: kidsView, week: weekView, trees: treesView, forecast: forecastView, editor: curriculumView, settings: settingsView, classroom: classroomView };
  const links = () => tabs.map(([v, label]) => {
    const target = tabRoute(v);
    return h("a", {
      href: href(target),
      class: state.view === v ? "on" : "",
      "aria-current": state.view === v ? "page" : null,
      onclick: linkClick(target),
    }, label);
  });
  return [
    h("div", { class: "topbar" },
      h("div", null,
        h("nav", { class: "teacher-tabs" }, links()),
        // Small screens get the same pages behind a menu button.
        h("button", { class: "btn ghost sm menu-button", "aria-label": "Menu", popovertarget: "menu" }, "☰"),
        h("nav", { class: "menu", id: "menu", popover: "auto" }, links())),
      childPicker(),
      h("div", { class: "top-right" },
        syncBadge(),
        h("button", { class: "btn ghost sm", onclick: () => { setUnlocked(false); closeModal(true); state.render(); } }, "Lock")),
    ),
    ...views[state.view](),
  ];
}

function applyRoute(route: Route): void {
  state.route = route;
  state.storageMode = route.screen === "storage" ? route.mode : null;
  state.choosing = route.screen === "storage" && (route.mode === "choose" || route.mode === "custom" || route.mode === "connect");

  if (route.screen === "kid") {
    state.kidSkillId = route.skillId ?? "";
    return;
  }
  state.kidSkillId = "";
  if (route.screen === "storage") return;

  state.view = route.screen;
  if ("kidId" in route && route.kidId && route.screen !== "kids") state.trackKidId = route.kidId;
  if (route.screen === "classroom") state.roomId = route.roomId;
  if (route.screen === "trees") {
    state.treeAreaId = route.areaId ?? "";
    state.treeLevel = route.level ?? null;
  }
  if (route.screen === "week") state.weekDay = route.day ?? "";
  if (route.screen === "editor") {
    if (route.curriculumId !== undefined) state.curriculumId = route.curriculumId;
    state.areaId = route.areaId ?? "";
  }
}

function syncSkillModal(): void {
  const r = state.route;
  if ("skillId" in r && r.skillId) {
    const kidId = ("kidId" in r && r.kidId) || currentKid()?.id || "";
    const kid = store.data().kids.find((k) => k.id === kidId) ?? currentKid();
    const docId = ("docId" in r && r.docId)
      || (r.screen === "editor" ? state.curriculumId : kid?.curriculumId ?? state.curriculumId)
      || "";
    showSkillModal(docId, r.skillId, kidId);
  } else if (currentModalKey().startsWith("skill:")) {
    closeModal(true);
  }
}

function render(): void {
  const backend = backends.active();
  const account = backend?.account() ?? null;
  const owned = !!account && store.data().owner === account.id;
  const kidId = store.kidMode();
  const kid = kidId ? store.data().kids.find((k) => k.id === kidId) : null;
  let screen: string;
  let view: Child[];
  let teacher = false;
  // A locked child screen stays locked whatever else changes.
  if (kid && backend && account) [screen, view] = ["kid", kidView(kid)];
  else if (hasPendingConnect()) [screen, view] = ["connect", pendingConnectView()];
  else if (!backend || state.choosing) [screen, view] = ["choose", chooseView()];
  else if (!account || !owned || !unlocked()) [screen, view] = ["auth", authView(backend)];
  else { teacher = true; [screen, view] = [state.view, teacherView()]; }
  app.dataset.screen = screen;
  const room = state.roomId ? store.data().classrooms.find((r) => r.id === state.roomId) : undefined;
  document.title = kid && screen === "kid"
    ? routeTitle({ screen: "kid", kidId: kid.id }, { kid: kid.name })
    : teacher ? routeTitle(state.route, { room: room?.name }) : "Educate";
  const y = window.scrollY;
  app.replaceChildren(...(view.flat().filter(Boolean) as Node[]));
  window.scrollTo(0, y);
  if (teacher) syncSkillModal();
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
window.addEventListener("storage", (e) => { if (e.key === "educate:t1:kid" || e.key === "educate:t1:backend") { closeModal(true); render(); } });
window.addEventListener("online", () => void syncNow());
// Redraw on return, so yesterday's stars don't linger.
document.addEventListener("visibilitychange", () => { if (!document.hidden) { state.refresh(); void syncNow(); } });
window.addEventListener("hashchange", () => openConnectLink(true));
applyRoute(currentRoute());
initRouter((route, { fromPop }) => {
  applyRoute(route);
  if (fromPop && !("skillId" in route && route.skillId)) closeModal(true);
  render();
});
openConnectLink(false);
render();
void syncNow();

if ((import.meta as any).env?.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
