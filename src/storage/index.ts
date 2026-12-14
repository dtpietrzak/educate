// Storage, Curriculum, Accomplishment Record & LLM API Facade.

import type { Curriculum, CurriculumProvider, CurriculumRef, CurriculumSummary, FetchLike, StorageLike } from "../types.ts";
import {
  createPersonStorageRegistry,
  createCurriculumRegistry,
  createRecordRegistry,
  defaultStorage,
} from "./registry.ts";
import { LocalFilePersonProvider } from "./local-person-provider.ts";
import { FirebasePersonProvider } from "./firebase-person-provider.ts";
import { LocalCurriculumProvider } from "./local-curriculum-provider.ts";
import { UrlCurriculumProvider } from "./url-curriculum-provider.ts";
import { FirebaseCurriculumProvider } from "./firebase-curriculum-provider.ts";
import { LocalRecordProvider } from "./local-record-provider.ts";
import { FirebaseRecordProvider } from "./firebase-record-provider.ts";
import { createLlmRegistry } from "../ai/llm.ts";

const ACTIVE_PERSON_PROVIDER_KEY = "school:v2:active-person-provider";
const ACTIVE_CURRICULUM_PROVIDER_KEY = "school:v2:active-curriculum-provider";

export function createStorageContext({ storage = defaultStorage(), fetchImpl }: { storage?: StorageLike; fetchImpl?: FetchLike } = {}) {
  const personRegistry = createPersonStorageRegistry();
  const curriculumRegistry = createCurriculumRegistry();
  const recordRegistry = createRecordRegistry();
  const llm = createLlmRegistry({ storage, fetchImpl });

  const localPerson = new LocalFilePersonProvider(storage);
  const firebasePerson = new FirebasePersonProvider({ storage, fetchImpl });
  personRegistry.register(localPerson);
  personRegistry.register(firebasePerson);

  const localCurriculum = new LocalCurriculumProvider(storage);
  const urlCurriculum = new UrlCurriculumProvider({ storage, fetchImpl });
  const firebaseCurriculum = new FirebaseCurriculumProvider({ storage, fetchImpl });
  curriculumRegistry.register(localCurriculum);
  curriculumRegistry.register(urlCurriculum);
  curriculumRegistry.register(firebaseCurriculum);

  const localRecord = new LocalRecordProvider(storage);
  const firebaseRecord = new FirebaseRecordProvider({ storage, fetchImpl });
  recordRegistry.register(localRecord);
  recordRegistry.register(firebaseRecord);

  const savedPersonProvider = storage.getItem(ACTIVE_PERSON_PROVIDER_KEY);
  if (savedPersonProvider && personRegistry.get(savedPersonProvider)) {
    personRegistry.setActive(savedPersonProvider);
    recordRegistry.setActive(savedPersonProvider === "firebase" ? "firebase-record" : "local-record");
  }
  const savedCurProvider = storage.getItem(ACTIVE_CURRICULUM_PROVIDER_KEY);
  if (savedCurProvider && curriculumRegistry.get(savedCurProvider)) {
    curriculumRegistry.setActive(savedCurProvider);
  }

  personRegistry.subscribe(({ event, id }) => {
    if (event === "active" && id) {
      storage.setItem(ACTIVE_PERSON_PROVIDER_KEY, id);
      if (id === "firebase" && recordRegistry.get("firebase-record")) recordRegistry.setActive("firebase-record");
      else if (id === "local-file" && recordRegistry.get("local-record")) recordRegistry.setActive("local-record");
    }
  });
  curriculumRegistry.subscribe(({ event, id }) => {
    if (event === "active" && id) storage.setItem(ACTIVE_CURRICULUM_PROVIDER_KEY, id);
  });

  async function listAllCurriculums(): Promise<CurriculumSummary[]> {
    const results: CurriculumSummary[] = [];
    for (const provider of curriculumRegistry.list()) {
      if (typeof provider.isConfigured === "function" && !provider.isConfigured()) continue;
      try {
        const items = await provider.listCurriculums();
        for (const item of items) results.push({ ...item, providerId: provider.id, providerName: provider.name });
      } catch (_) { /* skip unreachable provider */ }
    }
    return results;
  }

  async function loadCurriculumByRef(ref: CurriculumRef | null | undefined): Promise<{ curriculum: Curriculum; provider: CurriculumProvider } | null> {
    if (!ref || !ref.id) return null;
    if (ref.providerId && curriculumRegistry.get(ref.providerId)) {
      const prov = curriculumRegistry.get(ref.providerId)!;
      const hit = await prov.loadCurriculum(ref.id);
      if (hit) return { curriculum: hit, provider: prov };
    }
    for (const provider of curriculumRegistry.list()) {
      if (typeof provider.isConfigured === "function" && !provider.isConfigured()) continue;
      try {
        const hit = await provider.loadCurriculum(ref.id);
        if (hit) return { curriculum: hit, provider };
      } catch (_) { /* continue */ }
    }
    return null;
  }

  return {
    personRegistry,
    curriculumRegistry,
    recordRegistry,
    llm,
    providers: {
      localPerson,
      firebasePerson,
      localCurriculum,
      urlCurriculum,
      firebaseCurriculum,
      localRecord,
      firebaseRecord,
    },
    listAllCurriculums,
    loadCurriculumByRef,
  };
}
