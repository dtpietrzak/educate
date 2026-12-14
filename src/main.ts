import "@fontsource-variable/fraunces/soft.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "./styles.css";
import { h, reducedMotion, type Child } from "./ui/dom.ts";
import { icon, type IconName } from "./ui/icons.ts";
import { cycleSkyMode, initSky, setEarnedStars, skyMode, startShootingStar } from "./ui/sky.ts";
import { burst, fireworks, initSquish } from "./ui/fx.ts";
import { orbitRings, sunArc } from "./ui/hero.ts";
import { constellation, STAR_LABEL, type StarState } from "./ui/constellation.ts";
import * as M from "./models.ts";
import { createStorageContext } from "./storage/index.ts";
import { sampleLifelongCurriculum } from "./storage/sample-curriculum.ts";
import type {
  AccomplishmentRecord,
  Activity,
  Curriculum,
  CurriculumProvider,
  CurriculumSummary,
  JournalNote,
  PersonalizationDraft,
  PersonProfile,
  PersonRecord,
  PersonStorageProvider,
  PersonSummary,
  ProgressLevel,
  RecordEntry,
  RecordProvider,
  RecordVerification,
  SkillNode,
  Subject,
} from "./types.ts";

const ctx = createStorageContext();
const { personRegistry, curriculumRegistry, recordRegistry, llm, providers, listAllCurriculums, loadCurriculumByRef } = ctx;

const ACTIVE_PERSON_KEY = "school:v2:active-person-id";

let activePerson: PersonRecord | null = null;
let activeCurriculum: Curriculum | null = null;
let activeCurriculumProvider: CurriculumProvider | null = null;
let activeRecord: AccomplishmentRecord | null = null;
let activeRecordCheck: RecordVerification = { valid: true, checked: 0, errors: [] };
let cachedPeople: PersonSummary[] = [];
let cachedCurriculums: CurriculumSummary[] = [];
let loadError = "";

interface UiState {
  view: string;
  date: string;
  planDay: number;
  reorder: boolean;
  jsubject: string;
  skillSubject: string;
  skillBranch: string;
  skillFilter: "all" | "unlocked";
  lastToday: string;
  skillView: "sky" | "list";
}

const ui: UiState = {
  view: localStorage.getItem("school:v2:view") || "today",
  date: M.dateStr(),
  planDay: new Date().getDay(),
  reorder: false,
  jsubject: "",
  skillSubject: "",
  skillBranch: "",
  skillFilter: "all",
  lastToday: M.dateStr(),
  skillView: localStorage.getItem("school:v2:skill-view") === "list" ? "list" : "sky",
};

const app = document.getElementById("app") as HTMLElement;
const dlg = document.getElementById("dlg") as HTMLDialogElement;

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(msg: string): void {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  // Re-open as a popover so the toast sits above any open dialog.
  t.popover = "manual";
  if (t.matches(":popover-open")) t.hidePopover();
  t.showPopover();
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove("show"); t.hidePopover(); }, 2800);
}

function confirmBox(msg: string): boolean { return window.confirm(msg); }

function modal(title: string, build: (body: HTMLDivElement, close: () => void) => void): void {
  const close = () => { if (dlg.open) dlg.close(); };
  const body = h("div", { class: "dlg" }, h("h2", null, title));
  build(body, close);
  dlg.replaceChildren(body);
  if (!dlg.open) dlg.showModal();
}
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
const field = (label: string, input: HTMLElement) => h("label", { class: "f" }, label, input);

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function pickJsonFile(onParsed: (parsed: unknown, filename: string) => Promise<void> | void): void {
  const inp = h("input", { type: "file", accept: "application/json,.json", style: "display:none" });
  inp.addEventListener("change", async () => {
    const f = inp.files?.[0];
    inp.remove();
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      await onParsed(parsed, f.name);
    } catch (e: any) {
      toast(e?.message || "Could not read file");
    }
  });
  document.body.append(inp);
  inp.click();
}

// ---------- Persistence & state coordination ----------
function activePersonProvider(): PersonStorageProvider { return personRegistry.getActive()!; }
function activeRecordProvider(): RecordProvider { return recordRegistry.getActive()!; }

async function refreshActiveRecord(): Promise<void> {
  if (!activePerson) {
    activeRecord = null;
    activeRecordCheck = { valid: true, checked: 0, errors: [] };
    return;
  }
  try {
    activeRecord = await activeRecordProvider().loadRecord(activePerson.profile.id, activePerson.profile.name);
    activeRecordCheck = await M.verifyRecordChain(activeRecord);
  } catch (e: any) {
    activeRecord = M.createEmptyRecord({ personId: activePerson.profile.id, personName: activePerson.profile.name });
    activeRecordCheck = { valid: false, checked: 0, errors: [e?.message || "Verification failed"] };
  }
}

async function refreshLists(): Promise<void> {
  loadError = "";
  const pp = activePersonProvider();
  try {
    if (pp && (!pp.capabilities?.requiresAuth || pp.getSession?.().signedIn)) {
      cachedPeople = await pp.listPeople();
    } else {
      cachedPeople = [];
    }
  } catch (e: any) {
    cachedPeople = [];
    loadError = e?.message || "Could not load people";
  }
  cachedCurriculums = await listAllCurriculums();
}

async function openPerson(personId: string): Promise<void> {
  const pp = activePersonProvider();
  const loaded = await pp.loadPerson(personId);
  if (!loaded) return toast("Could not load person.");
  activePerson = loaded;
  localStorage.setItem(ACTIVE_PERSON_KEY, personId);
  await Promise.all([syncActiveCurriculum(), refreshActiveRecord()]);
  if (ui.view === "launcher") ui.view = "today";
  render();
}

async function syncActiveCurriculum(): Promise<void> {
  activeCurriculum = null;
  activeCurriculumProvider = null;
  if (!activePerson) return;
  if (activePerson.curriculumRef?.id) {
    const hit = await loadCurriculumByRef(activePerson.curriculumRef);
    if (hit) {
      activeCurriculum = hit.curriculum;
      activeCurriculumProvider = hit.provider;
      return;
    }
  }
  if (cachedCurriculums.length === 1) {
    const only = cachedCurriculums[0];
    const hit = await loadCurriculumByRef({ id: only.id, providerId: only.providerId, name: only.name });
    if (hit) {
      activeCurriculum = hit.curriculum;
      activeCurriculumProvider = hit.provider;
      activePerson.curriculumRef = { id: hit.curriculum.id, providerId: hit.provider.id, name: hit.curriculum.name };
      await savePerson(false);
    }
  }
}

async function savePerson(shouldRender = true): Promise<void> {
  if (!activePerson) return;
  try {
    activePerson = await activePersonProvider().savePerson(activePerson);
    await refreshLists();
  } catch (e: any) {
    toast("Save failed: " + (e?.message || "Unknown error"));
  }
  if (shouldRender) render();
}

async function saveCurriculum(shouldRender = true): Promise<void> {
  if (!activeCurriculum) return;
  const prov = activeCurriculumProvider || curriculumRegistry.getActive()!;
  try {
    activeCurriculum = await prov.saveCurriculum(activeCurriculum);
    await refreshLists();
  } catch (e: any) {
    toast("Could not save curriculum: " + (e?.message || "Unknown error"));
  }
  if (shouldRender) render();
}

async function exportActivePerson(): Promise<void> {
  if (!activePerson) return;
  try {
    const { filename, data } = await activePersonProvider().exportPerson(activePerson.profile.id);
    downloadJson(filename, data);
    await refreshLists();
    toast("Exported " + filename);
    render();
  } catch (e: any) {
    toast(e?.message || "Export failed");
  }
}

async function exportActiveRecord(): Promise<void> {
  if (!activePerson) return;
  try {
    const { filename, data } = await activeRecordProvider().exportRecord(activePerson.profile.id, activePerson.profile.name);
    downloadJson(filename, data);
    toast("Exported " + filename);
  } catch (e: any) {
    toast(e?.message || "Export failed");
  }
}

function isCurrentPersonDirty(): boolean {
  if (!activePerson) return false;
  const pp = activePersonProvider();
  if (pp.id !== "local-file" || typeof pp.isDirty !== "function") return false;
  return pp.isDirty(activePerson.profile.id, activePerson.updatedAt);
}

// ---------- Helpers ----------
function subjects(): Subject[] { return activeCurriculum ? activeCurriculum.subjects : []; }
function subjById(id: string): Subject | undefined { return subjects().find((s) => s.id === id); }
function avatar(profile: { color?: string; avatar?: string; name?: string }, lg?: boolean) {
  return h("span", {
    class: "avatar" + (lg ? " lg" : ""),
    style: "background:" + (profile.color || M.COLORS[4]),
    "aria-hidden": "true",
  }, profile.avatar || (profile.name || "?").trim().charAt(0).toUpperCase());
}
function tag(subjectId: string) {
  const s = subjById(subjectId);
  return s ? h("span", { class: "tag", style: "background:" + s.color }, s.name) : null;
}
function ageLabel(profile: Partial<PersonProfile>): string {
  const a = M.ageOf(profile);
  return a == null ? "Self-paced" : a + (a === 1 ? " year old" : " years old");
}
function ageText(a: number | null): string {
  if (a == null) return "age not set";
  const y = Math.floor(a), m = Math.floor((a - y) * 12);
  return y + "y" + (m ? " " + m + "m" : "");
}
function longDate(d: string): string {
  return M.parseDate(d).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}
function setView(v: string): void {
  ui.view = v;
  localStorage.setItem("school:v2:view", v);
  const swap = () => { window.scrollTo(0, 0); render(); };
  // ready rejects when the browser skips the animation (e.g. hidden tab); the swap still runs.
  if (document.startViewTransition && !reducedMotion()) document.startViewTransition(swap).ready.catch(() => {});
  else swap();
}
function switchToLauncher(): void {
  activePerson = null;
  activeCurriculum = null;
  activeCurriculumProvider = null;
  activeRecord = null;
  activeRecordCheck = { valid: true, checked: 0, errors: [] };
  localStorage.removeItem(ACTIVE_PERSON_KEY);
  refreshLists().then(render);
}

// ---------- Import / Curriculum / Firebase Modals ----------
async function handlePersonImport(raw: any): Promise<void> {
  if (raw && raw.format === "school-backup") {
    const { people, curriculum } = M.migrateLegacyBackup(raw);
    if (curriculum) await providers.localCurriculum.importCurriculum(curriculum);
    let last: PersonRecord | null = null;
    for (const p of people) last = await activePersonProvider().importPerson(p);
    await refreshLists();
    toast(`Imported ${people.length} person${people.length === 1 ? "" : "s"} from legacy backup`);
    if (last) await openPerson(last.profile.id);
    else render();
    return;
  }
  if (raw && raw.format === "school-curriculum") {
    const cur = await curriculumRegistry.getActive()!.importCurriculum(raw);
    await refreshLists();
    toast(`Curriculum "${cur.name}" imported`);
    if (activePerson) {
      activePerson.curriculumRef = { id: cur.id, providerId: curriculumRegistry.getActiveId(), name: cur.name };
      await savePerson(false);
      await syncActiveCurriculum();
    }
    render();
    return;
  }
  const saved = await activePersonProvider().importPerson(raw);
  await refreshLists();
  toast(`Loaded ${saved.profile.name}`);
  await openPerson(saved.profile.id);
}

