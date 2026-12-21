"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig } from "framer-motion";
import {
  redactSecrets,
  type ActiveSessionSnapshot,
  type SerializedOverrideRule,
  type SharedSnapshotData,
  type StorageDriver,
} from "@resplayer/shared";
import { apiClient, type ApiOriginRecord, type ApiRuleRecord, type ApiSessionRecord } from "./api-client";
import { extensionBridge } from "./extension-bridge";
import { createInitialSandboxEdits, createSampleOrigins, SANDBOX_DEFAULTS } from "./seed";
import {
  extractOriginHostname,
  normalizeOriginUrl,
  type ExtensionStatus,
  type SandboxFieldEdit,
  type SandboxFieldKey,
  type StudioOrigin,
  type StudioPersistedState,
  type StudioRevision,
  type StudioRule,
  type StudioSession,
  type StudioUser,
  type SyncStatus,
  type ThemeMode,
  type ToastItem,
} from "./types";

const STUDIO_STATE_KEY = "resplayer_studio_state_v1";
const SANDBOX_STORAGE_KEY = "resplayer_studio_sandbox_v1";

function toSnapshot(origin: StudioOrigin, session: StudioSession): ActiveSessionSnapshot {
  return {
    enabled: session.isEnabled,
    livePreviewBypass: session.livePreviewBypass,
    sessionId: session.id,
    sessionName: session.name,
    origin: origin.origin,
    storageDriver: session.storageDriver,
    version: session.version,
    updatedAt: session.updatedAt,
    rules: session.rules.map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      name: r.name,
      originalPreview: r.originalPreview ?? null,
      editedPreview: r.editedPreview ?? null,
      enabled: r.enabled,
      priority: r.priority,
      mode: r.mode,
      matchType: r.matchType,
      urlPattern: r.urlPattern,
      httpMethod: r.httpMethod,
      graphqlOperation: r.graphqlOperation ?? null,
      statusCode: r.statusCode,
      responseHeaders: r.responseHeaders ?? null,
      inlinePayload: r.inlinePayload,
      payloadRef: r.payloadRef ?? null,
      latencyMs: r.latencyMs ?? 0,
      domSelector: r.domSelector ?? null,
      domPatch: r.domPatch ?? null,
      version: r.version,
      updatedAt: r.updatedAt,
    })),
  };
}

function mapApiRule(rule: ApiRuleRecord): StudioRule {
  return {
    id: rule.id,
    cloudId: rule.id,
    sessionId: rule.sessionId,
    name: rule.name,
    originalPreview: rule.originalPreview ?? null,
    editedPreview: rule.editedPreview ?? null,
    enabled: rule.enabled,
    priority: rule.priority,
    mode: rule.mode,
    matchType: rule.matchType,
    urlPattern: rule.urlPattern,
    httpMethod: rule.httpMethod,
    graphqlOperation: rule.graphqlOperation ?? null,
    statusCode: rule.statusCode,
    responseHeaders: rule.responseHeaders ?? null,
    inlinePayload: rule.payload,
    latencyMs: rule.latencyMs ?? 0,
    domSelector: rule.domSelector ?? null,
    domPatch: (rule.domPatch as StudioRule["domPatch"]) ?? null,
    version: rule.version,
    updatedAt: rule.updatedAt,
    revisions: (rule.revisions ?? []).map((rev) => ({
      id: rev.id,
      ruleId: rev.ruleId,
      versionNumber: rev.versionNumber,
      snapshotPayload: rev.snapshotPayload as StudioRevision["snapshotPayload"],
      changeNote: rev.changeNote ?? null,
      createdAt: rev.createdAt,
    })),
  };
}

function mapApiSession(session: ApiSessionRecord): StudioSession {
  return {
    id: session.id,
    originId: session.originId,
    name: session.name,
    description: session.description ?? null,
    isEnabled: session.isEnabled,
    livePreviewBypass: session.livePreviewBypass,
    storageDriver: session.storageDriver,
    version: session.version,
    updatedAt: session.updatedAt,
    rules: (session.rules ?? []).map(mapApiRule),
  };
}

function mapApiOrigin(origin: ApiOriginRecord, sessions: ApiSessionRecord[]): StudioOrigin {
  const mappedSessions = sessions.map(mapApiSession);
  const firstSession = mappedSessions[0];
  return {
    id: origin.id,
    origin: origin.origin,
    label: origin.label || extractOriginHostname(origin.origin) || origin.origin,
    faviconUrl: origin.faviconUrl ?? null,
    sessions: mappedSessions,
    activeSessionId: firstSession?.id ?? "",
    updatedAt: origin.updatedAt,
    isSample: false,
    source: "cloud",
  };
}

