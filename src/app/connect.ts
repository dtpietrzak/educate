// Encode and decode "#connect=" links for setting up another device or accepting a teacher invite.

export interface ConnectPayload {
  backend: string;
  values: Record<string, string>;
  email?: string;
  invite?: Record<string, string>;
  login?: Record<string, string>;
}

const PREFIX = "#connect=";

/** Builds a shareable link carrying public connection settings (never a password). */
export function makeConnectLink(origin: string, payload: ConnectPayload): string {
  const clean: ConnectPayload = {
    backend: payload.backend,
    values: payload.values,
    ...(payload.email ? { email: payload.email } : {}),
    ...(payload.invite ? { invite: payload.invite } : {}),
    ...(payload.login ? { login: payload.login } : {}),
  };
  return `${origin.replace(/\/+$/, "")}/${PREFIX}${encodeURIComponent(JSON.stringify(clean))}`;
}

function stringRecord(v: unknown): Record<string, string> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (typeof val === "string") out[k] = val;
    else if (val != null) out[k] = String(val);
  }
  return out;
}

/**
 * Parses a connect link from a full URL, a "#connect=..." hash, or raw JSON.
 * Returns null if the input is not a valid connect payload.
 */
export function parseConnectInput(input: string): ConnectPayload | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let jsonText: string | null = null;
  const idx = trimmed.indexOf(PREFIX);
  if (idx >= 0) {
    // Stop at whitespace in case the link was pasted alongside surrounding message text.
    const encoded = trimmed.slice(idx + PREFIX.length).split(/\s/)[0];
    try { jsonText = decodeURIComponent(encoded); } catch { return null; }
  } else if (trimmed.startsWith("connect=")) {
    const encoded = trimmed.slice("connect=".length).split(/\s/)[0];
    try { jsonText = decodeURIComponent(encoded); } catch { return null; }
  } else if (trimmed.startsWith("{")) {
    jsonText = trimmed;
  } else {
    return null;
  }

  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== "object" || typeof parsed.backend !== "string" || !parsed.backend) return null;
    const values = stringRecord(parsed.values);
    if (!values) return null;
    const email = typeof parsed.email === "string" && parsed.email.trim() ? parsed.email.trim() : undefined;
    const invite = parsed.invite ? stringRecord(parsed.invite) ?? undefined : undefined;
    const login = parsed.login ? stringRecord(parsed.login) ?? undefined : undefined;
    return {
      backend: parsed.backend,
      values,
      ...(email ? { email } : {}),
      ...(invite ? { invite } : {}),
      ...(login ? { login } : {}),
    };
  } catch {
    return null;
  }
}