async function handleCurriculumImport(raw: unknown): Promise<void> {
  const activeCurProv = curriculumRegistry.getActive()!;
  const targetProv = activeCurProv.capabilities?.readOnly
    ? providers.localCurriculum
    : activeCurProv;
  const cur = await targetProv.importCurriculum(raw);
  await refreshLists();
  if (activePerson) {
    activePerson.curriculumRef = { id: cur.id, providerId: targetProv.id, name: cur.name };
    await savePerson(false);
    await syncActiveCurriculum();
  }
  toast(`Loaded curriculum "${cur.name}"`);
  render();
}

function modalLoadCurriculumUrl(): void {
  modal("Load curriculum from URL", (body, close) => {
    const url = h("input", { type: "url", placeholder: "https://example.com/curriculum.json" });
    body.append(
      h("p", { class: "muted" }, "Enter a direct URL to a school-curriculum JSON file (v2 or v3). It will be cached locally for offline use."),
      field("Curriculum JSON URL", url),
      h("div", { class: "actions" },
        h("button", {
          class: "btn",
          onclick: async () => {
            try {
              const cur = await providers.urlCurriculum.connectUrl(url.value);
              await refreshLists();
              if (activePerson) {
                activePerson.curriculumRef = { id: cur.id, providerId: providers.urlCurriculum.id, name: cur.name };
                await savePerson(false);
                await syncActiveCurriculum();
              }
              close();
              toast(`Connected "${cur.name}"`);
              render();
            } catch (e: any) {
              toast(e?.message || "Failed to load URL");
            }
          },
        }, "Connect & Load"),
        h("button", { class: "btn ghost", onclick: close }, "Cancel")
      )
    );
  });
}

function modalNewCurriculum(): void {
  modal("Create blank curriculum", (body, close) => {
    const name = h("input", { placeholder: "e.g. Our Family Lifelong Path", maxlength: 80 });
    const desc = h("input", { placeholder: "Optional description", maxlength: 160 });
    body.append(
      field("Curriculum name", name),
      field("Description (optional)", desc),
      h("div", { class: "actions" },
        h("button", {
          class: "btn",
          onclick: async () => {
            if (!name.value.trim()) return toast("Give the curriculum a name");
            const cur = M.createEmptyCurriculum({ name: name.value.trim(), description: desc.value.trim() });
            const saved = await providers.localCurriculum.saveCurriculum(cur);
            await refreshLists();
            if (activePerson) {
              activePerson.curriculumRef = { id: saved.id, providerId: providers.localCurriculum.id, name: saved.name };
              await savePerson(false);
              await syncActiveCurriculum();
            }
            close();
            toast(`Created "${saved.name}"`);
            render();
          },
        }, "Create"),
        h("button", { class: "btn ghost", onclick: close }, "Cancel")
      )
    );
  });
}

async function installSampleCurriculum(): Promise<void> {
  const saved = await providers.localCurriculum.importCurriculum(sampleLifelongCurriculum());
  await refreshLists();
  if (activePerson) {
    activePerson.curriculumRef = { id: saved.id, providerId: providers.localCurriculum.id, name: saved.name };
    await savePerson(false);
    await syncActiveCurriculum();
  }
  toast(`Loaded "${saved.name}"`);
  render();
}

function modalFirebaseSetup(): void {
  const fb = providers.firebasePerson;
  const cfg = fb.getConfig();
  const sess = fb.getSession();
  modal("Firebase Cloud Storage", (body, close) => {
    const apiKey = h("input", { value: cfg.apiKey, placeholder: "AIzaSy..." });
    const projectId = h("input", { value: cfg.projectId, placeholder: "my-school-app" });
    const authDomain = h("input", { value: cfg.authDomain, placeholder: "my-school-app.firebaseapp.com (optional)" });
    const email = h("input", { type: "email", value: sess.email || "", placeholder: "you@example.com" });
    const password = h("input", { type: "password", placeholder: "Password" });

    body.append(
      h("p", { class: "muted" }, "Connect your own Firebase project (Email/Password Auth + Cloud Firestore). Each person is stored under users/{uid}/people/{personId}."),
      field("Firebase Web API Key", apiKey),
      field("Firebase Project ID", projectId),
      field("Auth Domain (optional)", authDomain),
      h("div", { class: "actions" },
        h("button", {
          class: "btn ghost",
          onclick: () => {
            fb.configure({ apiKey: apiKey.value, projectId: projectId.value, authDomain: authDomain.value });
            toast("Firebase config saved");
          },
        }, "Save config")
      ),
      h("hr", { style: "border:0;border-top:1px solid var(--line);margin:4px 0" }),
      sess.signedIn
        ? h("div", null,
            h("p", { class: "muted" }, "Signed in as ", h("b", null, sess.email || sess.uid)),
            h("div", { class: "actions" },
              h("button", {
                class: "btn danger",
                onclick: async () => {
                  await fb.signOut();
                  await refreshLists();
                  close();
                  toast("Signed out of Firebase");
                  render();
                },
              }, "Sign out"),
              h("button", { class: "btn ghost", onclick: close }, "Close")
            ))
        : h("div", null,
            field("Email", email),
            field("Password", password),
            h("div", { class: "actions" },
              h("button", {
                class: "btn",
                onclick: async () => {
                  try {
                    fb.configure({ apiKey: apiKey.value, projectId: projectId.value, authDomain: authDomain.value });
                    await fb.signIn({ email: email.value.trim(), password: password.value });
                    personRegistry.setActive("firebase");
                    await refreshLists();
                    close();
                    toast("Signed in to Firebase");
                    render();
                  } catch (e: any) { toast(e?.message || "Sign in failed"); }
                },
              }, "Sign in"),
              h("button", {
                class: "btn ghost",
                onclick: async () => {
                  try {
                    fb.configure({ apiKey: apiKey.value, projectId: projectId.value, authDomain: authDomain.value });
                    await fb.signUp({ email: email.value.trim(), password: password.value });
                    personRegistry.setActive("firebase");
                    await refreshLists();
                    close();
                    toast("Account created & signed in");
                    render();
                  } catch (e: any) { toast(e?.message || "Sign up failed"); }
                },
              }, "Create account"),
              h("button", { class: "btn ghost", onclick: close }, "Cancel")
            ))
    );
  });
}

function modalCreateOrEditPerson(existing: PersonRecord | null): void {
  const isNew = !existing;
  const p = existing ? existing.profile : {
    name: "",
    birthdate: "",
    ageYears: null as number | null,
    color: M.COLORS[cachedPeople.length % M.COLORS.length] as string,
    avatar: "",
  };
  modal(isNew ? "Create person" : "Edit " + p.name, (body, close) => {
    let color = p.color, av = p.avatar;
    const name = h("input", { value: p.name, maxlength: 48, placeholder: "Learner's name" });
    const bd = h("input", { type: "date", value: p.birthdate || "", max: M.dateStr() });
    const age = h("input", { type: "number", min: 0, max: 120, inputmode: "numeric", value: p.ageYears == null ? "" : p.ageYears, placeholder: "Optional" });
    const curSelect = h("select", { value: existing?.curriculumRef?.id ? `${existing.curriculumRef.providerId || ""}|${existing.curriculumRef.id}` : "" }, [
      h("option", { value: "" }, "(choose curriculum later)"),
      ...cachedCurriculums.map((c) => h("option", { value: `${c.providerId}|${c.id}` }, `${c.name} (${c.nodeCount} skills)`)),
    ]);
    const sw = h("div", { class: "swatches" }), avs = h("div", { class: "swatches" });
    const draw = () => {
      sw.replaceChildren(...M.COLORS.map((c) => h("button", { type: "button", class: c === color ? "on" : "", style: "background:" + c, "aria-label": "Color " + c, onclick: () => { color = c; draw(); } })));
      avs.replaceChildren(...M.AVATARS.map((a) => h("button", { type: "button", class: a === av ? "on" : "", "aria-label": a || "Use initial", onclick: () => { av = a; draw(); } }, a || "Aa")));
    };
    draw();

    body.append(...[
      field("Name", name),
      field("Birthdate (optional, used for age & public floor checks)", bd),
      field("Age in years (optional fallback)", age),
      cachedCurriculums.length ? field("Curriculum", curSelect) : null,
      h("div", { class: "muted" }, "Color"), sw,
      h("div", { class: "muted" }, "Avatar"), avs,
    ].filter((x) => x !== null));

    const acts = h("div", { class: "actions" },
      h("button", {
        class: "btn",
        onclick: async () => {
          if (!name.value.trim()) return toast("Name is required");
          let curriculumRef = existing ? existing.curriculumRef : { id: null as string | null, providerId: null as string | null, name: "" };
          if (curSelect.value) {
            const [provId, curId] = curSelect.value.split("|");
            const found = cachedCurriculums.find((c) => c.id === curId && c.providerId === provId);
            curriculumRef = { id: curId, providerId: provId, name: found ? found.name : "" };
          }
          if (isNew) {
            const created = M.createPerson({
              name: name.value.trim(),
              birthdate: bd.value || "",
              ageYears: age.value === "" ? null : Number(age.value),
              color,
              avatar: av,
              curriculumRef,
            });
            try {
              const saved = await activePersonProvider().savePerson(created);
              await refreshLists();
              close();
              await openPerson(saved.profile.id);
              toast(`Created ${saved.profile.name}`);
            } catch (e: any) { toast(e?.message || "Could not create person"); }
          } else if (existing) {
            Object.assign(existing.profile, {
              name: name.value.trim(),
              birthdate: bd.value || "",
              ageYears: age.value === "" ? null : Number(age.value),
              color,
              avatar: av,
            });
            existing.curriculumRef = curriculumRef;
            await savePerson(false);
            await syncActiveCurriculum();
            close();
            render();
          }
        },
      }, isNew ? "Create & Open" : "Save"),
      h("button", { class: "btn ghost", onclick: close }, "Cancel")
    );
    if (!isNew && existing) {
      acts.append(h("button", {
        class: "btn danger",
        onclick: async () => {
          if (!confirmBox(`Delete ${existing.profile.name} and all their progress from ${activePersonProvider().name}? Export their JSON file first if unsure.`)) return;
          await activePersonProvider().deletePerson(existing.profile.id);
          await activeRecordProvider().deleteRecord(existing.profile.id);
          close();
          switchToLauncher();
          toast("Deleted " + existing.profile.name);
        },
      }, "Delete"));
    }
    body.append(acts);
  });
}