function readSandboxFromStorage(driver: StorageDriver): Record<SandboxFieldKey, SandboxFieldEdit> | null {
  if (typeof window === "undefined") return null;
  const preferred = driver === "SESSION_STORAGE" ? window.sessionStorage : window.localStorage;
  const fallback = driver === "SESSION_STORAGE" ? window.localStorage : window.sessionStorage;
  try {
    const raw = preferred.getItem(SANDBOX_STORAGE_KEY) || fallback.getItem(SANDBOX_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Record<SandboxFieldKey, SandboxFieldEdit>>;
    const base = createInitialSandboxEdits();
    (["revenue", "status", "orders"] as SandboxFieldKey[]).forEach((key) => {
      const entry = parsed[key];
      if (entry && typeof entry.editedValue === "string") {
        base[key] = {
          key,
          label: SANDBOX_DEFAULTS[key].label,
          originalValue: SANDBOX_DEFAULTS[key].value,
          editedValue: entry.editedValue,
          locked: Boolean(entry.locked),
          updatedAt: entry.updatedAt || new Date().toISOString(),
        };
      }
    });
    return base;
  } catch {
    return null;
  }
}

function writeSandboxToStorage(
  edits: Record<SandboxFieldKey, SandboxFieldEdit>,
  driver: StorageDriver
): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(edits);
    if (driver === "SESSION_STORAGE") {
      window.sessionStorage.setItem(SANDBOX_STORAGE_KEY, serialized);
      window.localStorage.removeItem(SANDBOX_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SANDBOX_STORAGE_KEY, serialized);
      window.sessionStorage.removeItem(SANDBOX_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const DEMO_ORIGIN_LABELS: Record<string, string> = {
  "demo-storefront.resplayer.app": "Demo Storefront",
  "demo-analytics.resplayer.app": "Demo Analytics",
  "demo-article.resplayer.app": "Demo Article",
};

function makePreviewSessionId(normalizedOrigin: string): string {
  return `preview_${normalizedOrigin.replace(/[^a-z0-9]/gi, "_").toLowerCase()}`;
}

interface StudioContextValue {
  hydrated: boolean;
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
  storageDriver: StorageDriver;
  setStorageDriver: (next: StorageDriver) => void;
  advancedMode: boolean;
  setAdvancedMode: (next: boolean) => void;
  extensionStatus: ExtensionStatus;
  extensionVersion: string | null;
  extensionId: string;
  setExtensionId: (next: string) => void;
  recheckExtension: () => Promise<void>;
  user: StudioUser | null;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName?: string) => Promise<void>;
  logout: () => Promise<void>;
  syncWithCloud: () => Promise<void>;
  origins: StudioOrigin[];
  hasSampleOnly: boolean;
  addOrigin: (input: { origin: string; label?: string }) => StudioOrigin;
  deleteOrigin: (originId: string) => void;
  toggleOriginEnabled: (originId: string, enabled: boolean) => void;
  setSessionBypass: (originId: string, sessionId: string, bypass: boolean) => void;
  switchSession: (originId: string, sessionId: string) => void;
  createSession: (originId: string, name: string, description?: string) => StudioSession | null;
  upsertRule: (
    originId: string,
    sessionId: string,
    ruleInput: Partial<StudioRule> & { name: string },
    changeNote?: string
  ) => StudioRule | null;
  toggleRule: (originId: string, sessionId: string, ruleId: string, enabled: boolean) => void;
  toggleRuleLock: (originId: string, sessionId: string, ruleId: string, locked: boolean) => void;
  deleteRule: (originId: string, sessionId: string, ruleId: string) => void;
  rollbackRule: (originId: string, sessionId: string, ruleId: string, versionNumber: number) => void;
  importSnapshot: (snapshot: SharedSnapshotData) => Promise<StudioOrigin>;
  importRulesBatch: (originId: string, sessionId: string, rules: SerializedOverrideRule[]) => void;
  syncOriginFromPreview: (input: {
    originUrl: string;
    rules: SerializedOverrideRule[];
    sessionName?: string;
    livePreviewBypass?: boolean;
  }) => void;
  resetSampleData: () => void;
  sandboxEdits: Record<SandboxFieldKey, SandboxFieldEdit>;
  sandboxMode: "edited" | "original";
  setSandboxMode: (mode: "edited" | "original") => void;
  saveSandboxField: (key: SandboxFieldKey, value: string, locked: boolean) => void;
  resetSandboxField: (key: SandboxFieldKey) => void;
  resetAllSandbox: () => void;
  activeSandboxEditCount: number;
  toast: ToastItem | null;
  showToast: (item: Omit<ToastItem, "id">) => void;
  dismissToast: () => void;
  installModalOpen: boolean;
  setInstallModalOpen: (open: boolean) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [theme, setThemeState] = useState<ThemeMode>("light");
  const [storageDriver, setStorageDriverState] = useState<StorageDriver>("LOCAL_STORAGE");
  const [advancedMode, setAdvancedModeState] = useState(false);
  const [extensionId, setExtensionIdState] = useState(process.env.NEXT_PUBLIC_CHROME_EXTENSION_ID || "");
  const [extensionStatus, setExtensionStatus] = useState<ExtensionStatus>("checking");
  const [extensionVersion, setExtensionVersion] = useState<string | null>(null);
  const [user, setUser] = useState<StudioUser | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [origins, setOrigins] = useState<StudioOrigin[]>(() => createSampleOrigins());
  const [hasCustomizedOrigins, setHasCustomizedOrigins] = useState(false);
  const [sandboxEdits, setSandboxEdits] = useState<Record<SandboxFieldKey, SandboxFieldEdit>>(() =>
    createInitialSandboxEdits()
  );
  const [sandboxMode, setSandboxMode] = useState<"edited" | "original">("edited");
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const originsRef = useRef<StudioOrigin[]>(origins);
  const prefsRef = useRef<{
    theme: ThemeMode;
    storageDriver: StorageDriver;
    advancedMode: boolean;
    extensionId: string;
  }>({
    theme,
    storageDriver,
    advancedMode,
    extensionId,
  });

  originsRef.current = origins;
  prefsRef.current = { theme, storageDriver, advancedMode, extensionId };

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (item: Omit<ToastItem, "id">) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const next: ToastItem = {
        ...item,
        id: makeId("toast"),
        durationMs: item.durationMs ?? 5200,
      };
      setToast(next);
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => (prev?.id === next.id ? null : prev));
        toastTimerRef.current = null;
      }, next.durationMs);
    },
    []
  );

  // Persist Studio state
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    const payload: StudioPersistedState = {
      version: 1,
      theme,
      storageDriver,
      advancedMode,
      extensionId,
      origins,
      hasCustomizedOrigins,
    };
    try {
      window.localStorage.setItem(STUDIO_STATE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota issues
    }
  }, [hydrated, theme, storageDriver, advancedMode, extensionId, origins, hasCustomizedOrigins]);

  // Apply theme attribute to document root
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Persist sandbox edits
  useEffect(() => {
    if (!hydrated) return;
    writeSandboxToStorage(sandboxEdits, storageDriver);
  }, [hydrated, sandboxEdits, storageDriver]);

  const mergeExtensionOrigins = useCallback(async () => {
    const extEntries = await extensionBridge.listOrigins();
    if (!extEntries || extEntries.length === 0) return;

    setOrigins((prev) => {
      const base = prev.every((o) => o.isSample) ? [] : [...prev];
      const byOrigin = new Map(base.map((o) => [normalizeOriginUrl(o.origin), o]));

      for (const entry of extEntries) {
        const normalized = normalizeOriginUrl(entry.origin);
        const snap = entry.snapshot;
        const sessionId = snap.sessionId || makeId("sess");
        const existing = byOrigin.get(normalized);
        const sessionObj: StudioSession = {
          id: sessionId,
          originId: existing?.id || makeId("org"),
          name: snap.sessionName || "Saved View",
          isEnabled: snap.enabled,
          livePreviewBypass: snap.livePreviewBypass,
          storageDriver: snap.storageDriver || "LOCAL_STORAGE",
          version: snap.version || 1,
          updatedAt: snap.updatedAt || new Date().toISOString(),
          rules: (snap.rules || []).map((r) => ({ ...r, sessionId })),
        };
        if (existing) {
          const rest = existing.sessions.filter((s) => s.id !== sessionId);
          byOrigin.set(normalized, {
            ...existing,
            isSample: false,
            source: "extension",
            activeSessionId: sessionId,
            sessions: [sessionObj, ...rest],
            updatedAt: sessionObj.updatedAt,
          });
        } else {
          byOrigin.set(normalized, {
            id: sessionObj.originId,
            origin: normalized,
            label: extractOriginHostname(normalized) || normalized,
            sessions: [sessionObj],
            activeSessionId: sessionId,
            updatedAt: sessionObj.updatedAt,
            isSample: false,
            source: "extension",
          });
        }
      }
      return Array.from(byOrigin.values());
    });
  }, []);

  const recheckExtension = useCallback(async () => {
    setExtensionStatus("checking");
    extensionBridge.setExtensionId(extensionId);
    const result = await extensionBridge.ping(800);
    if (result.connected) {
      setExtensionStatus("connected");
      setExtensionVersion(result.version || "0.1.0");
      if (result.extensionId && !extensionId) {
        setExtensionIdState(result.extensionId);
      }
      await mergeExtensionOrigins();
    } else {
      setExtensionStatus("disconnected");
      setExtensionVersion(null);
    }
  }, [extensionId, mergeExtensionOrigins]);

  const syncWithCloud = useCallback(async () => {
    if (!apiClient.getTokens()) return;
    setSyncStatus("syncing");
    try {
      const apiOrigins = await apiClient.listOrigins();
      const hydratedOrigins: StudioOrigin[] = [];
      for (const apiOrigin of apiOrigins) {
        const sessions = await apiClient.listOriginSessions(apiOrigin.id);
        hydratedOrigins.push(mapApiOrigin(apiOrigin, sessions));
      }
      if (hydratedOrigins.length > 0) {
        setOrigins(hydratedOrigins);
        setHasCustomizedOrigins(true);
      }
      setLastSyncedAt(new Date().toISOString());
      setSyncStatus("synced");
    } catch {
      setSyncStatus("error");
    }
  }, []);

  // Hydrate initial client state once
  useEffect(() => {
    let loadedDriver: StorageDriver = "LOCAL_STORAGE";
    let loadedExtId = process.env.NEXT_PUBLIC_CHROME_EXTENSION_ID || "";
    try {
      const raw = window.localStorage.getItem(STUDIO_STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StudioPersistedState>;
        if (parsed.theme === "dark" || parsed.theme === "light") {
          setThemeState(parsed.theme);
          document.documentElement.setAttribute("data-theme", parsed.theme);
        }
        if (parsed.storageDriver === "LOCAL_STORAGE" || parsed.storageDriver === "SESSION_STORAGE") {
          loadedDriver = parsed.storageDriver;
          setStorageDriverState(parsed.storageDriver);
        }
        if (typeof parsed.advancedMode === "boolean") {
          setAdvancedModeState(parsed.advancedMode);
        }
        if (typeof parsed.extensionId === "string" && parsed.extensionId.trim()) {
          loadedExtId = parsed.extensionId.trim();
          setExtensionIdState(loadedExtId);
        }
        if (Array.isArray(parsed.origins) && parsed.origins.length > 0) {
          setOrigins(parsed.origins);
          setHasCustomizedOrigins(Boolean(parsed.hasCustomizedOrigins));
        }
      }
    } catch {
      // Ignore corrupt state
    }

    const loadedSandbox = readSandboxFromStorage(loadedDriver);
    if (loadedSandbox) {
      setSandboxEdits(loadedSandbox);
    }

    setHydrated(true);

    extensionBridge.setExtensionId(loadedExtId);
    void (async () => {
      const res = await extensionBridge.ping(750);
      if (res.connected) {
        setExtensionStatus("connected");
        setExtensionVersion(res.version || "0.1.0");
        await mergeExtensionOrigins();
      } else {
        setExtensionStatus("disconnected");
      }
    })();

    if (apiClient.getTokens()) {
      void (async () => {
        try {
          const me = await apiClient.me();
          setUser(me);
          await syncWithCloud();
        } catch {
          // Keep local state if cloud API is offline
        }
      })();
    }
  }, [mergeExtensionOrigins, syncWithCloud]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === "light" ? "dark" : "light"));
  }, []);

  const setStorageDriver = useCallback(
    (next: StorageDriver) => {
      setStorageDriverState(next);
      showToast({
        message:
          next === "LOCAL_STORAGE"
            ? "Preference saved: keeps edits on this browser"
            : "Preference saved: temporary until tab closes",
      });
    },
    [showToast]
  );

  const setAdvancedMode = useCallback(
    (next: boolean) => {
      setAdvancedModeState(next);
      showToast({
        message: next ? "Advanced Developer Mode enabled" : "Returned to simple consumer view",
      });
    },
    [showToast]
  );

  const setExtensionId = useCallback((next: string) => {
    const clean = next.trim();
    setExtensionIdState(clean);
    extensionBridge.setExtensionId(clean);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiClient.login({ email, password });
      setUser(res.user);
      await syncWithCloud();
      showToast({ message: `Signed in as ${res.user.displayName || res.user.email}` });
    },
    [showToast, syncWithCloud]
  );

  const register = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const res = await apiClient.register({ email, password, displayName });
      setUser(res.user);
      setLastSyncedAt(new Date().toISOString());
      setSyncStatus("synced");
      showToast({ message: "Account created and ready to sync" });
    },
    [showToast]
  );

  const logout = useCallback(async () => {
    await apiClient.logout();
    setUser(null);
    setSyncStatus("idle");
    setLastSyncedAt(null);
    showToast({ message: "Signed out. Your browser edits are still safe locally." });
  }, [showToast]);

  const addOrigin = useCallback(
    (input: { origin: string; label?: string }): StudioOrigin => {
      const normalized = normalizeOriginUrl(input.origin);
      const now = new Date().toISOString();
      const originId = makeId("org");
      const sessionId = makeId("sess");
      const created: StudioOrigin = {
        id: originId,
        origin: normalized,
        label: input.label?.trim() || extractOriginHostname(normalized) || normalized,
        accentColor: "#4F46E5",
        activeSessionId: sessionId,
        updatedAt: now,
        isSample: false,
        source: "local",
        sessions: [
          {
            id: sessionId,
            originId,
            name: "My View",
            description: "Your saved edits for this website.",
            isEnabled: true,
            livePreviewBypass: false,
            storageDriver,
            version: 1,
            updatedAt: now,
            rules: [],
          },
        ],
      };

      setOrigins((prev) => [created, ...prev.filter((o) => normalizeOriginUrl(o.origin) !== normalized)]);
      setHasCustomizedOrigins(true);
      showToast({ message: `Added ${created.label}` });

      if (user) {
        void apiClient.createOrigin({ origin: normalized, label: created.label }).catch(() => {});
      }

      return created;
    },
    [showToast, storageDriver, user]
  );

  const deleteOrigin = useCallback(
    (originId: string) => {
      let removed: StudioOrigin | undefined;
      setOrigins((prev) => {
        removed = prev.find((o) => o.id === originId);
        return prev.filter((o) => o.id !== originId);
      });
      setHasCustomizedOrigins(true);
      if (removed) {
        const snapshot = removed;
        showToast({
          message: `Removed ${snapshot.label}`,
          actionLabel: "Undo",
          onAction: () => {
            setOrigins((curr) => [snapshot, ...curr]);
            dismissToast();
          },
        });
      }
    },
    [dismissToast, showToast]
  );

  const toggleOriginEnabled = useCallback(
    (originId: string, enabled: boolean) => {
      setOrigins((prev) =>
        prev.map((origin) => {
          if (origin.id !== originId) return origin;
          const nextSessions = origin.sessions.map((s) =>
            s.id === origin.activeSessionId
              ? { ...s, isEnabled: enabled, livePreviewBypass: !enabled, updatedAt: new Date().toISOString() }
              : s
          );
          const updatedOrigin = { ...origin, sessions: nextSessions, updatedAt: new Date().toISOString() };
          const active = nextSessions.find((s) => s.id === origin.activeSessionId);
          if (active && extensionStatus === "connected") {
            void extensionBridge.toggleBypass(origin.origin, !enabled);
          }
          if (active && user && !origin.isSample) {
            void apiClient.updateSession(active.id, { isEnabled: enabled, livePreviewBypass: !enabled }).catch(() => {});
          }
          return updatedOrigin;
        })
      );
      showToast({ message: enabled ? "Your edits are now active" : "Showing original website" });
    },
    [extensionStatus, showToast, user]
  );

  const setSessionBypass = useCallback(
    (originId: string, sessionId: string, bypass: boolean) => {
      setOrigins((prev) =>
        prev.map((origin) => {
          if (origin.id !== originId) return origin;
          const nextSessions = origin.sessions.map((s) =>
            s.id === sessionId
              ? { ...s, livePreviewBypass: bypass, isEnabled: !bypass, updatedAt: new Date().toISOString() }
              : s
          );
          if (extensionStatus === "connected") {
            void extensionBridge.toggleBypass(origin.origin, bypass);
          }
          if (user && !origin.isSample) {
            void apiClient.updateSession(sessionId, { livePreviewBypass: bypass, isEnabled: !bypass }).catch(() => {});
          }
          return { ...origin, sessions: nextSessions, updatedAt: new Date().toISOString() };
        })
      );
      showToast({ message: bypass ? "Showing original site" : "Showing my edits" });
    },
    [extensionStatus, showToast, user]
  );

  const switchSession = useCallback(
    (originId: string, sessionId: string) => {
      setOrigins((prev) =>
        prev.map((origin) => {
          if (origin.id !== originId) return origin;
          const target = origin.sessions.find((s) => s.id === sessionId);
          if (!target) return origin;
          if (extensionStatus === "connected") {
            void extensionBridge.setSession(origin.origin, toSnapshot(origin, target));
          }
          return { ...origin, activeSessionId: sessionId };
        })
      );
    },
    [extensionStatus]
  );

  const createSession = useCallback(
    (originId: string, name: string, description?: string): StudioSession | null => {
      const cleanName = name.trim();
      if (!cleanName) return null;
      const now = new Date().toISOString();
      const created: StudioSession = {
        id: makeId("sess"),
        originId,
        name: cleanName,
        description: description?.trim() || null,
        isEnabled: true,
        livePreviewBypass: false,
        storageDriver,
        version: 1,
        updatedAt: now,
        rules: [],
      };
      setOrigins((prev) =>
        prev.map((origin) =>
          origin.id === originId
            ? {
                ...origin,
                sessions: [created, ...origin.sessions],
                activeSessionId: created.id,
                updatedAt: now,
              }
            : origin
        )
      );
      showToast({ message: `Created Saved View "${cleanName}"` });
      if (user) {
        void apiClient.createSession({ originId, name: cleanName, description, storageDriver }).catch(() => {});
      }
      return created;
    },
    [showToast, storageDriver, user]
  );

  const upsertRule = useCallback(
    (
      originId: string,
      sessionId: string,
      ruleInput: Partial<StudioRule> & { name: string },
      changeNote?: string
    ): StudioRule | null => {
      const now = new Date().toISOString();
      let savedRule: StudioRule | null = null;
      let previousSnapshot: StudioRule | undefined;

      setOrigins((prev) =>
        prev.map((origin) => {
          if (origin.id !== originId) return origin;
          return {
            ...origin,
            updatedAt: now,
            sessions: origin.sessions.map((session) => {
              if (session.id !== sessionId) return session;
              const existing = ruleInput.id ? session.rules.find((r) => r.id === ruleInput.id) : undefined;
              previousSnapshot = existing;
              const nextVersion = existing ? existing.version + 1 : 1;
              const ruleId = existing?.id || ruleInput.id || makeId("rule");
              const safePayload =
                ruleInput.inlinePayload !== undefined
                  ? redactSecrets(ruleInput.inlinePayload)
                  : existing?.inlinePayload;
              const safeHeaders =
                ruleInput.responseHeaders !== undefined
                  ? ruleInput.responseHeaders
                    ? redactSecrets(ruleInput.responseHeaders)
                    : null
                  : existing?.responseHeaders ?? null;

              const nextRule: StudioRule = {
                id: ruleId,
                sessionId,
                name: ruleInput.name.trim(),
                originalPreview:
                  ruleInput.originalPreview !== undefined
                    ? ruleInput.originalPreview
                    : existing?.originalPreview ?? null,
                editedPreview:
                  ruleInput.editedPreview !== undefined
                    ? ruleInput.editedPreview
                    : existing?.editedPreview ?? null,
                enabled: ruleInput.enabled ?? existing?.enabled ?? true,
                priority: ruleInput.priority ?? existing?.priority ?? 100,
                mode: ruleInput.mode ?? existing?.mode ?? "JSON_PATCH",
                matchType: ruleInput.matchType ?? existing?.matchType ?? "GLOB",
                urlPattern: ruleInput.urlPattern ?? existing?.urlPattern ?? `${origin.origin}/*`,
                httpMethod: ruleInput.httpMethod ?? existing?.httpMethod ?? "GET",
                graphqlOperation: ruleInput.graphqlOperation ?? existing?.graphqlOperation ?? null,
                statusCode: ruleInput.statusCode ?? existing?.statusCode ?? 200,
                responseHeaders: safeHeaders,
                inlinePayload: safePayload,
                latencyMs: ruleInput.latencyMs ?? existing?.latencyMs ?? 0,
                domSelector: ruleInput.domSelector ?? existing?.domSelector ?? null,
                domPatch: ruleInput.domPatch ?? existing?.domPatch ?? null,
                version: nextVersion,
                updatedAt: now,
                revisions: [
                  ...(existing?.revisions ?? []),
                  {
                    id: makeId("rev"),
                    ruleId,
                    versionNumber: nextVersion,
                    snapshotPayload: {
                      name: ruleInput.name.trim(),
                      originalPreview:
                        ruleInput.originalPreview !== undefined
                          ? ruleInput.originalPreview
                          : existing?.originalPreview ?? null,
                      editedPreview:
                        ruleInput.editedPreview !== undefined
                          ? ruleInput.editedPreview
                          : existing?.editedPreview ?? null,
                      mode: ruleInput.mode ?? existing?.mode ?? "JSON_PATCH",
                      matchType: ruleInput.matchType ?? existing?.matchType ?? "GLOB",
                      urlPattern: ruleInput.urlPattern ?? existing?.urlPattern ?? `${origin.origin}/*`,
                      httpMethod: ruleInput.httpMethod ?? existing?.httpMethod ?? "GET",
                      statusCode: ruleInput.statusCode ?? existing?.statusCode ?? 200,
                      responseHeaders: safeHeaders,
                      payload: safePayload,
                      latencyMs: ruleInput.latencyMs ?? existing?.latencyMs ?? 0,
                      domSelector: ruleInput.domSelector ?? existing?.domSelector ?? null,
                      domPatch: ruleInput.domPatch ?? existing?.domPatch ?? null,
                    },
                    changeNote: changeNote || (existing ? "Updated edit" : "Created edit"),
                    createdAt: now,
                  },
                ],
              };

              savedRule = nextRule;
              if (extensionStatus === "connected") {
                void extensionBridge.upsertRule(origin.origin, nextRule);
              }
              if (user && !origin.isSample) {
                const payload = {
                  name: nextRule.name,
                  originalPreview: nextRule.originalPreview,
                  editedPreview: nextRule.editedPreview,
                  enabled: nextRule.enabled,
                  priority: nextRule.priority,
                  mode: nextRule.mode,
                  matchType: nextRule.matchType,
                  urlPattern: nextRule.urlPattern,
                  httpMethod: nextRule.httpMethod,
                  graphqlOperation: nextRule.graphqlOperation,
                  statusCode: nextRule.statusCode,
                  responseHeaders: nextRule.responseHeaders,
                  payload: nextRule.inlinePayload,
                  latencyMs: nextRule.latencyMs,
                  domSelector: nextRule.domSelector,
                  domPatch: nextRule.domPatch,
                  changeNote,
                };
                if (existing?.cloudId) {
                  void apiClient.updateRule(existing.cloudId, payload).catch(() => {});
                } else {
                  void apiClient.createRule(sessionId, payload).catch(() => {});
                }
              }

              const nextRules = existing
                ? session.rules.map((r) => (r.id === ruleId ? nextRule : r))
                : [nextRule, ...session.rules];

              return { ...session, rules: nextRules, updatedAt: now };
            }),
          };
        })
      );

      setHasCustomizedOrigins(true);
      if (savedRule) {
        const snapshotPrev = previousSnapshot;
        const createdId = (savedRule as StudioRule).id;
        showToast({
          message: snapshotPrev ? "Saved changes" : "New edit added",
          actionLabel: "Undo",
          onAction: () => {
            setOrigins((curr) =>
              curr.map((o) =>
                o.id !== originId
                  ? o
                  : {
                      ...o,
                      sessions: o.sessions.map((s) =>
                        s.id !== sessionId
                          ? s
                          : {
                              ...s,
                              rules: snapshotPrev
                                ? s.rules.map((r) => (r.id === createdId ? snapshotPrev : r))
                                : s.rules.filter((r) => r.id !== createdId),
                            }
                      ),
                    }
              )
            );
            dismissToast();
          },
        });
      }

      return savedRule;
    },
    [dismissToast, extensionStatus, showToast, user]
  );

  const toggleRule = useCallback(
    (originId: string, sessionId: string, ruleId: string, enabled: boolean) => {
      setOrigins((prev) =>
        prev.map((origin) => {
          if (origin.id !== originId) return origin;
          if (extensionStatus === "connected") {
            void extensionBridge.toggleRule(origin.origin, ruleId, enabled);
          }
          return {
            ...origin,
            sessions: origin.sessions.map((s) =>
              s.id !== sessionId
                ? s
                : {
                    ...s,
                    rules: s.rules.map((r) => (r.id === ruleId ? { ...r, enabled } : r)),
                  }
            ),
          };
        })
      );
      showToast({ message: enabled ? "Edit turned on" : "Edit paused" });
    },
    [extensionStatus, showToast]
  );

  const toggleRuleLock = useCallback(
    (originId: string, sessionId: string, ruleId: string, locked: boolean) => {
      const nextMode = locked ? "FULL_REPLACE" : "JSON_PATCH";
      setOrigins((prev) =>
        prev.map((origin) => {
          if (origin.id !== originId) return origin;
          return {
            ...origin,
            sessions: origin.sessions.map((s) =>
              s.id !== sessionId
                ? s
                : {
                    ...s,
                    rules: s.rules.map((r) => (r.id === ruleId ? { ...r, mode: nextMode } : r)),
                  }
            ),
          };
        })
      );
      showToast({
        message: locked
          ? "Locked: stays even if this website updates"
          : "Flexible: keeps site live, swaps only your edit",
      });
    },
    [showToast]
  );

  const deleteRule = useCallback(
    (originId: string, sessionId: string, ruleId: string) => {
      let deletedRule: StudioRule | undefined;
      let deletedIndex = 0;

      setOrigins((prev) =>
        prev.map((origin) => {
          if (origin.id !== originId) return origin;
          if (extensionStatus === "connected") {
            void extensionBridge.deleteRule(origin.origin, ruleId);
          }
          return {
            ...origin,
            sessions: origin.sessions.map((s) => {
              if (s.id !== sessionId) return s;
              const idx = s.rules.findIndex((r) => r.id === ruleId);
              if (idx >= 0) {
                deletedIndex = idx;
                deletedRule = s.rules[idx];
              }
              return { ...s, rules: s.rules.filter((r) => r.id !== ruleId) };
            }),
          };
        })
      );

      if (deletedRule) {
        const restored = deletedRule;
        showToast({
          message: `Deleted "${restored.name}"`,
          actionLabel: "Undo",
          onAction: () => {
            setOrigins((curr) =>
              curr.map((o) =>
                o.id !== originId
                  ? o
                  : {
                      ...o,
                      sessions: o.sessions.map((s) => {
                        if (s.id !== sessionId) return s;
                        const next = [...s.rules];
                        next.splice(Math.min(deletedIndex, next.length), 0, restored);
                        return { ...s, rules: next };
                      }),
                    }
              )
            );
            dismissToast();
          },
        });
      }
    },
    [dismissToast, extensionStatus, showToast]
  );

  const rollbackRule = useCallback(
    (originId: string, sessionId: string, ruleId: string, versionNumber: number) => {
      const now = new Date().toISOString();
      setOrigins((prev) =>
        prev.map((origin) => {
          if (origin.id !== originId) return origin;
          return {
            ...origin,
            sessions: origin.sessions.map((s) => {
              if (s.id !== sessionId) return s;
              return {
                ...s,
                rules: s.rules.map((r) => {
                  if (r.id !== ruleId) return r;
                  const targetRev = (r.revisions ?? []).find((rev) => rev.versionNumber === versionNumber);
                  if (!targetRev) return r;
                  const nextVersion = r.version + 1;
                  const snap = targetRev.snapshotPayload;
                  return {
                    ...r,
                    name: snap.name ?? r.name,
                    originalPreview: snap.originalPreview !== undefined ? snap.originalPreview : r.originalPreview,
                    editedPreview: snap.editedPreview !== undefined ? snap.editedPreview : r.editedPreview,
                    mode: snap.mode ?? r.mode,
                    matchType: snap.matchType ?? r.matchType,
                    urlPattern: snap.urlPattern ?? r.urlPattern,
                    httpMethod: snap.httpMethod ?? r.httpMethod,
                    statusCode: snap.statusCode ?? r.statusCode,
                    responseHeaders: snap.responseHeaders !== undefined ? snap.responseHeaders : r.responseHeaders,
                    inlinePayload: snap.payload !== undefined ? snap.payload : r.inlinePayload,
                    latencyMs: snap.latencyMs ?? r.latencyMs,
                    domSelector: snap.domSelector !== undefined ? snap.domSelector : r.domSelector,
                    domPatch: snap.domPatch !== undefined ? snap.domPatch : r.domPatch,
                    version: nextVersion,
                    updatedAt: now,
                    revisions: [
                      ...(r.revisions ?? []),
                      {
                        id: makeId("rev"),
                        ruleId: r.id,
                        versionNumber: nextVersion,
                        snapshotPayload: snap,
                        changeNote: `Restored from version ${versionNumber}`,
                        createdAt: now,
                      },
                    ],
                  };
                }),
              };
            }),
          };
        })
      );
      showToast({ message: `Restored version ${versionNumber}` });
    },
    [showToast]
  );

  const importSnapshot = useCallback(
    async (snapshot: SharedSnapshotData): Promise<StudioOrigin> => {
      const normalized = normalizeOriginUrl(snapshot.origin || "https://shop.example.com");
      const now = new Date().toISOString();
      const originId = makeId("org");
      const sessionId = makeId("sess");
      const safeRules: StudioRule[] = snapshot.frozenRules.map((rule) => ({
        ...rule,
        id: makeId("rule"),
        sessionId,
        responseHeaders: rule.responseHeaders ? redactSecrets(rule.responseHeaders) : null,
        inlinePayload: rule.inlinePayload !== undefined ? redactSecrets(rule.inlinePayload) : undefined,
        version: 1,
        updatedAt: now,
        revisions: [],
      }));

      const newSession: StudioSession = {
        id: sessionId,
        originId,
        name: snapshot.title || "Imported View",
        description: "Imported from a shared copy.",
        isEnabled: true,
        livePreviewBypass: false,
        storageDriver,
        version: 1,
        updatedAt: now,
        rules: safeRules,
      };

      const createdOrigin: StudioOrigin = {
        id: originId,
        origin: normalized,
        label: snapshot.originLabel || extractOriginHostname(normalized) || normalized,
        accentColor: "#4F46E5",
        activeSessionId: sessionId,
        updatedAt: now,
        isSample: false,
        source: "local",
        sessions: [newSession],
      };

      setOrigins((prev) => {
        const match = prev.find((o) => normalizeOriginUrl(o.origin) === normalized && !o.isSample);
        if (!match) {
          return [createdOrigin, ...prev];
        }
        return prev.map((o) =>
          o.id === match.id
            ? {
                ...o,
                sessions: [{ ...newSession, originId: o.id }, ...o.sessions],
                activeSessionId: sessionId,
                updatedAt: now,
              }
            : o
        );
      });
      setHasCustomizedOrigins(true);

      if (extensionStatus === "connected") {
        await extensionBridge.importSnapshot(snapshot);
      }

      showToast({ message: `Imported "${snapshot.title}" to your browser` });
      return createdOrigin;
    },
    [extensionStatus, showToast, storageDriver]
  );

  const importRulesBatch = useCallback(
    (originId: string, sessionId: string, rules: SerializedOverrideRule[]) => {
      const now = new Date().toISOString();
      setOrigins((prev) =>
        prev.map((origin) =>
          origin.id !== originId
            ? origin
            : {
                ...origin,
                updatedAt: now,
                sessions: origin.sessions.map((s) =>
                  s.id !== sessionId
                    ? s
                    : {
                        ...s,
                        updatedAt: now,
                        rules: [
                          ...rules.map((r) => ({
                            ...r,
                            id: makeId("rule"),
                            sessionId,
                            responseHeaders: r.responseHeaders ? redactSecrets(r.responseHeaders) : null,
                            inlinePayload: r.inlinePayload !== undefined ? redactSecrets(r.inlinePayload) : undefined,
                            version: 1,
                            updatedAt: now,
                            revisions: [],
                          })),
                          ...s.rules,
                        ],
                      }
                ),
              }
        )
      );
      showToast({ message: `Imported ${rules.length} ${rules.length === 1 ? "edit" : "edits"}` });
    },
    [showToast]
  );

  const syncOriginFromPreview = useCallback(
    (input: {
      originUrl: string;
      rules: SerializedOverrideRule[];
      sessionName?: string;
      livePreviewBypass?: boolean;
    }) => {
      const normalized = normalizeOriginUrl(input.originUrl);
      if (!normalized || !/^https?:\/\//i.test(normalized)) return;

      const currentOrigins = originsRef.current;
      const existing = currentOrigins.find((o) => normalizeOriginUrl(o.origin) === normalized);
      if (input.rules.length === 0 && !existing) return;

      const now = new Date().toISOString();
      const hostname = extractOriginHostname(normalized) || normalized;
      const targetSessionName = input.sessionName?.trim() || "My View";
      const previewSessionId = makePreviewSessionId(normalized);
      const existingSession = existing
        ? existing.sessions.find((s) => s.id === previewSessionId || s.name === targetSessionName)
        : undefined;
      const originId = existing?.id || makeId("org");
      const sessionId = existingSession?.id || previewSessionId;
      const bypass = Boolean(input.livePreviewBypass);

      const mappedRules: StudioRule[] = input.rules.map((rule) => ({
        id: rule.id || makeId("rule"),
        sessionId,
        name:
          rule.name?.trim() ||
          (rule.editedPreview ? `Changed to ${rule.editedPreview}` : "Saved Edit"),
        originalPreview: rule.originalPreview ?? null,
        editedPreview: rule.editedPreview ?? null,
        enabled: rule.enabled !== false,
        priority: typeof rule.priority === "number" ? rule.priority : 100,
        mode: rule.mode || "JSON_PATCH",
        matchType: rule.matchType || "GLOB",
        urlPattern: rule.urlPattern || `${normalized}/*`,
        httpMethod: rule.httpMethod || "GET",
        graphqlOperation: rule.graphqlOperation ?? null,
        statusCode: typeof rule.statusCode === "number" ? rule.statusCode : 200,
        responseHeaders: rule.responseHeaders ? redactSecrets(rule.responseHeaders) : null,
        inlinePayload:
          rule.inlinePayload !== undefined ? redactSecrets(rule.inlinePayload) : undefined,
        payloadRef: rule.payloadRef ?? null,
        latencyMs: typeof rule.latencyMs === "number" ? rule.latencyMs : 0,
        domSelector: rule.domSelector ?? null,
        domPatch: rule.domPatch ?? null,
        version: typeof rule.version === "number" ? rule.version : 1,
        updatedAt: rule.updatedAt || now,
        revisions: [],
      }));

      const syncedSession: StudioSession = {
        id: sessionId,
        originId,
        name: targetSessionName,
        description: existingSession?.description ?? "Synced from the Live Website Editor.",
        isEnabled: !bypass,
        livePreviewBypass: bypass,
        storageDriver: existingSession?.storageDriver || prefsRef.current.storageDriver,
        version: existingSession ? existingSession.version + 1 : 1,
        updatedAt: now,
        rules: mappedRules,
      };

      const preservedSessions = existing
        ? existing.sessions.filter((s) => s.id !== sessionId)
        : [];

      const updatedOrigin: StudioOrigin = {
        id: originId,
        origin: normalized,
        label: existing?.label || DEMO_ORIGIN_LABELS[hostname] || hostname,
        faviconUrl: existing?.faviconUrl ?? null,
        accentColor: existing?.accentColor || "#4F46E5",
        sessions: [syncedSession, ...preservedSessions],
        activeSessionId: sessionId,
        updatedAt: now,
        isSample: false,
        source: existing?.source === "extension" ? "extension" : "local",
      };

      const nextOrigins = [
        updatedOrigin,
        ...currentOrigins.filter((o) => normalizeOriginUrl(o.origin) !== normalized),
      ];
      originsRef.current = nextOrigins;
      setOrigins(nextOrigins);
      setHasCustomizedOrigins(true);

      if (typeof window !== "undefined") {
        const persisted: StudioPersistedState = {
          version: 1,
          theme: prefsRef.current.theme,
          storageDriver: prefsRef.current.storageDriver,
          advancedMode: prefsRef.current.advancedMode,
          extensionId: prefsRef.current.extensionId,
          origins: nextOrigins,
          hasCustomizedOrigins: true,
        };
        try {
          window.localStorage.setItem(STUDIO_STATE_KEY, JSON.stringify(persisted));
        } catch {
          // Ignore quota issues
        }
      }

      void extensionBridge.setSession(normalized, toSnapshot(updatedOrigin, syncedSession)).catch(() => {
        // Gracefully no-op when extension isn't connected
      });
    },
    []
  );

  const resetSampleData = useCallback(() => {
    setOrigins(createSampleOrigins());
    setHasCustomizedOrigins(false);
    showToast({ message: "Sample websites restored" });
  }, [showToast]);

  const saveSandboxField = useCallback(
    (key: SandboxFieldKey, value: string, locked: boolean) => {
      let prevEntry: SandboxFieldEdit | undefined;
      setSandboxEdits((prev) => {
        prevEntry = prev[key];
        return {
          ...prev,
          [key]: {
            ...prev[key],
            editedValue: value,
            locked,
            updatedAt: new Date().toISOString(),
          },
        };
      });
      setSandboxMode("edited");

      if (prevEntry) {
        const undoValue = prevEntry;
        showToast({
          message: `Saved ${SANDBOX_DEFAULTS[key].label}`,
          actionLabel: "Undo",
          onAction: () => {
            setSandboxEdits((curr) => ({ ...curr, [key]: undoValue }));
            dismissToast();
          },
        });
      }
    },
    [dismissToast, showToast]
  );

  const resetSandboxField = useCallback(
    (key: SandboxFieldKey) => {
      let prevEntry: SandboxFieldEdit | undefined;
      setSandboxEdits((prev) => {
        prevEntry = prev[key];
        return {
          ...prev,
          [key]: {
            ...prev[key],
            editedValue: SANDBOX_DEFAULTS[key].value,
            locked: false,
            updatedAt: new Date().toISOString(),
          },
        };
      });
      if (prevEntry) {
        const undoValue = prevEntry;
        showToast({
          message: `Reset ${SANDBOX_DEFAULTS[key].label} to original`,
          actionLabel: "Undo",
          onAction: () => {
            setSandboxEdits((curr) => ({ ...curr, [key]: undoValue }));
            dismissToast();
          },
        });
      }
    },
    [dismissToast, showToast]
  );

  const resetAllSandbox = useCallback(() => {
    const prevSnapshot = sandboxEdits;
    setSandboxEdits(createInitialSandboxEdits());
    showToast({
      message: "Sandbox reset to original values",
      actionLabel: "Undo",
      onAction: () => {
        setSandboxEdits(prevSnapshot);
        dismissToast();
      },
    });
  }, [dismissToast, sandboxEdits, showToast]);

  const activeSandboxEditCount = useMemo(
    () =>
      (Object.keys(sandboxEdits) as SandboxFieldKey[]).filter(
        (key) => sandboxEdits[key].editedValue !== sandboxEdits[key].originalValue
      ).length,
    [sandboxEdits]
  );

  const hasSampleOnly = useMemo(() => origins.length > 0 && origins.every((o) => o.isSample), [origins]);

  const value: StudioContextValue = {
    hydrated,
    theme,
    setTheme,
    toggleTheme,
    storageDriver,
    setStorageDriver,
    advancedMode,
    setAdvancedMode,
    extensionStatus,
    extensionVersion,
    extensionId,
    setExtensionId,
    recheckExtension,
    user,
    syncStatus,
    lastSyncedAt,
    login,
    register,
    logout,
    syncWithCloud,
    origins,
    hasSampleOnly,
    addOrigin,
    deleteOrigin,
    toggleOriginEnabled,
    setSessionBypass,
    switchSession,
    createSession,
    upsertRule,
    toggleRule,
    toggleRuleLock,
    deleteRule,
    rollbackRule,
    importSnapshot,
    importRulesBatch,
    syncOriginFromPreview,
    resetSampleData,
    sandboxEdits,
    sandboxMode,
    setSandboxMode,
    saveSandboxField,
    resetSandboxField,
    resetAllSandbox,
    activeSandboxEditCount,
    toast,
    showToast,
    dismissToast,
    installModalOpen,
    setInstallModalOpen,
  };

  return (
    <MotionConfig reducedMotion="user">
      <StudioContext.Provider value={value}>{children}</StudioContext.Provider>
    </MotionConfig>
  );
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error("useStudio must be used inside StudioProvider");
  }
  return ctx;
}
