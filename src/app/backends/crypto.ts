const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

const toB64Url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64Url = (text: string): Uint8Array<ArrayBuffer> => {
  const pad = text.length % 4 === 0 ? "" : "=".repeat(4 - (text.length % 4));
  const raw = atob(text.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

export const randomHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));

export async function derive(secret: string, salt: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("Passwords need https or localhost. Open the app that way.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100_000 }, key, 256));
}

/** Encrypts a UTF-8 string with a fresh random AES-256-GCM key. */
export async function encrypt(plaintext: string): Promise<{ key: string; iv: string; cipher: string }> {
  if (!globalThis.crypto?.subtle) throw new Error("Login links need https or localhost. Open the app that way.");
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
  const buf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, new TextEncoder().encode(plaintext));
  return { key: toB64Url(rawKey), iv: toB64Url(iv), cipher: toB64Url(new Uint8Array(buf)) };
}

/** Decrypts an AES-256-GCM payload produced by encrypt(). */
export async function decrypt(cipher: string, iv: string, key: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("Login links need https or localhost. Open the app that way.");
  const aesKey = await crypto.subtle.importKey("raw", fromB64Url(key), "AES-GCM", false, ["decrypt"]);
  const buf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64Url(iv) }, aesKey, fromB64Url(cipher));
  return new TextDecoder().decode(buf);
}
