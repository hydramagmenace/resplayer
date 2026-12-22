import {
  clearSyncSession,
  readSyncSession,
  SESSION_STORAGE_KEY,
  writeSyncSession,
  type ActiveSessionSnapshot,
  type SerializedOverrideRule,
  type StorageDriver,
} from "@resplayer/shared";

export const LEGACY_VIEWS_STORAGE_KEY = "__resplayer_v1_views__";
export const PREVIEW_SESSION_KEY_PREFIX = "__resplayer_web_v1__:";
export const PREVIEW_VIEWS_KEY_PREFIX = "__resplayer_web_v1_views__:";
export const CLEARED_SHARE_KEY_PREFIX = "__resplayer_cleared_share__:";
export const HYDRATED_SHARE_KEY_PREFIX = "__resplayer_hydrated_share__:";
export const PREVIEW_CMD_TYPE = "RESPLAYER_PREVIEW_CMD";
export const PREVIEW_STATE_TYPE = "RESPLAYER_PREVIEW_STATE";

export interface InitialShareEdits {
  sessionName?: string;
  targetOrigin?: string;
  targetUrl?: string;
  rules: Array<Partial<SerializedOverrideRule>>;
}

export type PreviewCommandName =
  | "GET_STATE"
  | "SET_EDIT_MODE"
  | "TOGGLE_BYPASS"
  | "OPEN_DRAWER"
  | "IMPORT_EDITS"
  | "RESET_ALL";

export interface PreviewImportPayload {
  rules: Array<Partial<SerializedOverrideRule>>;
  sessionName?: string;
  merge?: boolean;
}

export interface PreviewCommandMessage {
  type: typeof PREVIEW_CMD_TYPE;
  command: PreviewCommandName;
  payload?: unknown;
}

