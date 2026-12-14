// Choosing where data lives, then signing in. Screens are built from what each plug-in declares.
import { h, type Child } from "../ui/dom.ts";
import type { Backend } from "./backends/index.ts";
import { agentPrompt } from "./agent-prompt.ts";
import { actions, backends, enter, fail, field, joinShared, leaveShared, modal, setUnlocked, state, store, syncNow, syncState, toast } from "./ui.ts";

const SWAP = "You can switch at any time in Settings. Your children and curriculums come with you.";

function welcome(sub: string): Child {
  return h("header", { class: "masthead" }, h("h1", { class: "wordmark" }, "Educate"), h("p", { class: "tagline" }, sub));
}

function choose(backend: Backend): void {
  backends.choose(backend.id);
  building = false;
  editingSetup = false;
  state.choosing = false;
  setUnlocked(false);
  state.render();
}

let building = false;
let wanted = "";

function buildView(): Child[] {
  const prompt = h("textarea", { class: "prompt", rows: 14, readonly: true, "aria-label": "Prompt for an AI agent", value: agentPrompt(wanted) });
  const what = h("input", { value: wanted, maxlength: 200, placeholder: "e.g. Supabase, PocketBase on my home server", oninput: () => { wanted = what.value; prompt.value = agentPrompt(wanted); } });
  return [
    welcome("🔌 Add your own storage"),
    h("section", { class: "card" }, h("div", { class: "stack" },
      h("p", null, "Educate can save to anything that can sign you in and keep a few documents. A storage plug-in is one small file that teaches it how."),
      h("p", { class: "muted" }, "You need a copy of the app's code and somewhere to host your version. A coding agent can do most of the work."),
      actions(h("a", { class: "btn ghost", href: "/docs/#08-storage-plugins.md", target: "_blank", rel: "noopener" }, "Read how it works ↗")),
    )),
    h("section", { class: "card" }, h("div", { class: "stack" },
      h("h2", null, "Have an AI agent set it up"),
      field("What do you want to use? (optional)", what),
      prompt,
      actions(h("button", { class: "btn", onclick: () => {
        const copied = navigator.clipboard?.writeText(prompt.value);
        const manual = () => { prompt.select(); toast("Select all and copy the text"); };
        if (copied) copied.then(() => toast("Copied. Paste it into your coding agent."), manual); else manual();
      } }, "Copy prompt")),
    )),
    actions(h("button", { class: "btn ghost sm", onclick: () => { building = false; state.render(); window.scrollTo(0, 0); } }, "← Back")),
  ];
}

/** Connection settings are public by design (no password), so they can travel in a link. */
function connectLink(backend: Backend, invite?: Record<string, string>): string {
  return `${location.origin}/#connect=${encodeURIComponent(JSON.stringify({ backend: backend.id, values: backend.setup!.values(), invite }))}`;
}

/** An invite opened on this device, waiting for the teacher to sign in. */
const INVITE = "educate:t1:invite";
function pendingInvite(backend: Backend): Record<string, string> | null {
  try {
    const saved = JSON.parse(localStorage.getItem(INVITE) ?? "null");
    return saved?.backend === backend.id && backend.sharing ? saved.invite : null;
  } catch { return null; }
}
const dropInvite = () => localStorage.removeItem(INVITE);

/** Sets this device up from a link made on another one. */
export function openConnectLink(): void {
  if (!location.hash.startsWith("#connect=")) return;
  const raw = location.hash.slice("#connect=".length);
  history.replaceState(null, "", location.pathname);
  // A child's locked screen never changes where data goes.
  if (store.kidMode()) return;
  try {
    const link = JSON.parse(decodeURIComponent(raw));
    const backend = backends.list.find((b) => b.id === link.backend);
    if (!backend?.setup) return toast("That link is for a kind of storage this app doesn't have");
    const values = Object.fromEntries(backend.setup.fields.map((f) => [f.key, String(link.values?.[f.key] ?? "")]));
    if (Object.values(values).some((v) => !v)) return toast("That link is incomplete");
    const names = backend.setup.fields.map((f) => `${f.label}: ${values[f.key]}`).join("\n");
    const invite = backend.sharing && link.invite
      ? { space: String(link.invite.space ?? ""), code: String(link.invite.code ?? "") } : null;
    const warning = invite
      ? "This is an invite to share another teacher's children and classrooms. Any children already on this device are added to theirs, so they can see and change them.\n\nOnly continue if you know who sent it."
      : "Only continue if someone in your family sent you this link.";
    if (!confirm(`Connect this device to ${backend.name}?\n\n${names}\n\n${warning}`)) return;
    if (backend.setup.fields.some((f) => backend.setup!.values()[f.key] !== values[f.key])) backend.forget?.();
    backend.setup.save(values);
    if (invite) localStorage.setItem(INVITE, JSON.stringify({ backend: backend.id, invite }));
    else dropInvite();
    // Someone invited usually has no account yet.
    wantsSignIn = !invite;
    choose(backend);
  } catch {
    toast("That link is damaged");
  }
}

