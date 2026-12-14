// Extensible Provider Registries & Base Contracts for the separated APIs:
//   1. PersonStorageProvider (per-person mutable working state)
//   2. CurriculumProvider    (shared lifelong branching subject skill trees)
//   3. RecordProvider        (per-person immutable, SHA-256 hash-chained Accomplishment Records)
//   4. LlmProvider           (pluggable LLM/Agent lesson personalization)

import type {
  CurriculumProvider,
  PersonStorageProvider,
  RecordProvider,
  StorageLike,
} from "../types.ts";

export interface RegistryEvent<T extends { id: string }> {
  event: "register" | "unregister" | "active";
  id: string;
  registry: ProviderRegistry<T>;
}

export class ProviderRegistry<T extends { id: string }> {
  readonly kind: string;
  readonly requiredMethods: string[];
  private _providers = new Map<string, T>();
  private _activeId: string | null = null;
  private _listeners = new Set<(ev: RegistryEvent<T>) => void>();

  constructor(kind: string, requiredMethods: string[] = []) {
    this.kind = kind;
    this.requiredMethods = requiredMethods;
  }

  register(provider: T): T {
    if (!provider || typeof provider.id !== "string" || !provider.id.trim()) {
      throw new Error(`Cannot register ${this.kind} provider without a string id.`);
    }
    const rec = provider as unknown as Record<string, unknown>;
    for (const m of this.requiredMethods) {
      if (typeof rec[m] !== "function") {
        throw new Error(`${this.kind} provider "${provider.id}" is missing required method "${m}()".`);
      }
    }
    this._providers.set(provider.id, provider);
    if (!this._activeId) this._activeId = provider.id;
    this._emit("register", provider.id);
    return provider;
  }

  unregister(id: string): boolean {
    const removed = this._providers.delete(id);
    if (removed && this._activeId === id) {
      this._activeId = this._providers.keys().next().value || null;
    }
    if (removed) this._emit("unregister", id);
    return removed;
  }

  get(id: string): T | null {
    return this._providers.get(id) || null;
  }

  list(): T[] {
    return [...this._providers.values()];
  }

  getActiveId(): string | null {
    return this._activeId;
  }

  getActive(): T | null {
    return this._activeId ? this._providers.get(this._activeId) || null : null;
  }

  setActive(id: string): T {
    const hit = this._providers.get(id);
    if (!hit) {
      throw new Error(`Unknown ${this.kind} provider: "${id}".`);
    }
    this._activeId = id;
    this._emit("active", id);
    return hit;
  }

  subscribe(fn: (ev: RegistryEvent<T>) => void): () => void {
    this._listeners.add(fn);
    return () => { this._listeners.delete(fn); };
  }

  private _emit(event: "register" | "unregister" | "active", id: string): void {
    for (const fn of this._listeners) {
      try { fn({ event, id, registry: this }); } catch (_) { /* ignore listener errors */ }
    }
  }
}

export function createPersonStorageRegistry(): ProviderRegistry<PersonStorageProvider> {
  return new ProviderRegistry<PersonStorageProvider>("person-storage", [
    "listPeople",
    "loadPerson",
    "savePerson",
    "deletePerson",
    "exportPerson",
    "importPerson",
  ]);
}

export function createCurriculumRegistry(): ProviderRegistry<CurriculumProvider> {
  return new ProviderRegistry<CurriculumProvider>("curriculum", [
    "listCurriculums",
    "loadCurriculum",
    "saveCurriculum",
    "deleteCurriculum",
    "importCurriculum",
    "exportCurriculum",
  ]);
}

export function createRecordRegistry(): ProviderRegistry<RecordProvider> {
  return new ProviderRegistry<RecordProvider>("record", [
    "loadRecord",
    "appendEntry",
    "importRecord",
    "exportRecord",
    "deleteRecord",
  ]);
}

export function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    key(i: number) { return [...map.keys()][i] ?? null; },
    getItem(k: string) { return map.has(k) ? map.get(k)! : null; },
    setItem(k: string, v: string) { map.set(k, String(v)); },
    removeItem(k: string) { map.delete(k); },
    clear() { map.clear(); },
  };
}

export function defaultStorage(): StorageLike {
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch (_) { /* restricted environment */ }
  return createMemoryStorage();
}
