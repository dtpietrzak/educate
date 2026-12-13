// Persistence: IndexedDB (single "state" document), falling back to localStorage.
const DB = "school", STORE = "kv", KEY = "state", LS = "school:state";
let dbp = null;
function open() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function load() {
  try {
    const db = await open();
    const v = await req(db.transaction(STORE).objectStore(STORE).get(KEY));
    if (v) return v;
  } catch (e) { /* fall through to localStorage */ }
  try { const s = localStorage.getItem(LS); return s ? JSON.parse(s) : null; } catch (e) { return null; }
}

let chain = Promise.resolve();
export function save(state) {
  const snapshot = JSON.parse(JSON.stringify(state));
  chain = chain.then(async () => {
    try {
      const db = await open();
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(snapshot, KEY);
      await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
    } catch (e) {
      localStorage.setItem(LS, JSON.stringify(snapshot));
    }
  });
  return chain;
}
