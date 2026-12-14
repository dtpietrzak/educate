// Add a storage plug-in by writing a Backend (see types.ts) and listing it here.
import { deviceBackend } from "./device.ts";
import { firebaseBackend } from "./firebase.ts";
import type { Backend, BackendContext } from "./types.ts";

export type { Account, Backend, Handoff, Member, Remote, RemoteDoc, Sharing } from "./types.ts";

const CHOICE = "educate:t1:backend";

export function createBackends(ctx: BackendContext) {
  const list: Backend[] = [deviceBackend(ctx), firebaseBackend(ctx)];
  return {
    list,
    /** The chosen plug-in; null until someone picks one. */
    active: () => list.find((b) => b.id === ctx.storage.getItem(CHOICE)) ?? null,
    choose(id: string | null): void {
      if (id) ctx.storage.setItem(CHOICE, id); else ctx.storage.removeItem(CHOICE);
    },
  };
}
