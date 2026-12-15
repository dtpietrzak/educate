// Shared browser helpers and app state for the teacher and child screens.
import { h, s } from "../ui/dom.ts";
import { createStore, emptyData } from "./store.ts";
import { createBackends, type Backend } from "./backends/index.ts";
import { adopt, sync } from "./sync.ts";
import { preK } from "./builtin.ts";
import { safeColor, type Kid, type Level } from "./model.ts";
import type { Route } from "./router.ts";

export const store = createStore(localStorage);

export const backends = createBackends({ storage: localStorage, fetch: (...args) => fetch(...args) });

export const syncState = { status: "idle" as "idle" | "busy" | "ok" | "error", error: "" };
let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Brings the local copy and the plug-in's database in line. Safe to call often. */
export function syncNow(): Promise<void> {
  const backend = backends.active();
  const account = backend?.account();
  if (!backend?.remote || !account || store.data().owner !== account.id) return Promise.resolve();
  if (running) { again = true; return running; }
  const remote = backend.remote;
  syncState.status = "busy";
  state.status();
  let changed = false;
  running = sync(store, remote)
    .then((c) => { changed = c; syncState.status = "ok"; syncState.error = ""; })
    .catch((e) => { syncState.status = "error"; syncState.error = e instanceof Error ? e.message : String(e); })
    .finally(() => {
      running = null;
      state.status();
      if (changed) state.refresh();
      if (again) { again = false; void syncNow(); }
    });
  return running;
}

store.changed = () => {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 1200);
};

/**
 * After signing in or creating an account: claim the local copy, sync, and add the built-in curriculum if empty.
 * Device data moves into a new account; another account's copy is never mixed in.
 */
export async function enter(backend: Backend): Promise<boolean> {
  const account = backend.account()!;
  const data = store.data();
  const hasData = data.kids.length + data.curriculums.length + data.classrooms.length > 0;
  if (data.owner && data.owner !== account.id && data.owner !== "device" && account.id !== "device" && hasData) {
    if (!confirm("This device holds another account's data. Remove it from this device and continue? Anything already synced stays in that account.")) return false;
    store.replace(emptyData(account.id));
    store.setKidMode(null);
  } else {
    store.replace({ ...data, owner: account.id });
  }
  setUnlocked(true);
  await syncNow();
  if (!store.data().curriculums.length) store.saveCurriculum(preK(), true);
  return true;
}

export type TeacherView = "kids" | "week" | "trees" | "forecast" | "editor" | "settings" | "classroom";

export const state = {
  route: { screen: "kids" } as Route,
  view: "kids" as TeacherView,
  curriculumId: "",
  areaId: "",
  trackKidId: "",
  roomId: "",
  treeAreaId: "",
  treeLevel: null as Level | null,
  weekDay: "",
  kidSkillId: "",
  storageMode: null as "choose" | "custom" | "setup" | "connect" | null,
  render: () => {},
  /** Redraw after data arrived from elsewhere. */
  refresh: () => {},
  /** Redraw just the sync indicator. */
  status: () => {},
  /** On the storage chooser even though one is already picked. */
  choosing: false,
};

/** The child picked in the top bar. */
export function currentKid(): Kid | null {
  const { kids } = store.data();
  return kids.find((k) => k.id === state.trackKidId) ?? kids[0] ?? null;
}

const SESSION = "educate:t1:unlocked";
export const unlocked = () => sessionStorage.getItem(SESSION) === "1";
export const setUnlocked = (on: boolean) => (on ? sessionStorage.setItem(SESSION, "1") : sessionStorage.removeItem(SESSION));

const dlg = () => document.getElementById("dlg") as HTMLDialogElement;

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string): void {
  const t = document.getElementById("toast")!;
  t.textContent = msg;
  const hasPopover = typeof t.showPopover === "function";
  if (hasPopover) {
    // Re-open as a popover so the toast sits above any open dialog.
    t.popover = "manual";
    if (t.matches(":popover-open")) t.hidePopover();
    t.showPopover();
  }
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.remove("show");
    if (hasPopover && t.matches(":popover-open")) t.hidePopover();
  }, 3000);
}

