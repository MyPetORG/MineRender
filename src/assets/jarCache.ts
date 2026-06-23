// src/assets/jarCache.ts
// Persistent cache for inflated .class bytes, so a returning visitor (or a page reload) doesn't
// re-fetch them from Mojang's CDN — only the first-ever visit touches the network. Backed by
// IndexedDB and degrades to a no-op where IndexedDB is unavailable (Node/SSR/private mode). Every
// operation resolves (never rejects), so a cache failure can never break a render.

export interface ClassCache {
  get(key: string): Promise<Uint8Array | undefined>;
  set(key: string, bytes: Uint8Array): Promise<void>;
}

const DB_NAME = "minerender-jar";
const STORE = "classes";
let dbPromise: Promise<IDBDatabase | null> | undefined;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch {
      return resolve(null);
    }
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return dbPromise;
}

/** IndexedDB-backed class cache (the default for JarSource). */
export const indexedDbCache: ClassCache = {
  async get(key) {
    const db = await openDb();
    if (!db) return undefined;
    return new Promise((resolve) => {
      try {
        const req = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
        req.onsuccess = () => {
          const v = req.result as unknown;
          if (v instanceof Uint8Array) resolve(v);
          else if (v instanceof ArrayBuffer) resolve(new Uint8Array(v));
          else resolve(undefined);
        };
        req.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  },
  async set(key, bytes) {
    const db = await openDb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(bytes, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  },
};
