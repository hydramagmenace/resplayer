import type { ActiveSessionSnapshot, StorageDriver } from "./types";

export const SESSION_STORAGE_KEY = "__resplayer_v1_session__";
export const INLINE_THRESHOLD_BYTES = 65536;

const IDB_NAME = "resplayer_overrides_v1";
const IDB_STORE = "payloads";
const IDB_VERSION = 1;

const memoryPayloadFallback = new Map<string, unknown>();

function getStorage(kind: "local" | "session"): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    const storage = kind === "local" ? window.localStorage : window.sessionStorage;
    return storage ?? null;
  } catch {
    return null;
  }
}

export function readSyncSession(): ActiveSessionSnapshot | null {
  try {
    const sessionRaw = getStorage("session")?.getItem(SESSION_STORAGE_KEY);
    if (sessionRaw) {
      return JSON.parse(sessionRaw) as ActiveSessionSnapshot;
    }
    const localRaw = getStorage("local")?.getItem(SESSION_STORAGE_KEY);
    if (localRaw) {
      return JSON.parse(localRaw) as ActiveSessionSnapshot;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeSyncSession(
  snapshot: ActiveSessionSnapshot,
  driver: StorageDriver = snapshot.storageDriver ?? "LOCAL_STORAGE"
): void {
  const serialized = JSON.stringify({ ...snapshot, storageDriver: driver });
  try {
    if (driver === "SESSION_STORAGE") {
      getStorage("session")?.setItem(SESSION_STORAGE_KEY, serialized);
    } else {
      getStorage("local")?.setItem(SESSION_STORAGE_KEY, serialized);
      getStorage("session")?.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore quota or privacy-mode storage errors silently.
  }
}

export function clearSyncSession(driver?: StorageDriver): void {
  try {
    if (!driver || driver === "SESSION_STORAGE") {
      getStorage("session")?.removeItem(SESSION_STORAGE_KEY);
    }
    if (!driver || driver === "LOCAL_STORAGE" || driver === "INDEXED_DB") {
      getStorage("local")?.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors silently.
  }
}

export function estimatePayloadBytes(payload: unknown): number {
  if (payload === undefined) return 0;
  const serialized = typeof payload === "string" ? payload : JSON.stringify(payload);
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(serialized).length;
  }
  return serialized.length * 2;
}

function openOverrideDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLargePayload(ruleId: string, payload: unknown): Promise<void> {
  const db = await openOverrideDb();
  if (!db) {
    memoryPayloadFallback.set(ruleId, payload);
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      store.put(payload, ruleId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        memoryPayloadFallback.set(ruleId, payload);
        resolve();
      };
    } catch {
      db.close();
      memoryPayloadFallback.set(ruleId, payload);
      resolve();
    }
  });
}

export async function loadLocalOverride(
  ruleId: string,
  inlinePayload?: unknown
): Promise<unknown> {
  if (inlinePayload !== undefined) {
    return inlinePayload;
  }

  const db = await openOverrideDb();
  if (!db) {
    return memoryPayloadFallback.get(ruleId);
  }

  return new Promise<unknown>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const request = store.get(ruleId);
      request.onsuccess = () => {
        db.close();
        resolve(request.result !== undefined ? request.result : memoryPayloadFallback.get(ruleId));
      };
      request.onerror = () => {
        db.close();
        resolve(memoryPayloadFallback.get(ruleId));
      };
    } catch {
      db.close();
      resolve(memoryPayloadFallback.get(ruleId));
    }
  });
}

export async function deleteLargePayload(ruleId: string): Promise<void> {
  memoryPayloadFallback.delete(ruleId);
  const db = await openOverrideDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(ruleId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearLargePayloads(): Promise<void> {
  memoryPayloadFallback.clear();
  const db = await openOverrideDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