function deviceCard(backend: Backend): Child {
  if (!backend.remote || !backend.setup) return null;
  const link = connectLink(backend);
  const box = h("input", { readonly: true, value: link, "aria-label": "Link for another device" });
  return h("section", { class: "card" }, h("div", { class: "stack" },
    h("h2", null, "Add another phone or computer"),
    h("p", null, "Send this link to your other device, open it there and sign in with the same email and password."),
    localWarning(),
    h("label", { class: "f" }, "Link", box),
    actions(h("button", { class: "btn", onclick: () => shareLink(box) }, "Share link")),
    h("p", { class: "muted" }, "The link holds no password. It is for your own devices."),
  ));
}

const localWarning = (): Child => ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
  ? h("div", { class: "banner warnbox" }, "This app is only running on this computer, so other devices can't open the link. Put the app online first.")
  : null;

function shareLink(box: HTMLInputElement): void {
  const manual = () => { box.select(); toast("Select all and copy the link"); };
  if (navigator.share) navigator.share({ title: "Educate", url: box.value }).catch(() => {});
  else if (navigator.clipboard) navigator.clipboard.writeText(box.value).then(() => toast("Link copied"), manual);
  else manual();
}

/** Invite other teachers, or stop sharing someone else's. */
function teachersCard(backend: Backend): Child {
  const sharing = backend.sharing;
  if (!sharing || !backend.setup) return null;
  const card = (...body: Child[]) => h("section", { class: "card" }, h("div", { class: "stack" }, h("h2", null, "Teachers"), body));

  if (sharing.joined()) {
    return card(
      h("p", null, "You are sharing another teacher's children, classrooms and curriculums."),
      actions(h("button", { class: "btn ghost", onclick: async () => {
        if (!confirm("Stop sharing? The shared children are removed from this device and stay with the other teacher. You go back to what was in your own account.")) return;
        try { await leaveShared(backend); } catch (e) { return fail(e); }
        state.render();
      } }, "Stop sharing")),
    );
  }

  const list = h("div", { class: "stack" });
  const load = async () => {
    try {
      const members = await sharing.members();
      list.replaceChildren(...members.map((m) => h("div", { class: "actions" },
        h("span", null, m.label),
        h("button", { class: "btn danger sm", onclick: async () => {
          if (!confirm(`Remove ${m.label}? They can't sync any more, but their devices keep what they already have.`)) return;
          try { await sharing.remove(m.id); } catch (e) { return fail(e); }
          void load();
        } }, "Remove"))));
    } catch (e) {
      list.replaceChildren(h("p", { class: "muted" }, e instanceof Error ? e.message : "Couldn't load the list of teachers."));
    }
  };
  void load();

  const box = h("input", { readonly: true, "aria-label": "Invite link" });
  const invited = h("div", { class: "stack" },
    localWarning(),
    h("label", { class: "f" }, "Invite link", box),
    actions(h("button", { class: "btn", onclick: () => shareLink(box) }, "Share invite")),
    h("p", { class: "muted" }, "It works once, for one person, for 7 days. Send it only to them."));
  const make = h("button", { class: "btn", onclick: async () => {
    make.disabled = true;
    try {
      box.value = connectLink(backend, await sharing.invite());
      make.after(invited);
    } catch (e) { fail(e); }
    make.disabled = false;
  } }, "Invite a teacher");

  return card(
    h("p", null, "A partner or co-teacher can use their own email and password, and see and change the same children, classrooms and curriculums."),
    list, actions(make),
  );
}

export function chooseView(): Child[] {
  if (building) return buildView();
  return [
    welcome("First, where should your family's learning be saved?"),
    h("section", { class: "card" },
      h("div", { class: "provider-grid" }, backends.list.map((b) => h("button", { class: "provider-opt" + (b === backends.active() ? " on" : ""), onclick: () => choose(b) },
        h("span", { class: "choice-icon" }, b.icon),
        h("b", null, b.name),
        h("span", { class: "muted" }, b.summary))),
        h("button", { class: "provider-opt build", onclick: () => { building = true; state.render(); window.scrollTo(0, 0); } },
          h("span", { class: "choice-icon" }, "🔌"),
          h("b", null, "Add your own storage"),
          h("span", { class: "muted" }, "Supabase, your own server or anything else. Comes with a prompt for an AI agent."))),
      h("p", { class: "muted" }, SWAP),
    ),
  ];
}

