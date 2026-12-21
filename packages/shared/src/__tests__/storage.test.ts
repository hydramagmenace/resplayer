import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  INLINE_THRESHOLD_BYTES,
  SESSION_STORAGE_KEY,
  clearLargePayloads,
  clearSyncSession,
  deleteLargePayload,
  estimatePayloadBytes,
  loadLocalOverride,
  readSyncSession,
  saveLargePayload,
  writeSyncSession,
} from "../storage";
import type { ActiveSessionSnapshot } from "../types";

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("storage", () => {
  beforeEach(async () => {
    const localStorage = createMemoryStorage();
    const sessionStorage = createMemoryStorage();
    vi.stubGlobal("window", { localStorage, sessionStorage });
    await clearLargePayloads();
  });

  it("writes, reads, prioritizes sessionStorage, and clears snapshots", () => {
    const localSnap: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "local-1",
      rules: [],
    };
    const tempSnap: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: true,
      sessionId: "temp-1",
      rules: [],
    };

    expect(SESSION_STORAGE_KEY).toBe("__resplayer_v1_session__");
    expect(INLINE_THRESHOLD_BYTES).toBe(65536);

    writeSyncSession(localSnap, "LOCAL_STORAGE");
    expect(readSyncSession()?.sessionId).toBe("local-1");

    writeSyncSession(tempSnap, "SESSION_STORAGE");
    expect(readSyncSession()?.sessionId).toBe("temp-1");

    clearSyncSession("SESSION_STORAGE");
    expect(readSyncSession()?.sessionId).toBe("local-1");

    clearSyncSession();
    expect(readSyncSession()).toBeNull();
  });

  it("falls back cleanly when IndexedDB is unavailable", async () => {
    expect(await loadLocalOverride("r1", { ok: true })).toEqual({ ok: true });

    const bigPayload = { data: "x".repeat(INLINE_THRESHOLD_BYTES + 100) };
    expect(estimatePayloadBytes(bigPayload)).toBeGreaterThan(INLINE_THRESHOLD_BYTES);

    await saveLargePayload("big-1", bigPayload);
    expect(await loadLocalOverride("big-1")).toEqual(bigPayload);

    await deleteLargePayload("big-1");
    expect(await loadLocalOverride("big-1")).toBeUndefined();
  });
});