// ============================================================================
// LAUNCHER VIEW
// ============================================================================
function viewLauncher(): Child[] {
  const pp = activePersonProvider();
  const isFirebase = pp.id === "firebase";
  const fbSession = providers.firebasePerson.getSession();

  const out: Child[] = [
    h("header", { class: "masthead" },
      skyButton(),
      h("div", { class: "orrery", "aria-hidden": "true" },
        h("i", null, h("b")), h("i", null, h("b")), h("i", null, h("b")), h("span")),
      h("h1", { class: "wordmark" }, "School"),
      h("p", { class: "tagline" }, "Your path to the stars.")
    ),
  ];

  if (loadError) {
    out.push(h("div", { class: "banner warnbox" }, loadError));
  }

  // Storage Type Card (shown after people)
  const storageCard = h("section", { class: "card" },
    h("div", { class: "card-h" },
      h("div", { class: "grow" },
        h("h2", null, "Where your data lives"),
        h("div", { class: "muted" }, "Choose where your data lives (you can change this at any time)")
      )
    ),
    h("div", { class: "provider-grid" },
      personRegistry.list().map((prov) => h("button", {
        class: "provider-opt" + (prov.id === pp.id ? " on" : ""),
        onclick: async () => {
          personRegistry.setActive(prov.id);
          await refreshLists();
          render();
        },
      },
        h("b", null, prov.name),
        h("div", { class: "muted" }, prov.id === "firebase"
          ? (fbSession.signedIn ? "Signed in: " + (fbSession.email || fbSession.uid) : "Configure & sign in")
          : "localStorage + JSON export/import")
      ))
    ),
    isFirebase
      ? h("div", { class: "actions" },
          h("button", { class: "btn sm " + (fbSession.signedIn ? "ghost" : ""), onclick: modalFirebaseSetup },
            fbSession.signedIn ? "Firebase account & config" : "Configure & Sign in to Firebase"))
      : null
  );

  // People / Learners Card
  const peopleCard = h("section", { class: "card" },
    h("div", { class: "card-h" },
      h("div", { class: "grow" },
        h("h2", null, "Who's learning today?"),
        h("div", { class: "muted" }, isFirebase
          ? (fbSession.signedIn ? "Synced profiles in your Firebase account" : "Sign in to Firebase above to view your synced profiles")
          : "Each person is stored separately. Import a person's file or create a new profile.")
      )
    )
  );

  if (cachedPeople.length) {
    for (const p of cachedPeople) {
      peopleCard.append(h("button", {
        class: "person-card",
        onclick: () => openPerson(p.id),
      },
        avatar(p, true),
        h("div", { class: "grow" },
          h("div", { style: "font-weight:700" }, p.name),
          h("div", { class: "muted" },
            ageLabel(p),
            p.curriculumName ? " · " + p.curriculumName : " · no curriculum linked"
          )
        ),
        p.dirty ? h("span", { class: "tag dirty" }, "Not exported") : null,
        h("span", { class: "muted", style: "font-size:1.2rem" }, "›")
      ));
    }
  } else {
    peopleCard.append(h("div", { class: "empty" },
      isFirebase && !fbSession.signedIn
        ? "Sign in to Firebase to load your people."
        : "No people loaded yet. Create a person or import a person JSON file."
    ));
  }

  peopleCard.append(h("div", { class: "actions" },
    h("button", {
      class: "btn",
      disabled: isFirebase && !fbSession.signedIn,
      onclick: () => modalCreateOrEditPerson(null),
    }, "+ Create person"),
    h("button", {
      class: "btn ghost",
      disabled: isFirebase && !fbSession.signedIn,
      onclick: () => pickJsonFile(handlePersonImport),
    }, "Import person file (.json)")
  ));
  out.push(peopleCard, storageCard);

  // 3. Curriculums Card
  const curCard = h("section", { class: "card" },
    h("div", { class: "card-h" },
      h("div", { class: "grow" },
        h("h2", null, "Curriculums · skill trees"),
        h("div", { class: "muted" }, "Stored separately from personal progress. Load your own JSON, connect a URL, or try the sample.")
      )
    )
  );

  if (cachedCurriculums.length) {
    for (const c of cachedCurriculums) {
      curCard.append(h("div", { class: "row" },
        h("div", { class: "grow" },
          h("div", { class: "title" }, c.name),
          h("div", { class: "muted" },
            h("span", { class: "tag soft" }, c.providerName || c.providerId),
            `${c.subjectCount} subjects · ${c.nodeCount} skill nodes`
          )
        ),
        h("button", {
          class: "mini",
          "aria-label": "Export " + c.name,
          title: "Export JSON",
          onclick: async () => {
            const prov = curriculumRegistry.get(c.providerId)!;
            const { filename, data } = await prov.exportCurriculum(c.id);
            downloadJson(filename, data);
            toast("Exported " + filename);
          },
        }, "↓")
      ));
    }
  } else {
    curCard.append(h("div", { class: "empty" }, "No curriculums loaded yet."));
  }

  curCard.append(h("div", { class: "actions" },
    h("button", { class: "btn ghost", onclick: () => pickJsonFile(handleCurriculumImport) }, "Import curriculum JSON"),
    h("button", { class: "btn ghost", onclick: modalLoadCurriculumUrl }, "Load from URL"),
    h("button", { class: "btn ghost", onclick: installSampleCurriculum }, "Try sample lifelong tree"),
    h("button", { class: "btn ghost", onclick: modalNewCurriculum }, "+ Blank curriculum")
  ));
  out.push(curCard);

  return out;
}

// ============================================================================
// WORKSPACE CHROME
// ============================================================================
function skyButton() {
  const mode = skyMode();
  const label = mode === "auto" ? "Sky follows your clock" : mode === "day" ? "Daytime sky" : "Night sky";
  return h("button", {
    class: "icon-btn sky-btn", "aria-label": label + ". Change sky", title: label,
    onclick: () => {
      const next = cycleSkyMode();
      render();
      toast(next === "auto" ? "Sky follows your clock" : next === "day" ? "Daytime sky" : "Night sky");
    },
  }, icon(mode === "auto" ? "auto" : mode === "day" ? "sun" : "moon"));
}

function workspaceHeader(title: string, sub?: string) {
  const person = activePerson!;
  const dirty = isCurrentPersonDirty();
  return h("div", { class: "top" },
    h("div", { class: "top-left" },
      avatar(person.profile, true),
      h("div", null,
        h("h1", null, title),
        h("div", { class: "sub" }, person.profile.name + (sub ? " · " + sub : ""))
      )
    ),
    h("div", { class: "top-actions" },
      dirty ? h("button", { class: "btn sm warn-btn", title: "Export person JSON file to save permanently", onclick: exportActivePerson }, "Export") : null,
      skyButton(),
      h("button", { class: "icon-btn", "aria-label": "Switch person", title: "Switch person", onclick: switchToLauncher }, icon("swap")),
      h("button", { class: "icon-btn", "aria-label": "Settings", title: "Settings", onclick: () => setView("settings") }, icon("settings"))
    )
  );
}

function nav() {
  const items: [string, IconName, string][] = [
    ["today", "today", "Today"],
    ["plan", "plan", "Plan"],
    ["skills", "skills", "Skills"],
    ["journal", "journal", "Journal"],
    ["progress", "progress", "Progress"],
  ];
  return h("nav", { class: "tabs" }, h("div", { class: "in" }, items.map(([v, i, l]) =>
    h("button", {
      class: ui.view === v ? "on" : "",
      onclick: () => setView(v),
      "aria-current": ui.view === v ? "page" : null,
    }, h("span", null, icon(i)), l)
  )));
}

// ============================================================================
// TODAY VIEW
// ============================================================================
function reorderBtns(date: string, a: Activity, list: Activity[], i: number) {
  const person = activePerson!;
  return [
    h("button", { class: "mini", "aria-label": "Move up", disabled: i === 0, onclick: () => { M.moveActivity(person, date, a.id, -1); savePerson(); } }, "▲"),
    h("button", { class: "mini", "aria-label": "Move down", disabled: i === list.length - 1, onclick: () => { M.moveActivity(person, date, a.id, 1); savePerson(); } }, "▼"),
  ];
}

function editActivity(a: Activity | null, defaults?: Partial<Activity>): void {
  const person = activePerson!;
  const isNew = !a;
  const d = a || Object.assign({ title: "", subject: "", minutes: 15, days: [1, 2, 3, 4, 5], date: null, notes: "" }, defaults);
  modal(isNew ? "Add activity" : "Edit activity", (body, close) => {
    const title = h("input", { value: d.title, placeholder: "e.g. Math practice", maxlength: 120 });
    const sub = h("select", { value: d.subject },
      [h("option", { value: "" }, "(no subject)")].concat(subjects().map((s) => h("option", { value: s.id }, s.name)))
    );
    const mins = h("input", { type: "number", min: 1, max: 600, inputmode: "numeric", value: d.minutes });
    const notes = h("input", { value: d.notes, placeholder: "Optional details" });
    const days = new Set<number>(d.days);
    let once = !!d.date;
    const date = h("input", { type: "date", value: d.date || ui.date });
    const dayRow = h("div", { class: "days" });
    const drawDays = () => dayRow.replaceChildren(...M.DAY_NAMES.map((n, i) =>
      h("button", { type: "button", class: days.has(i) ? "on" : "", "aria-pressed": String(days.has(i)), onclick: () => { days.has(i) ? days.delete(i) : days.add(i); drawDays(); } }, n)
    ));
    drawDays();
    const dateWrap = h("div", null, field("Date", date));
    const weekWrap = h("div", null, h("div", { class: "muted" }, "Repeats weekly on"), dayRow);
    const sched = h("select", { value: once ? "once" : "weekly", onchange: () => { once = sched.value === "once"; sync(); } },
      h("option", { value: "weekly" }, "Repeats every week"),
      h("option", { value: "once" }, "One time only")
    );
    const sync = () => { dateWrap.style.display = once ? "" : "none"; weekWrap.style.display = once ? "none" : ""; };
    sync();

    body.append(field("Activity", title), field("Subject", sub), field("Minutes (estimate)", mins), field("Schedule", sched), weekWrap, dateWrap, field("Notes", notes));
    const save = h("button", {
      class: "btn",
      onclick: () => {
        if (!title.value.trim()) { title.focus(); return toast("Give the activity a name"); }
        if (!once && days.size === 0) return toast("Pick at least one day");
        const rec: Activity = isNew
          ? { id: M.uid(), order: M.nextOrder(person), title: "", subject: "", minutes: 15, days: [], date: null, notes: "" }
          : a!;
        Object.assign(rec, {
          title: title.value.trim(),
          subject: sub.value,
          minutes: Math.max(1, Math.round(Number(mins.value) || 15)),
          notes: notes.value.trim(),
          days: once ? [] : [...days].sort(),
          date: once ? (M.isDateStr(date.value) ? date.value : ui.date) : null,
        });
        if (isNew) person.activities.push(rec);
        close();
        savePerson();
      },
    }, "Save");
    const acts = h("div", { class: "actions" }, save, h("button", { class: "btn ghost", onclick: close }, "Cancel"));
    if (!isNew && a) {
      acts.append(h("button", {
        class: "btn danger",
        onclick: () => { if (confirmBox("Delete this activity and its checkmarks?")) { M.deleteActivity(person, a.id); close(); savePerson(); } },
      }, "Delete"));
    }
    body.append(acts);
  });
}

