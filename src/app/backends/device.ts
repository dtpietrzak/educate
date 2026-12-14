// Everything stays in this browser. The password keeps small hands out; it encrypts nothing.
import { derive, randomHex } from "./crypto.ts";
import type { Backend, BackendContext } from "./types.ts";

const KEY = "educate:t1:account";
interface Stored { name: string; salt: string; hash: string; recovery: string; createdAt: string }

const cleanCode = (c: string) => c.toLowerCase().replace(/[^0-9a-f]/g, "");

export function deviceBackend({ storage }: BackendContext): Backend {
  const read = (): Stored | null => {
    const raw = storage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  };
  const write = (a: Stored) => storage.setItem(KEY, JSON.stringify(a));
  const check = async (password: string) => {
    const a = read();
    return !!a && (await derive(password, a.salt)) === a.hash;
  };
  const setPassword = async (password: string) => {
    const a = read()!;
    write({ ...a, hash: await derive(password, a.salt) });
  };

  return {
    id: "device",
    name: "This device only",
    icon: "📱",
    summary: "No sign-up and no internet needed. Data lives in this browser; save backup files to keep it safe.",
    identity: { label: "Your name", type: "text" },
    account: () => {
      const a = read();
      return a ? { id: "device", label: a.name } : null;
    },
    async register(name, password) {
      const salt = randomHex(16);
      const code = randomHex(6);
      write({ name, salt, hash: await derive(password, salt), recovery: await derive(code, salt), createdAt: new Date().toISOString() });
      return { recoveryCode: code.replace(/(.{4})(?=.)/g, "$1-") };
    },
    verify: check,
    async changePassword(current, next) {
      if (!(await check(current))) throw new Error("Current password is wrong");
      await setPassword(next);
    },
    recover: {
      kind: "code",
      async reset(code, password) {
        const a = read();
        if (!a || (await derive(cleanCode(code), a.salt)) !== a.recovery) return false;
        await setPassword(password);
        return true;
      },
    },
  };
}
