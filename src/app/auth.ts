// Choosing where data lives, then signing in. Screens are built from what each plug-in declares.
import { h, type Child } from "../ui/dom.ts";
import { qrCanvas } from "../ui/qr.ts";
import type { Backend } from "./backends/index.ts";
import { agentPrompt } from "./agent-prompt.ts";
import { makeConnectLink, parseConnectInput, type ConnectPayload } from "./connect.ts";
import { actions, backends, enter, fail, field, joinShared, leaveShared, modal, passwordField, setUnlocked, state, store, syncNow, syncState, toast } from "./ui.ts";
import { isTeacherRoute, navigate } from "./router.ts";

const SWAP = "You can switch at any time in Settings. Your children and curriculums come with you.";

function welcome(sub: string): Child {
  return h("header", { class: "masthead" }, h("h1", { class: "wordmark" }, "Educate"), h("p", { class: "tagline" }, sub));
}

function choose(backend: Backend): void {
  backends.choose(backend.id);
  setUnlocked(false);
  if (state.route.screen === "storage") navigate({ screen: "kids" }, { replace: true });
  else state.render();
}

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
    actions(h("button", { class: "btn ghost sm", onclick: () => navigate({ screen: "storage", mode: "choose" }) }, "← Back")),
  ];
}

/** Connection settings are public by design (no password), so they can travel in a link. */
function connectLink(backend: Backend, extra: { invite?: Record<string, string>; login?: Record<string, string> } = {}): string {
  return makeConnectLink(location.origin, {
    backend: backend.id,
    values: backend.setup!.values(),
    email: extra.invite || extra.login ? undefined : backend.account()?.label,
    ...extra,
  });
}