function flagBanners(): Child[] {
  if (!activeCurriculum || !activePerson) return [];
  const f = M.flagged(activePerson, activeCurriculum);
  const bad = f.filter((r) => r.level === "behind").map((r) => r.subject.name);
  const risk = f.filter((r) => r.level === "at-risk").map((r) => r.subject.name);
  const msgs: string[] = [];
  if (bad.length) msgs.push("Behind public floor in " + bad.join(", "));
  else if (risk.length) msgs.push("Watch " + risk.join(", ") + " (floor skill coming due)");
  return msgs.length
    ? [h("button", { class: "banner warnbox linkish", onclick: () => setView("progress") }, "⚠ " + msgs.join(" · ") + " — tap for details")]
    : [];
}

function toggleActivity(id: string, e: Event): void {
  const person = activePerson!;
  M.toggleDone(person, ui.date, id);
  if (M.isDone(person, ui.date, id)) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2);
    if (M.activitiesForDay(person, ui.date).every((a) => M.isDone(person, ui.date, a.id))) fireworks();
  }
  savePerson();
}

function viewToday(): Child[] {
  const person = activePerson!;
  const isToday = ui.date === M.dateStr();
  const out: Child[] = [workspaceHeader("Today", longDate(ui.date)), ...flagBanners()];

  out.push(h("div", { class: "datebar" },
    h("button", { class: "icon-btn", "aria-label": "Previous day", onclick: () => { ui.date = M.addDays(ui.date, -1); render(); } }, "‹"),
    h("div", { class: "grow" }, isToday ? "Today" : longDate(ui.date)),
    isToday ? null : h("button", { class: "btn sm ghost", onclick: () => { ui.date = M.dateStr(); render(); } }, "Today"),
    h("button", { class: "icon-btn", "aria-label": "Next day", onclick: () => { ui.date = M.addDays(ui.date, 1); render(); } }, "›")
  ));

  const list = M.activitiesForDay(person, ui.date);
  const total = list.reduce((n, a) => n + a.minutes, 0);
  const doneList = list.filter((a) => M.isDone(person, ui.date, a.id));
  const doneMin = doneList.reduce((n, a) => n + a.minutes, 0);

  const first = person.profile.name.trim().split(/\s+/)[0];
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  out.push(sunArc(
    list.map((a) => ({
      title: a.title,
      color: subjById(a.subject)?.color || M.COLORS[4],
      minutes: a.minutes,
      done: M.isDone(person, ui.date, a.id),
      toggle: (e: Event) => toggleActivity(a.id, e),
    })),
    `${hello}, ${first}. ` + (list.length ? "Finish things to move the sun." : "The sky is clear.")
  ));

  const card = h("section", { class: "card" },
    h("div", { class: "card-h" },
      h("div", { class: "grow" },
        h("h2", null, "Daily checklist"),
        h("div", { class: "muted" }, list.length ? `${doneList.length} of ${list.length} done · ${doneMin} / ${total} min` : "Nothing planned")
      ),
      list.length > 1 ? h("button", { class: "btn sm ghost", "aria-pressed": String(ui.reorder), onclick: () => { ui.reorder = !ui.reorder; render(); } }, ui.reorder ? "Done" : "Reorder") : null
    )
  );

  if (!list.length) {
    card.append(h("div", { class: "empty" }, "No activities for this day. Add one below, or build a weekly routine in Plan."));
  }
  list.forEach((a, i) => {
    const done = M.isDone(person, ui.date, a.id);
    card.append(h("div", { class: "row" + (done ? " done" : "") },
      ui.reorder ? null : h("button", {
        class: "check" + (done ? " on" : ""),
        role: "checkbox",
        "aria-checked": String(done),
        "aria-label": (done ? "Mark not done: " : "Mark done: ") + a.title,
        onclick: (e: Event) => toggleActivity(a.id, e),
      }, done ? "✓" : ""),
      h("div", { class: "grow" },
        h("div", { class: "title" }, a.title),
        h("div", { class: "muted" }, tag(a.subject), a.minutes + " min", a.date ? " · one time" : "", a.notes ? " · " + a.notes : "")
      ),
      ui.reorder ? reorderBtns(ui.date, a, list, i) : null,
      h("button", { class: "mini", "aria-label": "Edit " + a.title, onclick: () => editActivity(a) }, "✎")
    ));
  });

  card.append(h("div", { class: "actions" },
    h("button", { class: "btn ghost", onclick: () => editActivity(null, { date: ui.date, days: [] }) }, "+ Add activity"),
    h("button", { class: "btn ghost", onclick: () => addNote({ date: ui.date }) }, "+ Note")
  ));
  out.push(card);
  return out;
}

// ============================================================================
// PLAN VIEW
// ============================================================================
function pickTemplate(): void {
  const person = activePerson!;
  if (!activeCurriculum || !activeCurriculum.templates.length) return;
  modal("Add from curriculum templates", (body, close) => {
    for (const t of activeCurriculum!.templates) {
      body.append(h("div", { class: "row" },
        h("div", { class: "grow" },
          h("div", { class: "title" }, t.title),
          h("div", { class: "muted" }, tag(t.subject), t.minutes + " min")
        ),
        h("button", {
          class: "btn sm ghost",
          onclick: () => {
            person.activities.push({
              id: M.uid(),
              title: t.title,
              subject: t.subject,
              minutes: t.minutes,
              days: t.days.length ? [...t.days] : [ui.planDay],
              date: null,
              order: M.nextOrder(person),
              notes: "",
            });
            savePerson();
            toast("Added");
          },
        }, "Add")
      ));
    }
    body.append(h("div", { class: "actions" }, h("button", { class: "btn ghost", onclick: close }, "Close")));
  });
}

function viewPlan(): Child[] {
  const person = activePerson!;
  const out: Child[] = [workspaceHeader("Weekly plan", "Repeating schedule")];
  const dayHas = (d: number) => person.activities.filter((a) => !a.date && a.days.includes(d)).length;
  out.push(h("div", { class: "days" }, M.DAY_NAMES.map((n, i) =>
    h("button", { class: ui.planDay === i ? "on" : "", onclick: () => { ui.planDay = i; render(); } }, n, h("small", null, dayHas(i) + " act."))
  )));

  let d = M.dateStr();
  while (M.dow(d) !== ui.planDay) d = M.addDays(d, 1);
  const list = person.activities.filter((a) => !a.date && a.days.includes(ui.planDay)).sort((a, b) => a.order - b.order);
  const dayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][ui.planDay];

  const card = h("section", { class: "card" },
    h("div", { class: "card-h" },
      h("div", { class: "grow" },
        h("h2", null, dayName),
        h("div", { class: "muted" }, list.reduce((n, a) => n + a.minutes, 0) + " min planned")
      )
    )
  );
  if (!list.length) card.append(h("div", { class: "empty" }, "Nothing scheduled on this day."));
  list.forEach((a, i) => card.append(h("div", { class: "row" },
    h("div", { class: "grow" },
      h("div", { class: "title" }, a.title),
      h("div", { class: "muted" }, tag(a.subject), a.minutes + " min · " + a.days.map((x) => M.DAY_NAMES[x]).join(" "))
    ),
    reorderBtns(d, a, list, i),
    h("button", { class: "mini", "aria-label": "Edit " + a.title, onclick: () => editActivity(a) }, "✎")
  )));
  card.append(h("div", { class: "actions" },
    h("button", { class: "btn", onclick: () => editActivity(null, { days: [ui.planDay] }) }, "+ Add activity"),
    activeCurriculum?.templates?.length ? h("button", { class: "btn ghost", onclick: pickTemplate }, "From curriculum…") : null
  ));
  out.push(card);

  const once = person.activities.filter((a) => a.date && a.date >= M.dateStr()).sort((a, b) => a.date!.localeCompare(b.date!));
  if (once.length) {
    out.push(h("section", { class: "card" },
      h("h2", null, "Upcoming one-time"),
      once.map((a) => h("div", { class: "row" },
        h("div", { class: "grow" },
          h("div", { class: "title" }, a.title),
          h("div", { class: "muted" }, longDate(a.date!) + " · " + a.minutes + " min")
        ),
        h("button", { class: "mini", "aria-label": "Edit", onclick: () => editActivity(a) }, "✎")
      ))
    ));
  }
  return out;
}

// ============================================================================
// SKILLS VIEW (Branching Lifelong Subject Trees + AI Personalization + Sealing)
// ============================================================================
function modalAddSubject(): void {
  if (!activeCurriculum) return;
  const cur = activeCurriculum;
  modal("Add subject tree", (body, close) => {
    let color: string = M.COLORS[cur.subjects.length % M.COLORS.length];
    const name = h("input", { placeholder: "e.g. Mathematics, Music, History", maxlength: 60 });
    const desc = h("input", { placeholder: "Optional subject overview", maxlength: 160 });
    const sw = h("div", { class: "swatches" });
    const draw = () => sw.replaceChildren(...M.COLORS.map((c) => h("button", { type: "button", class: c === color ? "on" : "", style: "background:" + c, onclick: () => { color = c; draw(); } })));
    draw();
    body.append(
      field("Subject name", name),
      field("Description (optional)", desc),
      h("div", { class: "muted" }, "Color"), sw,
      h("div", { class: "actions" },
        h("button", {
          class: "btn",
          onclick: async () => {
            if (!name.value.trim()) return toast("Give the subject a name");
            try {
              const sub = M.addSubject(cur, { name: name.value.trim(), color, description: desc.value });
              ui.skillSubject = sub.id;
              close();
              await saveCurriculum();
            } catch (e: any) { toast(e?.message || "Could not add subject"); }
          },
        }, "Add subject"),
        h("button", { class: "btn ghost", onclick: close }, "Cancel")
      )
    );
  });
}