export const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Something went wrong");

let modalCloseHook: (() => void) | null = null;
let modalKey = "";

export function modal(title: string, build: (body: HTMLDivElement, close: () => void) => void, opts: { key?: string; onClose?: () => void } = {}): void {
  const d = dlg();
  modalCloseHook = opts.onClose ?? null;
  modalKey = opts.key ?? "";
  d.onclose = () => {
    const hook = modalCloseHook;
    modalCloseHook = null;
    modalKey = "";
    hook?.();
  };
  const close = () => { if (d.open) d.close(); };
  const body = h("div", { class: "dlg" }, h("h2", null, title));
  build(body, close);
  d.replaceChildren(body);
  if (!d.open) d.showModal();
}

export const currentModalKey = () => (dlg().open ? modalKey : "");

export const closeModal = (silent = false) => {
  const d = dlg();
  if (silent) { modalCloseHook = null; modalKey = ""; }
  if (d.open) d.close();
};

/**
 * Wraps a password input with a show/hide eye button inside the field on the right.
 * Only the input's type changes; its autocomplete and other attributes stay as they are.
 */
export function passwordField(input: HTMLInputElement): HTMLElement {
  const icon = (shown: boolean) => s("svg", { class: "ico", viewBox: "0 0 24 24", "aria-hidden": "true", focusable: "false" },
    s("path", { d: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" }),
    s("circle", { cx: 12, cy: 12, r: 3 }),
    shown ? s("path", { d: "M4 4l16 16" }) : null);
  const btn = h("button", { type: "button", class: "pw-toggle", "aria-label": "Show password", "aria-pressed": "false" }, icon(false));
  if (input.id) btn.setAttribute("aria-controls", input.id);
  btn.addEventListener("click", () => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.setAttribute("aria-pressed", String(show));
    btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
    btn.replaceChildren(icon(show));
  });
  // Keep typing focus (and the caret) in the field when the button is clicked.
  btn.addEventListener("mousedown", (e) => e.preventDefault());
  input.classList.add("pw-input");
  return h("span", { class: "pw-wrap" }, input, btn);
}

export const field = (label: string, input: HTMLElement) => h("label", { class: "f" }, label, input);

export const actions = (...kids: (Node | null)[]) => h("div", { class: "actions" }, kids);

export function avatar(kid: Pick<Kid, "name" | "avatar" | "color">, lg = false) {
  return h("span", { class: "avatar" + (lg ? " lg" : ""), style: "background:" + safeColor(kid.color), "aria-hidden": "true" },
    kid.avatar || kid.name.trim().charAt(0).toUpperCase() || "?");
}

export function download(filename: string, data: unknown): void {
  const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })), download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function pickJson(onParsed: (parsed: unknown) => void): void {
  const inp = h("input", { type: "file", accept: "application/json,.json", style: "display:none" });
  inp.addEventListener("change", async () => {
    const f = inp.files?.[0];
    inp.remove();
    if (!f) return;
    try { onParsed(JSON.parse(await f.text())); } catch (e) { fail(e); }
  });
  document.body.append(inp);
  inp.click();
}

/** Joins another teacher's space, bringing along what is on this device. */
export async function joinShared(backend: Backend, invite: Record<string, string>): Promise<void> {
  // Finish saving to this teacher's own account before switching away from it.
  await syncNow();
  await backend.sharing!.join(invite);
  await adopt(store, backend.remote!, backend.account()!.id);
}

/** Back to this teacher's own data; the shared copy is removed from the device. */
export async function leaveShared(backend: Backend): Promise<void> {
  await syncNow();
  await backend.sharing!.leave();
  store.replace(emptyData(backend.account()!.id));
  store.setKidMode(null);
  await enter(backend);
}