function setupForm(backend: Backend, done: () => void): HTMLElement {
  const setup = backend.setup!;
  const values = setup.values();
  const inputs = setup.fields.map((f) => [f.key, h("input", { value: values[f.key] ?? "", placeholder: f.placeholder ?? "", autocapitalize: "off", spellcheck: "false" })] as const);
  const paste = setup.parse && h("textarea", { rows: 3, placeholder: "Paste the config from your project here to fill these in", oninput: () => {
    const found = setup.parse!(paste!.value);
    for (const [key, input] of inputs) if (found[key]) input.value = found[key];
  } });
  return h("form", { class: "stack", onsubmit: (e: Event) => {
    e.preventDefault();
    if (inputs.some(([, i]) => !i.value.trim())) return toast("Fill in every field");
    setup.save(Object.fromEntries(inputs.map(([k, i]) => [k, i.value])));
    done();
  } },
    h("h2", null, `Connect ${backend.name}`),
    backend.remote ? h("p", { class: "muted" }, "Already using it on another device? Skip all this: there, open Settings → Add another phone or computer, and send yourself the link.") : null,
    h("details", { open: !setup.isDone() }, h("summary", null, "How to set it up (once)"),
      h("ol", null, setup.steps.map((s) => h("li", null, s))),
      setup.snippet ? h("div", null,
        h("pre", { class: "snippet" }, setup.snippet.code),
        h("button", { class: "btn ghost sm", type: "button", onclick: () => {
          const copied = navigator.clipboard?.writeText(setup.snippet!.code);
          if (copied) copied.then(() => toast("Copied"), () => toast("Select and copy the text above"));
          else toast("Select and copy the text above");
        } }, "Copy " + setup.snippet.title.toLowerCase())) : null),
    paste ? h("label", { class: "f" }, "Project config", paste) : null,
    setup.fields.map((f, i) => field(f.label, inputs[i][1])),
    h("button", { class: "btn", type: "submit" }, "Save and continue"),
  );
}

let editingSetup = false;
let wantsSignIn = false;

export function authView(backend: Backend): Child[] {
  const header = welcome(`${backend.icon} ${backend.name}`);
  const change = h("button", { class: "btn ghost sm", type: "button", onclick: () => { editingSetup = false; building = false; state.choosing = true; state.render(); } }, "Choose a different place to save");

  if (backend.setup && (editingSetup || !backend.setup.isDone())) {
    return [header, h("section", { class: "card" }, setupForm(backend, () => { editingSetup = false; state.render(); })), actions(change)];
  }

  const account = backend.account();
  // Unlock: the device already knows who you are.
  const unlocking = !!account;
  const creating = !unlocking && !(wantsSignIn && backend.signIn);
  const who = h("input", { type: backend.identity.type, name: "username", autocomplete: "username", maxlength: 120 });
  const pw = h("input", { type: "password", name: "password", autocomplete: creating ? "new-password" : "current-password" });
  // Unlocking: the account is already known, but password managers still look for the
  // username next to the password, so it travels along out of sight (not display:none).
  const savedUser = h("input", {
    type: backend.identity.type === "email" ? "email" : "text", name: "username", autocomplete: "username",
    value: account?.label ?? "", readonly: true, tabindex: "-1", "aria-hidden": "true", class: "autofill-user",
  });
  const pw2 = h("input", { type: "password", autocomplete: "new-password" });
  const go = h("button", { class: "btn", type: "submit" }, unlocking ? "Sign in" : creating ? "Create account" : "Sign in");

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!unlocking && !who.value.trim()) return toast(`Enter ${backend.identity.label.toLowerCase()}`);
    if (creating && pw.value.length < 6) return toast("Use at least 6 characters");
    if (creating && pw.value !== pw2.value) return toast("The passwords don't match");
    go.disabled = true;
    try {
      let code: string | undefined;
      if (unlocking) {
        if (!(await backend.verify(pw.value))) { go.disabled = false; return toast("That's not the password"); }
      } else if (creating) code = (await backend.register(who.value.trim(), pw.value)).recoveryCode;
      else await backend.signIn!(who.value.trim(), pw.value);
      state.view = "kids";
      if (await enter(backend)) {
        const invite = pendingInvite(backend);
        if (invite) {
          // A used or expired invite still leaves them signed in to their own account.
          try {
            await joinShared(backend, invite);
            toast("You're now sharing");
          } catch (err) { fail(err); }
          dropInvite();
        }
        state.render();
        if (code) showCode(code);
      } else backend.forget?.();
    } catch (err) { fail(err); }
    go.disabled = false;
  };

  return [
    header,
    h("section", { class: "card" }, h("form", { class: "stack", onsubmit: submit },
      h("h2", null, unlocking ? `Welcome back` : creating ? "Create your teacher account" : "Sign in"),
      pendingInvite(backend) ? h("div", { class: "banner" },
        h("p", null, unlocking ? "Sign in to accept the invite." : "You've been invited to teach together. Use your own email and a password of your own."),
        h("button", { class: "btn ghost sm", type: "button", onclick: () => { dropInvite(); state.render(); } }, "Ignore the invite")) : null,
      unlocking ? [savedUser, h("p", { class: "muted" }, account.label)] : field(backend.identity.label, who),
      field("Password", pw),
      creating ? field("Password again", pw2) : null,
      go,
      !unlocking && backend.signIn ? h("button", { class: "btn ghost sm", type: "button", onclick: () => { wantsSignIn = creating; state.render(); } },
        creating ? "I already have an account" : "Create a new account") : null,
      !creating ? h("button", { class: "btn ghost sm", type: "button", onclick: () => recoverModal(backend) }, "I forgot my password") : null,
      unlocking && backend.forget ? h("button", { class: "btn ghost sm", type: "button", onclick: () => { backend.forget!(); wantsSignIn = true; state.render(); } }, "Use a different account") : null,
    )),
    actions(change, backend.setup ? h("button", { class: "btn ghost sm", onclick: () => { editingSetup = true; state.render(); } }, "Connection settings") : null),
  ];
}