function modalEditNode(subjectId: string, existingNode: SkillNode | null): void {
  if (!activeCurriculum) return;
  const cur = activeCurriculum;
  const isNew = !existingNode;
  const sub = subjById(subjectId) || cur.subjects[0];
  if (!sub) return toast("Add a subject first");

  modal(isNew ? `Add skill to ${sub.name}` : "Edit skill node", (body, close) => {
    const title = h("input", { value: existingNode ? existingNode.title : "", placeholder: "e.g. Linear Algebra", maxlength: 140 });
    const desc = h("input", { value: existingNode ? existingNode.description : "", placeholder: "Optional description", maxlength: 240 });
    const branch = h("input", { value: existingNode ? existingNode.branch : "", placeholder: "e.g. Calculus Track, Statistics Track", maxlength: 60 });
    const f = existingNode?.publicFloor;
    const age = h("input", { type: "number", min: 0, max: 25, step: "0.25", inputmode: "decimal", value: f?.age == null ? "" : f.age, placeholder: "Optional" });
    const grade = h("input", { value: f?.grade || "", placeholder: "e.g. Grade 8", maxlength: 60 });

    const selectedPrereqs = new Set<string>(existingNode ? existingNode.prerequisites : []);
    const candidates = sub.nodes.filter((n) => !existingNode || n.id !== existingNode.id);
    const prereqBox = h("div", { class: "check-list" },
      candidates.length
        ? candidates.map((n) => {
            const cb = h("input", {
              type: "checkbox",
              checked: selectedPrereqs.has(n.id),
              onchange: () => { cb.checked ? selectedPrereqs.add(n.id) : selectedPrereqs.delete(n.id); },
            });
            return h("label", null, cb, n.title + (n.branch ? ` (${n.branch})` : ""));
          })
        : h("div", { class: "muted" }, "No other nodes in this subject yet (this will be a root node).")
    );

    body.append(
      field("Skill title", title),
      field("Description (optional)", desc),
      field("Branch / Track (optional)", branch),
      h("div", { class: "muted" }, "Prerequisites (leave empty for a root node, or pick 1+ parent skills to branch from)"),
      prereqBox,
      field("Public floor age in years (optional)", age),
      field("Public floor label (optional)", grade)
    );

    const acts = h("div", { class: "actions" },
      h("button", {
        class: "btn",
        onclick: async () => {
          if (!title.value.trim()) return toast("Give the skill a title");
          const floor = age.value === "" ? null : { age: Number(age.value), grade: grade.value.trim(), standard: f?.standard || "" };
          try {
            if (isNew) {
              M.addNodeToSubject(cur, sub.id, {
                title: title.value.trim(),
                description: desc.value.trim(),
                branch: branch.value.trim(),
                prerequisites: [...selectedPrereqs],
                publicFloor: floor,
              });
            } else if (existingNode) {
              M.updateNodeInCurriculum(cur, existingNode.id, {
                title: title.value.trim(),
                description: desc.value.trim(),
                branch: branch.value.trim(),
                prerequisites: [...selectedPrereqs],
                publicFloor: floor,
              });
            }
            close();
            await saveCurriculum();
          } catch (e: any) {
            toast(e?.message || "Could not save node");
          }
        },
      }, "Save"),
      h("button", { class: "btn ghost", onclick: close }, "Cancel")
    );

    if (!isNew && existingNode) {
      acts.append(h("button", {
        class: "btn danger",
        onclick: async () => {
          if (!confirmBox("Remove this skill node from the curriculum?")) return;
          M.removeNodeFromCurriculum(cur, existingNode.id);
          close();
          await saveCurriculum();
        },
      }, "Remove"));
    }
    body.append(acts);
  });
}

function badge(level: ProgressLevel) {
  return h("span", { class: "lvl lvl-" + level }, M.LEVEL_LABEL[level]);
}

function floorText(node: SkillNode): string {
  const f = node.publicFloor;
  if (!f) return "";
  return "Public floor: age " + f.age + (f.grade ? " · " + f.grade : "") + (f.standard ? " · " + f.standard : "");
}

function viewNoCurriculumCard() {
  const person = activePerson!;
  const card = h("section", { class: "card" },
    h("h2", null, "Choose or import a curriculum"),
    h("p", { class: "muted" }, "Curriculums are stored separately from your personal progress so you can swap, share, or build lifelong branching skill trees.")
  );
  if (cachedCurriculums.length) {
    for (const c of cachedCurriculums) {
      card.append(h("div", { class: "row" },
        h("div", { class: "grow" },
          h("div", { class: "title" }, c.name),
          h("div", { class: "muted" }, `${c.subjectCount} subjects · ${c.nodeCount} skills`)
        ),
        h("button", {
          class: "btn sm",
          onclick: async () => {
            person.curriculumRef = { id: c.id, providerId: c.providerId, name: c.name };
            await savePerson(false);
            await syncActiveCurriculum();
            render();
          },
        }, "Use")
      ));
    }
  }
  card.append(h("div", { class: "actions" },
    h("button", { class: "btn", onclick: () => pickJsonFile(handleCurriculumImport) }, "Import curriculum JSON"),
    h("button", { class: "btn ghost", onclick: modalLoadCurriculumUrl }, "Load from URL"),
    h("button", { class: "btn ghost", onclick: installSampleCurriculum }, "Try sample lifelong tree"),
    h("button", { class: "btn ghost", onclick: modalNewCurriculum }, "+ Blank curriculum")
  ));
  return card;
}

// ---------- Personalization, Sealing & Proof Modals ----------
function renderPersonalizationSummary(pers: PersonalizationDraft | null, sealed = false) {
  if (!pers) return null;
  return h("div", { class: "pers-box" + (sealed ? " sealed" : "") },
    h("h4", null, (sealed ? "🔒 " : "✨ ") + (pers.title || "Personalized lesson")),
    pers.objectives?.length ? h("div", null, h("b", null, "Objectives:"), h("ul", null, pers.objectives.map((o) => h("li", null, o)))) : null,
    pers.activities?.length ? h("div", null, h("b", null, "Activities:"), h("ul", null, pers.activities.map((a) => h("li", null, a)))) : null,
    pers.materials?.length ? h("div", { class: "muted" }, "Materials: " + pers.materials.join(", ")) : null,
    pers.assessment ? h("div", { class: "muted", style: "margin-top:4px" }, "Check: " + pers.assessment) : null,
    pers.notes ? h("div", { class: "muted", style: "margin-top:4px" }, pers.notes) : null,
    pers.model ? h("div", { class: "muted", style: "margin-top:4px;font-size:.78rem" }, `Generated with ${pers.providerId || "LLM"} (${pers.model})`) : null
  );
}

function modalPersonalizeNode(sub: Subject, node: SkillNode): void {
  const person = activePerson!;
  const existing = person.personalizations?.[node.id] || null;
  modal("✨ Personalize: " + node.title, (body, close) => {
    const promptInput = h("textarea", {
      placeholder: "How should this lesson be personalized? e.g. 'Use LEGO bricks and dinosaurs, keep it hands-on for 20 minutes'",
      style: "min-height:76px",
    }, existing?.prompt || "");
    const titleInput = h("input", { value: existing?.title || "", placeholder: "Personalized lesson title" });
    const objInput = h("textarea", { placeholder: "One objective per line", style: "min-height:70px" }, (existing?.objectives || []).join("\n"));
    const actInput = h("textarea", { placeholder: "One activity per line", style: "min-height:80px" }, (existing?.activities || []).join("\n"));
    const matInput = h("input", { value: (existing?.materials || []).join(", "), placeholder: "Comma-separated materials" });
    const assessInput = h("input", { value: existing?.assessment || "", placeholder: "How will you know they mastered it?" });
    const notesInput = h("input", { value: existing?.notes || "", placeholder: "Extra notes" });
    let meta = { providerId: existing?.providerId || "manual", model: existing?.model || "" };

    const genBtn = h("button", {
      class: "btn",
      onclick: async () => {
        genBtn.disabled = true;
        genBtn.textContent = "Generating…";
        try {
          const result = await llm.personalize({
            person,
            subject: sub,
            node,
            prompt: promptInput.value.trim(),
          });
          titleInput.value = result.title || "";
          objInput.value = (result.objectives || []).join("\n");
          actInput.value = (result.activities || []).join("\n");
          matInput.value = (result.materials || []).join(", ");
          assessInput.value = result.assessment || "";
          notesInput.value = result.notes || "";
          meta = { providerId: result.providerId, model: result.model };
          toast("Personalized lesson generated!");
        } catch (e: any) {
          toast(e?.message || "Generation failed");
        } finally {
          genBtn.disabled = false;
          genBtn.textContent = "✨ Generate with AI";
        }
      },
    }, "✨ Generate with AI");

    body.append(
      h("div", { class: "muted" }, "Personalize this skill node for " + person.profile.name + ". You can generate with your hooked-up LLM or edit manually. Once this lesson is completed & sealed, an immutable copy is saved to the Accomplishment Record."),
      field("Personalization prompt for AI", promptInput),
      h("div", { class: "actions", style: "margin-top:0" },
        genBtn,
        h("button", { class: "btn sm ghost", onclick: () => { close(); modalLlmSetup(); } }, "Configure LLM")
      ),
      h("hr", { style: "border:0;border-top:1px solid var(--line);margin:2px 0" }),
      field("Lesson title", titleInput),
      field("Objectives (one per line)", objInput),
      field("Activities (one per line)", actInput),
      field("Materials (comma-separated)", matInput),
      field("Assessment / check for mastery", assessInput),
      field("Notes", notesInput)
    );

    const acts = h("div", { class: "actions" },
      h("button", {
        class: "btn",
        onclick: async () => {
          const draft = M.normalizePersonalization({
            title: titleInput.value,
            objectives: objInput.value.split("\n"),
            activities: actInput.value.split("\n"),
            materials: matInput.value.split(","),
            assessment: assessInput.value,
            notes: notesInput.value,
            prompt: promptInput.value,
            providerId: meta.providerId,
            model: meta.model,
            generatedAt: new Date().toISOString(),
          });
          if (!draft) return toast("Fill in at least a title or activity");
          if (!person.personalizations) person.personalizations = {};
          person.personalizations[node.id] = draft;
          close();
          await savePerson();
          toast("Personalized draft saved");
        },
      }, "Save draft"),
      h("button", { class: "btn ghost", onclick: close }, "Cancel")
    );
    if (existing) {
      acts.append(h("button", {
        class: "btn danger",
        onclick: async () => {
          delete person.personalizations[node.id];
          close();
          await savePerson();
          toast("Draft removed");
        },
      }, "Clear draft"));
    }
    body.append(acts);
  });
}

function modalCompleteAndSeal(sub: Subject, node: SkillNode): void {
  const person = activePerson!;
  const pers = person.personalizations?.[node.id] || null;
  modal("🔒 Complete & Seal Lesson", (body, close) => {
    const dateInput = h("input", { type: "date", value: M.dateStr() });
    const evidence = h("textarea", { placeholder: "Optional proof / observation (e.g. 'Built 3 examples independently and explained why it works')" });
    body.append(...[
      h("div", { class: "banner info" },
        "Completing this lesson will write an immutable, SHA-256 hash-chained entry to ",
        h("b", null, person.profile.name + "'s Accomplishment Record"),
        ". Once sealed, this completed lesson cannot be edited or undone."
      ),
      h("div", null, h("b", null, node.title), node.branch ? h("span", { class: "tag soft", style: "margin-left:6px" }, node.branch) : null),
      pers ? renderPersonalizationSummary(pers, false) : null,
      field("Completion date", dateInput),
      field("Evidence / notes (optional)", evidence),
      h("div", { class: "actions" },
        h("button", {
          class: "btn",
          onclick: async () => {
            const d = M.isDateStr(dateInput.value) ? dateInput.value : M.dateStr();
            try {
              activeRecord = await activeRecordProvider().appendEntry(
                person.profile.id,
                person.profile.name,
                {
                  kind: "skill_completion",
                  date: d,
                  curriculum: activeCurriculum,
                  subject: sub,
                  node,
                  personalization: pers,
                  evidence: evidence.value.trim(),
                }
              );
              activeRecordCheck = await M.verifyRecordChain(activeRecord);
              M.setSkillStatus(person, node.id, "mastered", d);
              close();
              await savePerson();
              startShootingStar();
              fireworks();
              toast("Lesson completed & sealed in Accomplishment Record");
            } catch (e: any) {
              toast(e?.message || "Could not seal record");
            }
          },
        }, "🔒 Seal & Mark Mastered"),
        h("button", { class: "btn ghost", onclick: close }, "Cancel")
      ),
    ].filter((x) => x !== null));
  });
}