function qrBlock(link: string, label: string): Child {
  try {
    return h("div", { class: "qr-wrap" }, qrCanvas(link, label));
  } catch {
    return null;
  }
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

let prefillIdentity = "";

interface PendingConnect {
  backend: Backend;
  values: Record<string, string>;
  link: ConnectPayload;
  fromHash: boolean;
  error?: string;
}

let pendingConnect: PendingConnect | null = null;

export const hasPendingConnect = (): boolean => !!pendingConnect;

function clearConnectHash(): void {
  if (location.hash.startsWith("#connect=")) {
    history.replaceState(null, "", location.pathname + location.search);
  }
}

/** Validates a connect link and stages it for in-app confirmation (never native confirm() on load). */
function stageConnectLink(raw: string, fromHash: boolean): boolean {
  const link = parseConnectInput(raw);
  if (!link) {
    if (fromHash) clearConnectHash();
    toast("That doesn't look like a connection link");
    return false;
  }
  const backend = backends.list.find((b) => b.id === link.backend);
  if (!backend?.setup) {
    if (fromHash) clearConnectHash();
    toast("That link is for a kind of storage this app doesn't have");
    return false;
  }
  const values = Object.fromEntries(backend.setup.fields.map((f) => [f.key, String(link.values[f.key] ?? "")]));
  if (Object.values(values).some((v) => !v)) {
    if (fromHash) clearConnectHash();
    toast("That link is incomplete");
    return false;
  }
  if (link.login && !backend.handoff) {
    if (fromHash) clearConnectHash();
    toast("That storage doesn't support one-time login links");
    return false;
  }
  pendingConnect = { backend, values, link, fromHash };
  return true;
}

function finishSetupConnect(pc: PendingConnect, asInvite: boolean): void {
  const { backend, values, link, fromHash } = pc;
  const invite = asInvite && backend.sharing && link.invite
    ? { space: String(link.invite.space ?? ""), code: String(link.invite.code ?? "") }
    : null;
  if (backend.setup!.fields.some((f) => backend.setup!.values()[f.key] !== values[f.key])) backend.forget?.();
  backend.setup!.save(values);
  if (invite) localStorage.setItem(INVITE, JSON.stringify({ backend: backend.id, invite }));
  else dropInvite();
  prefillIdentity = invite ? "" : (link.email ?? "");
  // Someone invited usually has no account yet.
  wantsSignIn = !invite;
  pendingConnect = null;
  if (fromHash) clearConnectHash();
  choose(backend);
}

/** In-app confirmation screen for QR codes and pasted connect links. */
export function pendingConnectView(): Child[] {
  const pc = pendingConnect!;
  const { backend, values, link, fromHash, error } = pc;
  const isLogin = !!link.login;
  const isInvite = !isLogin && !!(backend.sharing && link.invite);

  const title = isLogin ? "Sign in on this device" : isInvite ? "Join another teacher" : "Connect this device";
  const summary = isLogin
    ? `This one-time login link connects this device to ${backend.name} and signs you in without typing your password.`
    : isInvite
      ? `You've been invited to share another teacher's children, classrooms, and curriculums on ${backend.name}.`
      : `This link connects this device to ${backend.name} so you can sign in with your password.`;
  const warning = isLogin
    ? "Only continue if you made this link on another of your own devices."
    : isInvite
      ? "Any children already on this device will be added to theirs, so they can see and change them. Only continue if you know who sent it."
      : "Only continue if someone in your family sent you this link.";

  const confirmBtn = h("button", { class: "btn", onclick: async () => {
    if (!isLogin) {
      finishSetupConnect(pc, isInvite);
      return;
    }
    confirmBtn.disabled = true;
    const prevValues = backend.setup!.values();
    backend.setup!.save(values);
    try {
      await backend.handoff!.redeem(link.login!);
    } catch (err) {
      if (Object.values(prevValues).some(Boolean)) backend.setup!.save(prevValues);
      pc.error = err instanceof Error ? err.message : "Something went wrong";
      confirmBtn.disabled = false;
      state.render();
      return;
    }
    dropInvite();
    prefillIdentity = "";
    backends.choose(backend.id);
    if (await enter(backend)) {
      pendingConnect = null;
      if (fromHash) clearConnectHash();
      toast("Signed in");
      if (isTeacherRoute(state.route)) state.render();
      else navigate({ screen: "kids" }, { replace: true });
      return;
    }
    backend.forget?.();
    confirmBtn.disabled = false;
  } }, isLogin ? "Sign in on this device" : isInvite ? "Accept invite" : "Connect this device");

  const cancelBtn = h("button", { class: "btn ghost", onclick: () => {
    pendingConnect = null;
    if (fromHash) clearConnectHash();
    state.render();
  } }, "Cancel");

  const fallbackBtn = isLogin && error
    ? h("button", { class: "btn ghost", onclick: () => finishSetupConnect(pc, false) }, "Sign in with password instead")
    : null;

  const details = h("details", null,
    h("summary", null, "Connection details"),
    h("div", { class: "stack" }, backend.setup!.fields.map((f) =>
      h("div", { class: "muted" }, h("b", null, `${f.label}: `), values[f.key]),
    )),
  );

  return [
    welcome(`${backend.icon} ${title}`),
    h("section", { class: "card" }, h("div", { class: "stack" },
      h("p", null, summary),
      h("p", { class: "muted" }, warning),
      error ? h("div", { class: "banner warnbox" }, error) : null,
      details,
      actions(confirmBtn, fallbackBtn, cancelBtn),
    )),
  ];
}

/** Sets this device up from a link made on another one. */
export function openConnectLink(renderNow = true): void {
  if (!location.hash.startsWith("#connect=")) return;
  // A child's locked screen never changes where data goes.
  if (store.kidMode()) {
    clearConnectHash();
    return;
  }
  if (stageConnectLink(location.hash, true) && renderNow) state.render();
}

function copyLink(box: HTMLInputElement): void {
  const manual = () => { box.select(); toast("Select all and copy the link"); };
  if (navigator.clipboard) navigator.clipboard.writeText(box.value).then(() => toast("Link copied"), manual);
  else manual();
}

function deviceCard(backend: Backend): Child {
  if (!backend.remote || !backend.setup) return null;
  const link = connectLink(backend);
  const box = h("input", { readonly: true, value: link, "aria-label": "Link for another device" });
  const canShare = typeof navigator.share === "function";

  const setupSection = h("div", { class: "stack" },
    qrBlock(link, "QR code to connect another device"),
    h("label", { class: "f" }, "Setup link", box),
    actions(
      canShare ? h("button", { class: "btn", onclick: () => shareLink(box) }, "Share link") : null,
      h("button", { class: canShare ? "btn ghost" : "btn", onclick: () => copyLink(box) }, "Copy link"),
    ),
    h("p", { class: "muted" }, "This link holds no password. Open or paste it on your other device, then sign in with your password."),
  );

  if (!backend.handoff) {
    return h("section", { class: "card" }, h("div", { class: "stack" },
      h("h2", null, "Add another phone or computer"),
      h("p", null, "Scan this code with your other device's camera, or send the link and open or paste it there. Then sign in with your password."),
      localWarning(),
      setupSection,
    ));
  }

  const loginBox = h("input", { readonly: true, "aria-label": "One-time login link" });
  const loginQr = h("div", { class: "qr-slot" });
  const loginReady = h("div", { class: "stack" },
    loginQr,
    h("label", { class: "f" }, "One-time login link", loginBox),
    actions(
      canShare ? h("button", { class: "btn", onclick: () => shareLink(loginBox) }, "Share login link") : null,
      h("button", { class: canShare ? "btn ghost" : "btn", onclick: () => copyLink(loginBox) }, "Copy login link"),
    ),
    h("p", { class: "muted" }, "Works once, for 10 minutes — signs your other device straight in without typing your password. Send it only to yourself."),
  );
  const makeLogin = h("button", { class: "btn", onclick: async () => {
    makeLogin.disabled = true;
    try {
      const loginLink = connectLink(backend, { login: await backend.handoff!.create() });
      loginBox.value = loginLink;
      const qr = qrBlock(loginLink, "QR code to sign in on another device");
      loginQr.replaceChildren(...(qr ? [qr as Node] : []));
      if (!loginReady.isConnected) makeLogin.parentElement!.after(loginReady);
    } catch (e) { fail(e); }
    makeLogin.disabled = false;
  } }, "Create a login link");

  return h("section", { class: "card" }, h("div", { class: "stack" },
    h("h2", null, "Add another phone or computer"),
    h("p", null, "Send a one-time login link or QR code to sign in on another device without typing your password."),
    localWarning(),
    actions(makeLogin),
    h("details", null, h("summary", null, "Or connect with your password instead"), setupSection),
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
  const qrSlot = h("div", { class: "qr-slot" });
  const canShare = typeof navigator.share === "function";
  const invited = h("div", { class: "stack" },
    localWarning(),
    qrSlot,
    h("label", { class: "f" }, "Invite link", box),
    actions(
      canShare ? h("button", { class: "btn", onclick: () => shareLink(box) }, "Share invite") : null,
      h("button", { class: canShare ? "btn ghost" : "btn", onclick: () => copyLink(box) }, "Copy invite"),
    ),
    h("p", { class: "muted" }, "It works once, for one person, for 7 days. Send it only to them."));
  const make = h("button", { class: "btn", onclick: async () => {
    make.disabled = true;
    try {
      const link = connectLink(backend, { invite: await sharing.invite() });
      box.value = link;
      const qr = qrBlock(link, "QR code for teacher invite");
      qrSlot.replaceChildren(...(qr ? [qr as Node] : []));
      make.after(invited);
    } catch (e) { fail(e); }
    make.disabled = false;
  } }, "Invite a teacher");

  return card(
    h("p", null, "A partner or co-teacher can use their own email and password, and see and change the same children, classrooms and curriculums."),
    list, actions(make),
  );
}

function connectView(): Child[] {
  const input = h("textarea", {
    rows: 3,
    placeholder: "Paste the login or setup link from your other device",
    autocapitalize: "off",
    spellcheck: "false",
  });
  const go = h("button", { class: "btn", type: "submit" }, "Continue");
  return [
    welcome("🔗 Sign in on this device"),
    h("section", { class: "card" }, h("form", { class: "stack", onsubmit: (e: Event) => {
      e.preventDefault();
      if (!input.value.trim()) return toast("Paste the link from your other device");
      if (stageConnectLink(input.value, false)) state.render();
    } },
      h("h2", null, "Connect from another device"),
      h("ol", null,
        h("li", null, "On your other device, open ", h("b", null, "Settings → Add another phone or computer"), " and press ", h("b", null, "Create a login link"), "."),
        h("li", null, "Scan the QR code with this device's camera — or copy the link there and paste it below."),
      ),
      field("Login or setup link", input),
      actions(go),
      h("p", { class: "muted" }, "Using Educate installed on your home screen? Copy the link on your other device and paste it here so it stays inside the app."),
    )),
    actions(h("button", { class: "btn ghost sm", onclick: () => navigate({ screen: "storage", mode: "choose" }) }, "← Back")),
  ];
}

export function chooseView(): Child[] {
  if (state.storageMode === "custom") return buildView();
  if (state.storageMode === "connect") return connectView();
  const hasRemote = backends.list.some((b) => b.remote && b.setup);
  return [
    welcome("First, where should your family's learning be saved?"),
    h("section", { class: "card" },
      h("div", { class: "provider-grid" }, backends.list.map((b) => h("button", { class: "provider-opt" + (b === backends.active() ? " on" : ""), onclick: () => choose(b) },
        h("span", { class: "choice-icon" }, b.icon),
        h("b", null, b.name),
        h("span", { class: "muted" }, b.summary))),
        h("button", { class: "provider-opt build", onclick: () => navigate({ screen: "storage", mode: "custom" }) },
          h("span", { class: "choice-icon" }, "🔌"),
          h("b", null, "Add your own storage"),
          h("span", { class: "muted" }, "Supabase, your own server or anything else. Comes with a prompt for an AI agent."))),
      h("p", { class: "muted" }, SWAP),
    ),
    hasRemote ? h("section", { class: "card" }, h("div", { class: "stack" },
      h("h2", null, "Already using Educate on another device?"),
      h("p", { class: "muted" }, "Connect this device using a QR code or link from your other device — no setup keys to copy."),
      actions(h("button", { class: "btn", onclick: () => navigate({ screen: "storage", mode: "connect" }) }, "Sign in from another device")),
    )) : null,
  ];
}

function setupForm(backend: Backend, done: () => void): HTMLElement {
  const setup = backend.setup!;
  const values = setup.values();
  const inputs = setup.fields.map((f) => [f.key, h("input", { value: values[f.key] ?? "", placeholder: f.placeholder ?? "", autocapitalize: "off", spellcheck: "false" })] as const);
  const paste = setup.parse && h("textarea", { rows: 3, placeholder: "Paste the config from your project (or a link from another device) here", oninput: () => {
    const link = parseConnectInput(paste!.value);
    const found = link && link.backend === backend.id ? link.values : setup.parse!(paste!.value);
    for (const [key, input] of inputs) if (found[key]) input.value = found[key];
    if (link && link.backend === backend.id) {
      wantsSignIn = !link.invite;
      if (!link.invite && link.email) prefillIdentity = link.email;
    }
  } });
  return h("form", { class: "stack", onsubmit: (e: Event) => {
    e.preventDefault();
    if (inputs.some(([, i]) => !i.value.trim())) return toast("Fill in every field");
    setup.save(Object.fromEntries(inputs.map(([k, i]) => [k, i.value])));
    done();
  } },
    h("h2", null, `Connect ${backend.name}`),
    backend.remote ? h("div", { class: "banner" },
      h("p", null, "Already using this on another device? Skip setup with a QR code or link from Settings → Add another phone or computer."),
      h("button", { class: "btn ghost sm", type: "button", onclick: () => navigate({ screen: "storage", mode: "connect" }) }, "Sign in from another device"),
    ) : null,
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

let wantsSignIn = false;

export function authView(backend: Backend): Child[] {
  const header = welcome(`${backend.icon} ${backend.name}`);
  const change = h("button", { class: "btn ghost sm", type: "button", onclick: () => navigate({ screen: "storage", mode: "choose" }) }, "Choose a different place to save");

  if (backend.setup && (state.storageMode === "setup" || !backend.setup.isDone())) {
    return [header, h("section", { class: "card" }, setupForm(backend, () => {
      if (state.storageMode === "setup") navigate({ screen: "kids" }, { replace: true });
      else state.render();
    })), actions(change)];
  }

  const account = backend.account();
  // Unlock: the device already knows who you are.
  const unlocking = !!account;
  const creating = !unlocking && !(wantsSignIn && backend.signIn);
  const who = h("input", {
    type: backend.identity.type, name: "username", autocomplete: "username", maxlength: 120,
    value: !unlocking && !creating ? prefillIdentity : "",
  });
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
        prefillIdentity = "";
        if (isTeacherRoute(state.route)) state.render();
        else navigate({ screen: "kids" }, { replace: true });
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
      field("Password", passwordField(pw)),
      creating ? field("Password again", passwordField(pw2)) : null,
      go,
      !unlocking && backend.signIn ? h("button", { class: "btn ghost sm", type: "button", onclick: () => { wantsSignIn = creating; state.render(); } },
        creating ? "I already have an account" : "Create a new account") : null,
      !creating ? h("button", { class: "btn ghost sm", type: "button", onclick: () => recoverModal(backend) }, "I forgot my password") : null,
      unlocking && backend.forget ? h("button", { class: "btn ghost sm", type: "button", onclick: () => { backend.forget!(); wantsSignIn = true; state.render(); } }, "Use a different account") : null,
    )),
    actions(change, backend.setup ? h("button", { class: "btn ghost sm", onclick: () => navigate({ screen: "storage", mode: "setup" }) }, "Connection settings") : null),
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
    body.append(field("Recovery code", code), field("New password", passwordField(pw)), actions(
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
      actions(h("button", { class: "btn ghost", onclick: () => navigate({ screen: "storage", mode: "choose" }) }, "Switch storage")),
    )),
    teachersCard(backend),
    deviceCard(backend),
    h("section", { class: "card" }, h("div", { class: "stack" },
      h("h2", null, "Password"),
      field("Current password", passwordField(oldPw)), field("New password", passwordField(newPw)),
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