function showCode(code: string): void {
  modal("Write this down", (body, close) => {
    body.append(
      h("p", null, "If you forget your password, this recovery code resets it. It is shown only once."),
      h("p", { class: "code" }, code),
      actions(h("button", { class: "btn", onclick: close }, "I've written it down")),
    );
  });
}

export function recoverModal(backend: Backend): void {
  const recover = backend.recover;
  modal("Reset password", (body, close) => {
    if (recover.kind === "email") {
      const email = h("input", { type: "email", value: backend.account()?.label ?? "" });
      body.append(field("Email", email), actions(
        h("button", { class: "btn", onclick: async () => {
          try { await recover.send(email.value.trim()); } catch (e) { return fail(e); }
          close();
          toast("Check your email for a reset link");
        } }, "Email me a link"),
        h("button", { class: "btn ghost", onclick: close }, "Cancel")));
      return;
    }
    const code = h("input", { placeholder: "xxxx-xxxx-xxxx", autocapitalize: "off" });
    const pw = h("input", { type: "password", autocomplete: "new-password" });
    body.append(field("Recovery code", code), field("New password", pw), actions(
      h("button", { class: "btn", onclick: async () => {
        if (pw.value.length < 6) return toast("Use at least 6 characters");
        try {
          if (!(await recover.reset(code.value, pw.value))) return toast("That code doesn't match");
        } catch (e) { return fail(e); }
        close();
        toast("Password changed. Use it to sign in.");
      } }, "Reset"),
      h("button", { class: "btn ghost", onclick: close }, "Cancel")));
  });
}

export function syncBadge(): HTMLElement | null {
  if (!backends.active()?.remote) return null;
  const s = syncState.status;
  return h("button", { class: "btn ghost sm sync", title: syncState.error || "Sync now", onclick: () => {
    if (syncState.error) toast(syncState.error);
    void syncNow();
  } }, s === "busy" ? "↻ Syncing" : s === "error" ? "⚠ Not synced" : "✓ Synced");
}

export function accountCards(backend: Backend): Child[] {
  const oldPw = h("input", { type: "password", autocomplete: "current-password" });
  const newPw = h("input", { type: "password", autocomplete: "new-password" });
  return [
    h("section", { class: "card" }, h("div", { class: "stack" },
      h("h2", null, "Where your data is saved"),
      h("p", { class: "muted" }, `${backend.icon} ${backend.name} · ${backend.account()?.label ?? ""}`),
      syncState.error ? h("div", { class: "banner warnbox" }, syncState.error) : null,
      actions(h("button", { class: "btn ghost", onclick: () => { state.choosing = true; state.render(); } }, "Switch storage")),
    )),
    teachersCard(backend),
    deviceCard(backend),
    h("section", { class: "card" }, h("div", { class: "stack" },
      h("h2", null, "Password"),
      field("Current password", oldPw), field("New password", newPw),
      actions(h("button", { class: "btn", onclick: async () => {
        if (newPw.value.length < 6) return toast("Use at least 6 characters");
        try {
          await backend.changePassword(oldPw.value, newPw.value);
          oldPw.value = newPw.value = "";
          toast("Password changed");
        } catch (e) { fail(e); }
      } }, "Change password")),
    )),
  ];
}