function modalViewSealedProof(entry: RecordEntry): void {
  modal("🔒 Sealed Accomplishment Proof", (body, close) => {
    body.append(...[
      h("div", { class: "muted" }, `Entry #${entry.seq} · Completed ${longDate(entry.date)}`),
      h("h3", null, entry.nodeSnapshot.title),
      entry.nodeSnapshot.description ? h("div", { class: "muted" }, entry.nodeSnapshot.description) : null,
      h("div", { class: "muted" },
        entry.subject.name ? h("span", { class: "tag", style: "background:" + entry.subject.color }, entry.subject.name) : null,
        entry.curriculum.name ? "Curriculum: " + entry.curriculum.name : ""
      ),
      entry.personalizationSnapshot ? renderPersonalizationSummary(entry.personalizationSnapshot, true) : null,
      entry.evidence ? h("div", { class: "card", style: "margin:4px 0" }, h("b", null, "Evidence / Notes"), h("div", { style: "white-space:pre-wrap;margin-top:4px" }, entry.evidence)) : null,
      h("div", { class: "muted" }, "Cryptographic Verification (SHA-256)"),
      h("div", { class: "hash-box" },
        `timestamp: ${entry.completedAt}\nprevHash:  ${entry.prevHash}\nhash:      ${entry.hash}`
      ),
      h("div", { class: "actions" },
        h("button", { class: "btn ghost", onclick: close }, "Close")
      ),
    ].filter((x) => x !== null));
  });
}

function modalLlmSetup(): void {
  const cfg = llm.getConfig();
  const selectedId = cfg.providerId || llm.registry.getActiveId() || "openai-compat";

  modal("AI / LLM Personalization Hookup", (body, close) => {
    const provSelect = h("select", { value: selectedId });
    for (const p of llm.registry.list()) {
      provSelect.append(h("option", { value: p.id }, p.name));
    }
    const baseUrl = h("input", { placeholder: "https://api.openai.com/v1" });
    const apiKey = h("input", { type: "password", placeholder: "API key (stored only on this device)" });
    const model = h("input", { placeholder: "Model name" });
    const descEl = h("div", { class: "muted" });
    const defaultCtx = h("textarea", {
      placeholder: "Optional default learner context sent with every personalization request (e.g. interests, learning style, preferred session length)",
      style: "min-height:72px",
    }, cfg.defaultContext || "");

    const syncProviderFields = () => {
      const prov = llm.registry.get(provSelect.value);
      const saved = { ...(prov?.defaultConfig || {}), ...(cfg.providers?.[provSelect.value] || {}) };
      baseUrl.value = saved.baseUrl || "";
      apiKey.value = saved.apiKey || "";
      model.value = saved.model || "";
      descEl.textContent = prov?.description || "";
    };
    provSelect.addEventListener("change", syncProviderFields);
    syncProviderFields();

    body.append(
      h("p", { class: "muted" }, "Hook up any LLM API to personalize individual skill nodes or chapters. Keys stay strictly in your browser's localStorage and are never included in exported files."),
      field("Provider", provSelect),
      descEl,
      field("Base URL", baseUrl),
      field("API Key", apiKey),
      field("Model", model),
      field("Default learner context (optional)", defaultCtx),
      h("div", { class: "actions" },
        h("button", {
          class: "btn",
          onclick: () => {
            const nextProviders = { ...(cfg.providers || {}) };
            nextProviders[provSelect.value] = {
              baseUrl: baseUrl.value.trim(),
              apiKey: apiKey.value.trim(),
              model: model.value.trim(),
            };
            llm.saveConfig({
              providerId: provSelect.value,
              defaultContext: defaultCtx.value.trim(),
              providers: nextProviders,
            });
            close();
            toast("LLM settings saved");
            render();
          },
        }, "Save LLM config"),
        h("button", { class: "btn ghost", onclick: close }, "Cancel")
      )
    );
  });
}

function viewSkills(): Child[] {
  const person = activePerson!;
  const out: Child[] = [workspaceHeader("Skill Trees", activeCurriculum ? activeCurriculum.name : "No curriculum selected")];
  if (!activeCurriculum) {
    out.push(viewNoCurriculumCard());
    return out;
  }

  const subs = activeCurriculum.subjects;
  if (!ui.skillSubject || !subs.some((s) => s.id === ui.skillSubject)) {
    ui.skillSubject = subs[0] ? subs[0].id : "";
    ui.skillBranch = "";
  }

  out.push(h("div", { class: "pill-bar", role: "tablist" },
    ...subs.map((s) => h("button", {
      class: "chip" + (ui.skillSubject === s.id ? " on" : ""),
      onclick: () => { ui.skillSubject = s.id; ui.skillBranch = ""; render(); },
    }, h("span", { class: "tag", style: "background:" + s.color + ";margin:0;padding:4px;border-radius:50%" }, ""), s.name)),
    h("button", { class: "chip", onclick: modalAddSubject }, "+ Subject")
  ));

  if (!subs.length) {
    out.push(h("section", { class: "card" },
      h("div", { class: "empty" }, "This curriculum has no subjects yet. Add your first subject tree!"),
      h("div", { class: "actions", style: "justify-content:center" },
        h("button", { class: "btn", onclick: modalAddSubject }, "+ Add subject")
      )
    ));
    return out;
  }

  const sub = subjById(ui.skillSubject)!;
  const status = M.subjectTreeStatus(person, activeCurriculum, sub.id);
  const nodeMap = status ? status.tree.nodeMap : new Map<string, SkillNode>();
  const depthMap = status ? status.tree.depthMap : new Map<string, number>();

  const card = h("section", { class: "card" },
    h("div", { class: "card-h" },
      h("div", { class: "grow" },
        h("h2", null, sub.name),
        sub.description ? h("div", { class: "muted" }, sub.description) : null
      ),
      status ? badge(status.level) : null
    )
  );

  if (status) {
    const pctMastered = Math.round((status.mastered / status.total) * 100);
    const pctPracticing = Math.round((status.practicing / status.total) * 100);
    card.append(
      h("div", { class: "bar" },
        h("i", { style: `width:${pctMastered}%;background:${sub.color}` }),
        h("i", { style: `width:${pctPracticing}%;background:${sub.color};opacity:.4` })
      ),
      h("div", { class: "muted" },
        `${status.mastered} of ${status.total} mastered · ${status.practicing} practicing · ${status.unlocked.length} ready next`
      )
    );

    if (status.branchSummary.length > 1) {
      card.append(h("div", { class: "branch-grid" },
        h("button", {
          class: "branch-pill" + (ui.skillBranch === "" ? " on" : ""),
          onclick: () => { ui.skillBranch = ""; render(); },
        }, "All branches"),
        ...status.branchSummary.map((b) => h("button", {
          class: "branch-pill" + (ui.skillBranch === b.name ? " on" : ""),
          onclick: () => { ui.skillBranch = ui.skillBranch === b.name ? "" : b.name; render(); },
        }, b.name, h("span", { class: "muted" }, `${b.mastered}/${b.total}`)))
      ));
    }

    card.append(h("div", { class: "actions" },
      h("button", {
        class: "btn sm " + (ui.skillFilter === "all" ? "" : "ghost"),
        onclick: () => { ui.skillFilter = "all"; render(); },
      }, "Full tree"),
      h("button", {
        class: "btn sm " + (ui.skillFilter === "unlocked" ? "" : "ghost"),
        onclick: () => { ui.skillFilter = "unlocked"; render(); },
      }, `Unlocked next (${status.unlocked.length})`),
      h("button", { class: "btn sm ghost", onclick: () => modalEditNode(sub.id, null) }, "+ Add skill node")
    ));

    const unlockedSet = new Set(status.unlocked.map((n) => n.id));
    const matches = (n: SkillNode) =>
      (!ui.skillBranch || n.branch === ui.skillBranch) && (ui.skillFilter !== "unlocked" || unlockedSet.has(n.id));

    const nodeCard = (node: SkillNode, indent: boolean) => {
      const cur = M.skillStatus(person, node.id);
      const sealedEntry = M.getSealedEntry(activeRecord, node.id);
      const isSealed = Boolean(sealedEntry);
      const draftPers = person.personalizations?.[node.id] || null;
      const unlocked = M.isNodeUnlocked(person, node);
      const depth = Math.min(depthMap.get(node.id) || 0, 5);
      const overdue = status.overdue.includes(node);

      const cls = [
        "tree-node",
        isSealed ? "sealed" : cur.status === "mastered" ? "mastered" : cur.status === "practicing" ? "practicing" : unlocked ? "unlocked" : "locked",
      ].join(" ");

      const prereqChips = node.prerequisites.map((pid) => {
        const pn = nodeMap.get(pid) || M.findNode(activeCurriculum, pid)?.node;
        const met = M.skillStatus(person, pid).status === "mastered";
        return h("span", { class: "prereq-chip" + (met ? " met" : "") }, (met ? "✓ " : "↳ ") + (pn ? pn.title : pid));
      });

      return h("div", {
        class: cls,
        style: indent ? `margin-left:${depth * 14}px` : "",
      },
        h("div", { class: "tree-head" },
          h("div", { class: "grow" },
            h("div", { class: "title" },
              node.title,
              " ",
              node.branch ? h("span", { class: "tag soft" }, node.branch) : null,
              isSealed ? h("span", { class: "tag sealed" }, "🔒 Sealed") : null,
              !isSealed && draftPers ? h("span", { class: "tag ai" }, "✨ Personalized") : null,
              !isSealed && unlocked && cur.status !== "mastered" ? h("span", { class: "tag ready" }, "Ready") : null
            ),
            node.description ? h("div", { class: "muted" }, node.description) : null,
            prereqChips.length ? h("div", { class: "prereqs" }, h("span", null, "After:"), ...prereqChips) : null,
            node.publicFloor ? h("div", { class: "muted" + (overdue ? " warn" : "") }, (overdue ? "⚠ Past public floor · " : "") + floorText(node)) : null,
            isSealed && sealedEntry
              ? h("div", { class: "muted" }, "Completed & locked on " + longDate(sealedEntry.date))
              : cur.date ? h("div", { class: "muted" }, M.STATUS_LABEL[cur.status] + " · " + longDate(cur.date)) : null
          ),
          isSealed && sealedEntry
            ? h("button", { class: "btn sm ghost", onclick: () => modalViewSealedProof(sealedEntry) }, "View proof")
            : h("div", { style: "display:flex;gap:4px;flex:none" },
                h("button", { class: "btn sm ghost", title: "Personalize with AI", onclick: () => modalPersonalizeNode(sub, node) }, draftPers ? "✨ Edit" : "✨ Personalize"),
                h("button", { class: "mini", "aria-label": "Edit " + node.title, onclick: () => modalEditNode(sub.id, node) }, "✎"))
        ),
        isSealed && sealedEntry?.personalizationSnapshot
          ? renderPersonalizationSummary(sealedEntry.personalizationSnapshot, true)
          : !isSealed && draftPers
            ? renderPersonalizationSummary(draftPers, false)
            : null,
        h("div", { class: "seg", role: "group", "aria-label": "Status of " + node.title },
          M.STATUSES.map((st) => h("button", {
            class: (cur.status === st ? "on " : "") + st,
            "aria-pressed": String(cur.status === st),
            disabled: isSealed,
            title: isSealed ? "Locked in Accomplishment Record" : null,
            onclick: () => {
              if (isSealed) return;
              if (st === "mastered") {
                modalCompleteAndSeal(sub, node);
              } else {
                M.setSkillStatus(person, node.id, st);
                savePerson();
              }
            },
          }, st === "mastered" ? "🔒 Mastered" : M.STATUS_LABEL[st]))
        )
      );
    };

    const stateOf = (node: SkillNode): StarState => {
      if (M.getSealedEntry(activeRecord, node.id)) return "sealed";
      const st = M.skillStatus(person, node.id).status;
      if (st === "mastered" || st === "practicing") return st;
      return M.isNodeUnlocked(person, node) ? "ready" : "locked";
    };

    const view = h("div", { class: "seg view-switch", role: "group", "aria-label": "Skill view" },
      (["sky", "list"] as const).map((v) => h("button", {
        class: ui.skillView === v ? "on" : "",
        "aria-pressed": String(ui.skillView === v),
        onclick: () => { ui.skillView = v; localStorage.setItem("school:v2:skill-view", v); render(); },
      }, v === "sky" ? "✦ Constellation" : "☰ List")));
    const filters = card.querySelector(".branch-grid") || card.querySelector(".actions");
    card.insertBefore(view, filters);

    if (ui.skillView === "sky") {
      for (const el of [
        constellation(
          status.nodes.map((node) => ({ node, state: stateOf(node), dim: !matches(node) })),
          depthMap,
          sub.color,
          sub.id,
          (node) => modal(node.title, (body, close) => {
            body.classList.add("node-sheet");
            const el = nodeCard(node, false);
            // Changing status redraws the sky behind, so get out of the way.
            el.addEventListener("click", (e) => {
              const b = (e.target as Element).closest(".seg button");
              if (b && !b.classList.contains("mastered")) close();
            });
            body.append(el, h("div", { class: "actions" }, h("button", { class: "btn ghost", onclick: close }, "Close")));
          })
        ),
        h("div", { class: "key" }, (Object.keys(STAR_LABEL) as StarState[]).map((k) =>
          h("span", { class: k }, h("i"), STAR_LABEL[k])))
      ]) card.insertBefore(el, filters);
    } else {
      const visibleNodes = status.nodes.filter(matches);
      const listEl = h("div", { class: "tree-list" });
      if (!visibleNodes.length) {
        listEl.append(h("div", { class: "empty" }, "No skill nodes match this filter."));
      }
      for (const node of visibleNodes) listEl.append(nodeCard(node, ui.skillFilter === "all" && !ui.skillBranch));
      card.append(listEl);
    }
  } else {
    card.append(
      h("div", { class: "empty" }, `No skill nodes in ${sub.name} yet.`),
      h("div", { class: "actions", style: "justify-content:center" },
        h("button", { class: "btn", onclick: () => modalEditNode(sub.id, null) }, "+ Add first skill node")
      )
    );
  }

  out.push(card);
  return out;
}

