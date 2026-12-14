const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export const randomHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));

export async function derive(secret: string, salt: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("Passwords need https or localhost. Open the app that way.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100_000 }, key, 256));
}