export interface PreviewStateMessage {
  type: typeof PREVIEW_STATE_TYPE;
  targetOrigin: string;
  editCount: number;
  livePreviewBypass: boolean;
  editMode: boolean;
  sessionName: string;
  rules: SerializedOverrideRule[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ScopedStorageAdapter {
  sessionKey: string;
  viewsKey: string;
  scoped: boolean;
  readSession(): ActiveSessionSnapshot | null;
  writeSession(snapshot: ActiveSessionSnapshot, driver?: StorageDriver): void;
  clearSession(driver?: StorageDriver): void;
  readViews(): ActiveSessionSnapshot[];
  writeViews(views: ActiveSessionSnapshot[]): void;
}

export function normalizePreviewOrigin(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getStorageKeysForOrigin(targetOrigin: string | null): {
  sessionKey: string;
  viewsKey: string;
  scoped: boolean;
} {
  const normalized = normalizePreviewOrigin(targetOrigin);
  if (normalized) {
    return {
      sessionKey: `${PREVIEW_SESSION_KEY_PREFIX}${normalized}`,
      viewsKey: `${PREVIEW_VIEWS_KEY_PREFIX}${normalized}`,
      scoped: true,
    };
  }
  return {
    sessionKey: SESSION_STORAGE_KEY,
    viewsKey: LEGACY_VIEWS_STORAGE_KEY,
    scoped: false,
  };
}

function getSafeStorage(win: { localStorage?: StorageLike; sessionStorage?: StorageLike }, kind: "local" | "session"): StorageLike | null {
  try {
    return (kind === "local" ? win.localStorage : win.sessionStorage) ?? null;
  } catch {
    return null;
  }
}

/**
 * Creates a storage adapter that strictly isolates previewed sites by `targetOrigin`
 * (`__resplayer_web_v1__:<origin>` / `__resplayer_web_v1_views__:<origin>`) while
 * keeping standalone userscript storage (`__resplayer_v1_session__` / `__resplayer_v1_views__`)
 * completely unchanged when `targetOrigin` is null.
 */
export function createOriginScopedStorage(
  targetOrigin: string | null,
  win: { localStorage?: StorageLike; sessionStorage?: StorageLike } = typeof window !== "undefined"
    ? window
    : {}
): ScopedStorageAdapter {
  const { sessionKey, viewsKey, scoped } = getStorageKeysForOrigin(targetOrigin);

  const readViews = (): ActiveSessionSnapshot[] => {
    try {
      const raw = getSafeStorage(win, "local")?.getItem(viewsKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ActiveSessionSnapshot[]) : [];
    } catch {
      return [];
    }
  };

  const writeViews = (views: ActiveSessionSnapshot[]): void => {
    try {
      // Keep temporary SESSION_STORAGE views out of persistent localStorage views list
      const persistent = views.filter((v) => v.storageDriver !== "SESSION_STORAGE");
      getSafeStorage(win, "local")?.setItem(viewsKey, JSON.stringify(persistent));
    } catch {
      // Ignore quota or privacy-mode storage failures
    }
  };

  if (!scoped) {
    return {
      sessionKey,
      viewsKey,
      scoped: false,
      readSession: () => readSyncSession(),
      writeSession: (snapshot, driver) =>
        writeSyncSession(snapshot, driver ?? snapshot.storageDriver ?? "LOCAL_STORAGE"),
      clearSession: (driver) => clearSyncSession(driver),
      readViews,
      writeViews,
    };
  }

  return {
    sessionKey,
    viewsKey,
    scoped: true,
    readSession(): ActiveSessionSnapshot | null {
      try {
        const sessionRaw = getSafeStorage(win, "session")?.getItem(sessionKey);
        if (sessionRaw) {
          return JSON.parse(sessionRaw) as ActiveSessionSnapshot;
        }
        const localRaw = getSafeStorage(win, "local")?.getItem(sessionKey);
        if (localRaw) {
          return JSON.parse(localRaw) as ActiveSessionSnapshot;
        }
        return null;
      } catch {
        return null;
      }
    },
    writeSession(
      snapshot: ActiveSessionSnapshot,
      driver: StorageDriver = snapshot.storageDriver ?? "LOCAL_STORAGE"
    ): void {
      const serialized = JSON.stringify({ ...snapshot, storageDriver: driver });
      try {
        if (driver === "SESSION_STORAGE") {
          getSafeStorage(win, "session")?.setItem(sessionKey, serialized);
        } else {
          getSafeStorage(win, "local")?.setItem(sessionKey, serialized);
          getSafeStorage(win, "session")?.removeItem(sessionKey);
        }
      } catch {
        // Ignore quota or privacy-mode storage failures
      }
    },
    clearSession(driver?: StorageDriver): void {
      try {
        if (!driver || driver === "SESSION_STORAGE") {
          getSafeStorage(win, "session")?.removeItem(sessionKey);
        }
        if (!driver || driver === "LOCAL_STORAGE" || driver === "INDEXED_DB") {
          getSafeStorage(win, "local")?.removeItem(sessionKey);
        }
      } catch {
        // Ignore storage access failures
      }
    },
    readViews,
    writeViews,
  };
}

export function getClearedShareKey(shareToken: string): string {
  return `${CLEARED_SHARE_KEY_PREFIX}${shareToken}`;
}

export function getHydratedShareKey(shareToken: string): string {
  return `${HYDRATED_SHARE_KEY_PREFIX}${shareToken}`;
}

export function markShareCleared(
  shareToken: string | null | undefined,
  win: { localStorage?: StorageLike } = typeof window !== "undefined" ? window : {}
): void {
  const token = typeof shareToken === "string" ? shareToken.trim() : "";
  if (!token) return;
  try {
    getSafeStorage(win, "local")?.setItem(getClearedShareKey(token), "1");
    getSafeStorage(win, "local")?.removeItem(getHydratedShareKey(token));
  } catch {
    // Ignore storage access failures
  }
}

export interface HydrateInitialEditsResult {
  hydrated: boolean;
  cleared: boolean;
  session: ActiveSessionSnapshot | null;
}

/**
 * Synchronously hydrates `window.__RESPLAYER_INITIAL_EDITS__` into origin-scoped
 * `localStorage` (`__resplayer_web_v1__:<targetOrigin>`) at `document-start` so
 * fetch/XHR interception and DOM_PATCH apply from `localStorage` FIRST and persist
 * across every subsequent reload. Respects `__resplayer_cleared_share__:<token>`.
 */
export function hydrateInitialShareEdits(params: {
  win: { localStorage?: StorageLike; sessionStorage?: StorageLike };
  storage: ScopedStorageAdapter;
  targetOrigin: string;
  shareToken?: string | null;
  initialEdits?: InitialShareEdits | null;
}): HydrateInitialEditsResult {
  const { win, storage, targetOrigin } = params;
  const local = getSafeStorage(win, "local");
  const shareToken = typeof params.shareToken === "string" ? params.shareToken.trim() : "";

  if (shareToken) {
    try {
      if (local?.getItem(getClearedShareKey(shareToken)) === "1") {
        return {
          hydrated: false,
          cleared: true,
          session: storage.readSession(),
        };
      }
    } catch {
      // Ignore storage access failures
    }
  }

  const existing = storage.readSession();
  const rawRules = params.initialEdits?.rules;
  if (!Array.isArray(rawRules) || rawRules.length === 0) {
    return {
      hydrated: false,
      cleared: false,
      session: existing,
    };
  }

  let alreadyHydratedToken = false;
  if (shareToken) {
    try {
      alreadyHydratedToken = local?.getItem(getHydratedShareKey(shareToken)) === "1";
    } catch {
      alreadyHydratedToken = false;
    }
  }

  // Hydrate when scoped storage is empty OR this share token has not been hydrated yet
  const shouldHydrate = !existing || (Boolean(shareToken) && !alreadyHydratedToken);
  if (!shouldHydrate) {
    return {
      hydrated: false,
      cleared: false,
      session: existing,
    };
  }

  const sessionId = shareToken ? `share_${shareToken}` : `share_${Date.now().toString(36)}`;
  const sessionName =
    typeof params.initialEdits?.sessionName === "string" &&
    params.initialEdits.sessionName.trim()
      ? params.initialEdits.sessionName.trim()
      : "Shared View";

  const rules = rawRules.map((rawRule, index) => {
    const normalized = normalizeImportedRule(rawRule, sessionId, index);
    if (normalized.domPatch && normalized.domPatch.fallbackTextAnchor === undefined) {
      normalized.domPatch = {
        ...normalized.domPatch,
        fallbackTextAnchor: true,
      };
    }
    return normalized;
  });

  const hydratedSession: ActiveSessionSnapshot = {
    enabled: true,
    livePreviewBypass: false,
    sessionId,
    sessionName,
    origin: targetOrigin,
    storageDriver: "LOCAL_STORAGE",
    version: 1,
    updatedAt: new Date().toISOString(),
    rules,
  };

  storage.writeSession(hydratedSession, "LOCAL_STORAGE");
  storage.writeViews([hydratedSession]);

  if (shareToken) {
    try {
      local?.setItem(getHydratedShareKey(shareToken), "1");
    } catch {
      // Ignore storage access failures
    }
  }

  return {
    hydrated: true,
    cleared: false,
    session: hydratedSession,
  };
}

export function normalizeImportedRule(
  raw: Partial<SerializedOverrideRule>,
  sessionId: string,
  index: number
): SerializedOverrideRule {
  const now = new Date().toISOString();
  const mode = raw.mode ?? (raw.domPatch || raw.domSelector ? "DOM_PATCH" : "JSON_PATCH");
  const selector = raw.domPatch?.selector ?? raw.domSelector ?? null;
  const domPatch =
    raw.domPatch ??
    (mode === "DOM_PATCH" && selector && typeof raw.editedPreview === "string"
      ? {
          selector,
          action: "setText" as const,
          text: raw.editedPreview,
          originalText: raw.originalPreview ?? undefined,
        }
      : null);

  return {
    id:
      typeof raw.id === "string" && raw.id.trim()
        ? raw.id.trim()
        : `imported_${Date.now().toString(36)}_${index}`,
    sessionId,
    name:
      typeof raw.name === "string" && raw.name.trim()
        ? raw.name.trim()
        : raw.editedPreview
          ? `Changed to "${raw.editedPreview}"`
          : `Imported edit ${index + 1}`,
    originalPreview: raw.originalPreview ?? null,
    editedPreview: raw.editedPreview ?? null,
    enabled: raw.enabled !== false,
    priority: typeof raw.priority === "number" && Number.isFinite(raw.priority) ? raw.priority : 100,
    mode,
    matchType: raw.matchType ?? "GLOB",
    urlPattern: typeof raw.urlPattern === "string" && raw.urlPattern.trim() ? raw.urlPattern.trim() : "*",
    httpMethod:
      typeof raw.httpMethod === "string" && raw.httpMethod.trim()
        ? raw.httpMethod.trim().toUpperCase()
        : mode === "DOM_PATCH"
          ? "ANY"
          : "GET",
    graphqlOperation: raw.graphqlOperation ?? null,
    statusCode: typeof raw.statusCode === "number" ? raw.statusCode : 200,
    responseHeaders: raw.responseHeaders ?? null,
    inlinePayload: raw.inlinePayload,
    payloadRef: raw.payloadRef ?? null,
    latencyMs: raw.latencyMs,
    domSelector: selector,
    domPatch,
    version: typeof raw.version === "number" && raw.version >= 1 ? raw.version : 1,
    updatedAt: raw.updatedAt ?? now,
  };
}

export function buildPreviewStateMessage(params: {
  targetOrigin: string;
  session: ActiveSessionSnapshot | null;
  editMode: boolean;
}): PreviewStateMessage {
  const { targetOrigin, session, editMode } = params;
  const rules = session?.rules ?? [];
  const editCount = rules.filter((r) => r.mode !== "PASS_THROUGH").length;
  return {
    type: PREVIEW_STATE_TYPE,
    targetOrigin,
    editCount,
    livePreviewBypass: Boolean(session?.livePreviewBypass),
    editMode,
    sessionName: session?.sessionName ?? "My View",
    rules,
  };
}

export interface PreviewBridgeDeps {
  getState(): {
    targetOrigin: string;
    session: ActiveSessionSnapshot | null;
    editMode: boolean;
    drawerOpen: boolean;
  };
  setEditMode(active: boolean): void;
  setBypass(livePreviewBypass: boolean): void;
  setDrawerOpen(open: boolean): void;
  importEdits(payload: PreviewImportPayload): void | Promise<void>;
  resetAll(): void | Promise<void>;
  postMessage(message: PreviewStateMessage, targetOrigin: string): void;
  expectedSource?: unknown;
  parentOrigin?: string;
}

export interface PreviewBridgeController {
  handleMessage(data: unknown, source?: unknown): Promise<boolean>;
  emitState(): void;
}

export function createPreviewBridge(deps: PreviewBridgeDeps): PreviewBridgeController {
  const emitState = () => {
    const { targetOrigin, session, editMode } = deps.getState();
    const message = buildPreviewStateMessage({ targetOrigin, session, editMode });
    deps.postMessage(message, deps.parentOrigin || "*");
  };

  const handleMessage = async (data: unknown, source?: unknown): Promise<boolean> => {
    if (!data || typeof data !== "object") return false;
    if (deps.expectedSource && source && source !== deps.expectedSource) {
      return false;
    }

    const msg = data as Partial<PreviewCommandMessage>;
    if (msg.type !== PREVIEW_CMD_TYPE || typeof msg.command !== "string") {
      return false;
    }

    const payload =
      msg.payload && typeof msg.payload === "object"
        ? (msg.payload as Record<string, unknown>)
        : {};

    switch (msg.command) {
      case "GET_STATE":
        emitState();
        return true;

      case "SET_EDIT_MODE":
        deps.setEditMode(Boolean(payload.active));
        emitState();
        return true;

      case "TOGGLE_BYPASS":
        deps.setBypass(Boolean(payload.livePreviewBypass));
        emitState();
        return true;

      case "OPEN_DRAWER": {
        const nextOpen =
          typeof payload.open === "boolean" ? payload.open : !deps.getState().drawerOpen;
        deps.setDrawerOpen(nextOpen);
        emitState();
        return true;
      }

      case "IMPORT_EDITS": {
        const rawRules = Array.isArray(payload.rules)
          ? (payload.rules as Array<Partial<SerializedOverrideRule>>)
          : [];
        await deps.importEdits({
          rules: rawRules,
          sessionName: typeof payload.sessionName === "string" ? payload.sessionName : undefined,
          merge: Boolean(payload.merge),
        });
        emitState();
        return true;
      }

      case "RESET_ALL":
        await deps.resetAll();
        emitState();
        return true;

      default:
        return false;
    }
  };

  return { handleMessage, emitState };
}