// ============================================================================
// JOURNAL VIEW
// ============================================================================
function addNote(defaults?: Partial<JournalNote>, existing?: JournalNote): void {
  const person = activePerson!;
  const n = existing || Object.assign({ date: M.dateStr(), subject: "", text: "" }, defaults);
  modal(existing ? "Edit note" : "New note", (body, close) => {
    const date = h("input", { type: "date", value: n.date });
    const sub = h("select", { value: n.subject },
      [h("option", { value: "" }, "(no subject)")].concat(subjects().map((s) => h("option", { value: s.id }, s.name)))
    );
    const text = h("textarea", { placeholder: "What happened? What clicked, or what needs more practice?" }, n.text);
    body.append(field("Date", date), field("Subject tag (optional)", sub), field("Note", text));
    const acts = h("div", { class: "actions" },
      h("button", {
        class: "btn",
        onclick: () => {
          if (!text.value.trim()) return toast("Write something first");
          if (!M.isDateStr(date.value)) return toast("Pick a date");
          const rec: JournalNote = existing || { id: M.uid(), date: date.value, subject: sub.value, text: "", createdAt: new Date().toISOString() };
          Object.assign(rec, { date: date.value, subject: sub.value, text: text.value.trim() });
          if (!existing) person.notes.push(rec);
          close();
          savePerson();
        },
      }, "Save"),
      h("button", { class: "btn ghost", onclick: close }, "Cancel")
    );
    if (existing) {
      acts.append(h("button", {
        class: "btn danger",
        onclick: () => {
          if (confirmBox("Delete this note?")) {
            person.notes = person.notes.filter((x) => x.id !== existing.id);
            close();
            savePerson();
          }
        },
      }, "Delete"));
    }
    body.append(acts);
  });
}

function viewJournal(): Child[] {
  const person = activePerson!;
  const out: Child[] = [workspaceHeader("Journal", "Notes & observations")];
  const filter = h("select", { "aria-label": "Filter by subject", value: ui.jsubject, onchange: (e: Event) => { ui.jsubject = (e.target as HTMLSelectElement).value; render(); } },
    [h("option", { value: "" }, "All subjects")].concat(subjects().map((s) => h("option", { value: s.id }, s.name)))
  );
  out.push(h("div", { class: "actions", style: "margin:0" },
    h("button", { class: "btn", onclick: () => addNote() }, "+ New note"),
    filter
  ));

  const notes = person.notes
    .filter((n) => !ui.jsubject || n.subject === ui.jsubject)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  if (!notes.length) out.push(h("div", { class: "empty" }, "No notes yet."));
  for (const n of notes) {
    out.push(h("section", { class: "card" },
      h("div", { class: "card-h" },
        h("div", { class: "grow" },
          h("b", null, longDate(n.date)),
          " ",
          tag(n.subject)
        ),
        h("button", { class: "mini", "aria-label": "Edit note", onclick: () => addNote(undefined, n) }, "✎")
      ),
      h("div", { style: "white-space:pre-wrap;overflow-wrap:anywhere" }, n.text)
    ));
  }
  return out;
}

// ============================================================================
// PROGRESS VIEW
// ============================================================================
function viewProgress(): Child[] {
  const person = activePerson!;
  const out: Child[] = [workspaceHeader("Progress", activeCurriculum ? activeCurriculum.name : "Summary")];
  const st = M.streak(person);
  const rows = activeCurriculum ? M.progress(person, activeCurriculum) : [];
  const bad = rows.filter((r) => r.level === "behind");
  const risk = rows.filter((r) => r.level === "at-risk");

  const summaryCard = h("section", { class: "card" },
    h("div", { class: "card-h" },
      avatar(person.profile, true),
      h("div", { class: "grow" },
        h("h2", null, person.profile.name),
        h("div", { class: "muted" }, M.ageDecimal(person.profile) != null ? "Age " + ageText(M.ageDecimal(person.profile)) : "Self-paced learner")
      )
    ),
    bad.length || risk.length
      ? h("div", { class: "banner warnbox" },
          bad.length ? h("div", null, "⚠ Behind public floor: ", h("b", null, bad.map((r) => r.subject.name).join(", "))) : null,
          risk.length ? h("div", null, `Watch (coming due within ${Math.round(person.settings.riskWindowYears * 12)} months): `, h("b", null, risk.map((r) => r.subject.name).join(", "))) : null
        )
      : null,
    h("div", { class: "stats" },
      h("div", { class: "stat" }, h("b", null, (st.current ? "🔥 " : "") + st.current), h("span", null, "day streak")),
      h("div", { class: "stat" }, h("b", null, st.total), h("span", null, "days logged")),
      h("div", { class: "stat" }, h("b", null, M.activitiesDoneLast7(person)), h("span", null, "activities, 7d"))
    ),
    h("div", { class: "muted" }, `Longest streak: ${st.longest} day${st.longest === 1 ? "" : "s"}.`)
  );
  out.push(summaryCard);

  if (!activeCurriculum) {
    out.push(viewNoCurriculumCard());
    return out;
  }

  out.push(orbitRings(rows.map((r) => ({
    name: r.subject.name, color: r.subject.color, mastered: r.mastered, practicing: r.practicing, total: r.total,
  }))));

  for (const r of rows) {
    const pctMastered = Math.round((r.mastered / r.total) * 100);
    const pctPracticing = Math.round((r.practicing / r.total) * 100);
    out.push(h("section", { class: "card" },
      h("div", { class: "card-h" },
        h("h2", { class: "grow" }, r.subject.name),
        badge(r.level)
      ),
      h("div", { class: "bar" },
        h("i", { style: `width:${pctMastered}%;background:${r.subject.color}` }),
        h("i", { style: `width:${pctPracticing}%;background:${r.subject.color};opacity:.4` })
      ),
      h("div", { class: "muted" }, `${r.mastered} / ${r.total} mastered (${pctMastered}%) · ${r.practicing} practicing`),
      r.branchSummary.length
        ? h("div", { class: "branch-grid" }, r.branchSummary.map((b) =>
            h("span", { class: "branch-pill" }, b.name, h("span", { class: "muted" }, `${b.mastered}/${b.total}`))
          ))
        : null,
      r.unlocked.length
        ? h("div", { class: "muted", style: "margin-top:6px" }, "Unlocked next: ", h("b", null, r.unlocked.slice(0, 4).map((n) => n.title).join(" · ")))
        : h("div", { class: "muted", style: "margin-top:6px" }, "All nodes in this tree are mastered!"),
      r.overdue.length ? h("div", { class: "muted warn", style: "margin-top:4px" }, "Behind on: " + r.overdue.map((n) => n.title).join("; ")) : null,
      !r.overdue.length && r.upcoming.length ? h("div", { class: "muted", style: "margin-top:4px" }, "Coming due soon: " + r.upcoming.map((n) => n.title).join("; ")) : null
    ));
  }

  const entries = activeRecord?.entries || [];
  const recCard = h("section", { class: "card" },
    h("div", { class: "card-h" },
      h("div", { class: "grow" },
        h("h2", null, "🔒 Sealed Accomplishments"),
        h("div", { class: "muted" }, `${entries.length} immutable record${entries.length === 1 ? "" : "s"}`)
      ),
      h("span", { class: "tag " + (activeRecordCheck.valid ? "ok" : "dirty") },
        activeRecordCheck.valid ? "✓ SHA-256 Verified" : "⚠ Chain warning")
    )
  );
  if (!entries.length) {
    recCard.append(h("div", { class: "empty" }, "Mark any skill Mastered to seal an immutable proof entry here."));
  } else {
    for (const e of [...entries].reverse()) {
      recCard.append(h("div", { class: "row" },
        h("div", { class: "grow" },
          h("div", { class: "title" },
            e.nodeSnapshot.title,
            " ",
            e.personalizationSnapshot ? h("span", { class: "tag ai" }, "✨ Personalized") : null
          ),
          h("div", { class: "muted" },
            e.subject.name ? h("span", { class: "tag", style: "background:" + e.subject.color }, e.subject.name) : null,
            longDate(e.date),
            e.evidence ? " · " + e.evidence : ""
          )
        ),
        h("button", { class: "btn sm ghost", onclick: () => modalViewSealedProof(e) }, "Proof")
      ));
    }
  }
  recCard.append(h("div", { class: "actions" },
    h("button", { class: "btn ghost", onclick: exportActiveRecord }, "Export Accomplishment Record JSON")
  ));
  out.push(recCard);
  return out;
}

// ============================================================================
// SETTINGS VIEW
// ============================================================================
function viewSettings(): Child[] {
  const person = activePerson!;
  const pp = activePersonProvider();
  const dirty = isCurrentPersonDirty();
  const out: Child[] = [
    h("div", { class: "top" },
      h("div", null, h("h1", null, "Settings"), h("div", { class: "sub" }, "Person, storage type, curriculum & AI")),
      h("div", { class: "top-actions" }, skyButton(), h("button", { class: "btn", onclick: () => setView("today") }, "Done"))
    ),
  ];

  // Person card
  out.push(h("section", { class: "card" },
    h("div", { class: "card-h" },
      avatar(person.profile, true),
      h("div", { class: "grow" },
        h("h2", null, person.profile.name),
        h("div", { class: "muted" }, ageLabel(person.profile), dirty ? " · changes not exported to file" : "")
      ),
      h("button", { class: "mini", "aria-label": "Edit profile", onclick: () => modalCreateOrEditPerson(person) }, "✎")
    ),
    h("div", { class: "actions" },
      h("button", { class: "btn", onclick: exportActivePerson }, "Export person JSON"),
      h("button", { class: "btn ghost", onclick: () => pickJsonFile(handlePersonImport) }, "Import person JSON"),
      h("button", { class: "btn ghost", onclick: switchToLauncher }, "Switch person")
    )
  ));

  // Storage Type card
  out.push(h("section", { class: "card" },
    h("h2", null, "Storage Type"),
    h("p", { class: "muted" }, `Active: ${pp.name}. You can change this at any time. Progress is stored per person and separate from curriculum data.`),
    h("div", { class: "provider-grid" },
      personRegistry.list().map((prov) => h("button", {
        class: "provider-opt" + (prov.id === pp.id ? " on" : ""),
        onclick: async () => {
          if (prov.id === pp.id) return;
          personRegistry.setActive(prov.id);
          await refreshLists();
          toast("Switched storage type to " + prov.name);
          switchToLauncher();
        },
      }, h("b", null, prov.name), h("div", { class: "muted" }, prov.description)))
    ),
    h("div", { class: "actions" },
      h("button", { class: "btn ghost", onclick: modalFirebaseSetup }, "Configure Firebase Cloud")
    )
  ));

  // Curriculum API card
  const curCard = h("section", { class: "card" },
    h("h2", null, "Curriculum API"),
    h("p", { class: "muted" }, activeCurriculum
      ? `Active: ${activeCurriculum.name} (${activeCurriculum.subjects.length} subjects, ${M.allCurriculumNodes(activeCurriculum).length} skill nodes)`
      : "No curriculum attached to this person yet.")
  );

  if (cachedCurriculums.length) {
    const sel = h("select", {
      value: activeCurriculum ? `${activeCurriculumProvider?.id || ""}|${activeCurriculum.id}` : "",
      onchange: async (e: Event) => {
        const val = (e.target as HTMLSelectElement).value;
        if (!val) return;
        const [provId, curId] = val.split("|");
        const found = cachedCurriculums.find((c) => c.id === curId && c.providerId === provId);
        person.curriculumRef = { id: curId, providerId: provId, name: found ? found.name : "" };
        await savePerson(false);
        await syncActiveCurriculum();
        ui.skillSubject = "";
        ui.skillBranch = "";
        render();
      },
    },
      [h("option", { value: "" }, "(none)")].concat(
        cachedCurriculums.map((c) => h("option", { value: `${c.providerId}|${c.id}` }, `${c.name} [${c.providerName || c.providerId}]`))
      )
    );
    curCard.append(field("Active curriculum for " + person.profile.name, sel));
  }

  curCard.append(
    h("div", { class: "actions" },
      h("button", { class: "btn", onclick: () => pickJsonFile(handleCurriculumImport) }, "Import curriculum JSON"),
      h("button", { class: "btn ghost", onclick: modalLoadCurriculumUrl }, "Load from URL"),
      h("button", { class: "btn ghost", onclick: installSampleCurriculum }, "Load sample lifelong tree"),
      h("button", { class: "btn ghost", onclick: modalNewCurriculum }, "+ Blank curriculum"),
      activeCurriculum ? h("button", {
        class: "btn ghost",
        onclick: () => downloadJson(`school-curriculum-${M.slugify(activeCurriculum!.name)}.json`, M.exportCurriculumFile(activeCurriculum!)),
      }, "Export curriculum JSON") : null
    ),
    field("Flag a skill as “at risk” when its public floor is due within", h("select", {
      value: String(person.settings.riskWindowYears),
      onchange: (e: Event) => { person.settings.riskWindowYears = Number((e.target as HTMLSelectElement).value); savePerson(); },
    }, [["0.25", "3 months"], ["0.5", "6 months"], ["1", "12 months"]].map(([v, l]) => h("option", { value: v }, l))))
  );
  out.push(curCard);

  // Accomplishment Record (3rd data shape) card
  const recEntries = activeRecord?.entries || [];
  out.push(h("section", { class: "card" },
    h("div", { class: "card-h" },
      h("div", { class: "grow" },
        h("h2", null, "Accomplishment Record (Immutable Proof)"),
        h("div", { class: "muted" }, `${recEntries.length} sealed entr${recEntries.length === 1 ? "y" : "ies"} · append-only SHA-256 hash chain`)
      ),
      h("span", { class: "tag " + (activeRecordCheck.valid ? "ok" : "dirty") },
        activeRecordCheck.valid ? "✓ Verified" : "⚠ Check failed")
    ),
    h("p", { class: "muted" }, "Every time a lesson or personalized chapter is completed, a locked snapshot is appended here. Completed entries cannot be edited. Export this file as verifiable proof of what was accomplished."),
    h("div", { class: "actions" },
      h("button", { class: "btn", onclick: exportActiveRecord }, "Export Record JSON"),
      h("button", {
        class: "btn ghost",
        onclick: () => pickJsonFile(async (raw) => {
          const imported = await activeRecordProvider().importRecord(raw);
          await refreshActiveRecord();
          toast(`Imported verified record (${imported.entries.length} entries)`);
          render();
        }),
      }, "Import Record JSON"),
      h("button", {
        class: "btn ghost",
        onclick: () => pickJsonFile(async (raw) => {
          const check = await M.verifyRecordChain(raw);
          toast(check.valid
            ? `✓ Valid record: all ${check.checked} entries verified`
            : `⚠ Verification failed: ${check.errors[0]}`);
        }),
      }, "Verify Record File")
    )
  ));

  // AI / LLM Personalization card
  const llmCfg = llm.getConfig();
  const activeLlm = llm.registry.getActive();
  const activeLlmModel = activeLlm ? (llmCfg.providers?.[activeLlm.id]?.model || activeLlm.defaultConfig?.model || "") : "";
  out.push(h("section", { class: "card" },
    h("h2", null, "AI / LLM Personalization"),
    h("p", { class: "muted" }, `Provider: ${activeLlm ? activeLlm.name : "None"}${activeLlmModel ? " (" + activeLlmModel + ")" : ""}. Hook up OpenAI, Gemini, Anthropic, Ollama, or a custom agent to personalize any skill node or chapter.`),
    h("div", { class: "actions" },
      h("button", { class: "btn ghost", onclick: modalLlmSetup }, "Configure LLM API")
    )
  ));

  return out;
}

// ============================================================================
// RENDER & INIT
// ============================================================================
let shownScreen = "";

function render(): void {
  const keep = window.scrollY;
  const screen = activePerson ? ui.view + ":" + activePerson.profile.id : "launcher";
  // Entrance animations play when you arrive somewhere, not on every checkmark.
  app.classList.toggle("enter", screen !== shownScreen);
  shownScreen = screen;
  app.dataset.view = activePerson ? ui.view : "launcher";
  setEarnedStars((activePerson && activeRecord?.entries || []).map((e) => ({ seed: e.hash, color: e.subject.color })));

  if (!activePerson) {
    app.replaceChildren(...(viewLauncher().filter(Boolean) as Node[]));
    window.scrollTo(0, keep);
    return;
  }
  const views: Record<string, () => Child[]> = {
    today: viewToday,
    plan: viewPlan,
    skills: viewSkills,
    journal: viewJournal,
    progress: viewProgress,
    settings: viewSettings,
  };
  const v = views[ui.view] || viewToday;
  const scroller = app.querySelector(".constellation");
  const scrolled = scroller && !app.classList.contains("enter") ? { left: scroller.scrollLeft, top: scroller.scrollTop, of: scroller.getAttribute("data-of") } : null;
  app.replaceChildren(...(v().filter(Boolean) as Node[]), nav());
  window.scrollTo(0, keep);
  // Keep your place in the constellation when the same one is redrawn.
  if (scrolled) requestAnimationFrame(() => {
    const el = app.querySelector(".constellation");
    if (el && el.getAttribute("data-of") === scrolled.of) el.scrollTo(scrolled.left, scrolled.top);
  });
}

async function init(): Promise<void> {
  initSky();
  initSquish();
  await refreshLists();
  const lastId = localStorage.getItem(ACTIVE_PERSON_KEY);
  if (lastId && cachedPeople.some((p) => p.id === lastId)) {
    await openPerson(lastId);
  } else {
    render();
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && ui.view === "today" && ui.date !== M.dateStr() && ui.date === ui.lastToday) {
      ui.date = M.dateStr();
    }
    ui.lastToday = M.dateStr();
    render();
  });
  ui.lastToday = M.dateStr();

  // Only register the offline service worker in production builds (never interfere with Vite HMR in dev)
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
}

declare global {
  interface Window {
    SchoolAPI: {
      models: typeof M;
      personRegistry: typeof personRegistry;
      curriculumRegistry: typeof curriculumRegistry;
      recordRegistry: typeof recordRegistry;
      llm: typeof llm;
      providers: typeof providers;
      readonly activePerson: PersonRecord | null;
      readonly activeCurriculum: Curriculum | null;
      readonly activeRecord: AccomplishmentRecord | null;
      reload(): Promise<void>;
    };
  }
}

window.SchoolAPI = {
  models: M,
  personRegistry,
  curriculumRegistry,
  recordRegistry,
  llm,
  providers,
  get activePerson() { return activePerson; },
  get activeCurriculum() { return activeCurriculum; },
  get activeRecord() { return activeRecord; },
  async reload() { await refreshLists(); await refreshActiveRecord(); render(); },
};

if (import.meta.hot) {
  import.meta.hot.accept();
}

init();
