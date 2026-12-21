import {
  redactSecrets,
  type ActiveSessionSnapshot,
  type DomPatchConfig,
  type MatchType,
  type OverrideMode,
  type SerializedOverrideRule,
  type StorageDriver,
  type SyncRuleChange,
  type SyncSessionChange,
} from "@resplayer/shared";
import { createDefaultSession, DEFAULT_API_URL, deriveFriendlySiteLabel } from "./types";

export const CLOUD_AUTH_STORAGE_PREFIX = "__resplayer_cloud_auth__:";

export interface StoredCloudAuth {
  apiUrl: string;
  email: string;
  accessToken: string;
  refreshToken?: string | null;
  lastSyncAt?: string | null;
}

export interface CloudSyncInput {
  apiUrl?: string;
  email?: string;
  password?: string;
  targetOrigin: string;
  localSession: ActiveSessionSnapshot | null;
  localSessions: ActiveSessionSnapshot[];
  existingAuth: StoredCloudAuth | null;
  deviceName?: string;
}

export interface CloudSyncOutcome {
  ok: boolean;
  message: string;
  syncedEmail?: string;
  auth?: StoredCloudAuth | null;
  activeSession?: ActiveSessionSnapshot | null;
  sessions?: ActiveSessionSnapshot[];
}

interface RemoteRuleRow {
  id: string;
  sessionId: string;
  name: string;
  originalPreview?: string | null;
  editedPreview?: string | null;
  enabled: boolean;
  priority: number;
  mode: OverrideMode;
  matchType: MatchType;
  urlPattern: string;
  httpMethod: string;
  graphqlOperation?: string | null;
  statusCode: number;
  responseHeaders?: Record<string, string> | null;
  payload?: unknown;
  latencyMs?: number;
  domSelector?: string | null;
  domPatch?: DomPatchConfig | null;
  version: number;
  updatedAt?: string;
}

interface RemoteSessionRow {
  id: string;
  originId?: string;
  name: string;
  isEnabled: boolean;
  livePreviewBypass: boolean;
  storageDriver?: StorageDriver;
  version: number;
  updatedAt?: string;
  rules?: RemoteRuleRow[];
}

interface RemoteOriginRow {
  id: string;
  origin: string;
  label?: string | null;
}

function normalizeApiUrl(raw?: string | null): string {
  const candidate = (raw ?? "").trim() || DEFAULT_API_URL;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return DEFAULT_API_URL;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return DEFAULT_API_URL;
  }
}

export function getCloudAuthStorageKey(targetOrigin: string): string {
  return `${CLOUD_AUTH_STORAGE_PREFIX}${targetOrigin}`;
}

export function readStoredCloudAuth(targetOrigin: string): StoredCloudAuth | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(getCloudAuthStorageKey(targetOrigin));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredCloudAuth>;
    if (
      typeof parsed.accessToken !== "string" ||
      !parsed.accessToken ||
      typeof parsed.email !== "string"
    ) {
      return null;
    }
    return {
      apiUrl: normalizeApiUrl(parsed.apiUrl),
      email: parsed.email,
      accessToken: parsed.accessToken,
      refreshToken: typeof parsed.refreshToken === "string" ? parsed.refreshToken : null,
      lastSyncAt: typeof parsed.lastSyncAt === "string" ? parsed.lastSyncAt : null,
    };
  } catch {
    return null;
  }
}

export function writeStoredCloudAuth(targetOrigin: string, auth: StoredCloudAuth | null): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const key = getCloudAuthStorageKey(targetOrigin);
    if (!auth) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(auth));
    }
  } catch {
    // Ignore storage access or quota failures
  }
}

function mapRemoteRuleToLocal(row: RemoteRuleRow): SerializedOverrideRule {
  return {
    id: row.id,
    sessionId: row.sessionId,
    name: row.name,
    originalPreview: row.originalPreview ?? null,
    editedPreview: row.editedPreview ?? null,
    enabled: Boolean(row.enabled),
    priority: typeof row.priority === "number" ? row.priority : 100,
    mode: row.mode,
    matchType: row.matchType,
    urlPattern: row.urlPattern,
    httpMethod: row.httpMethod,
    graphqlOperation: row.graphqlOperation ?? null,
    statusCode: typeof row.statusCode === "number" ? row.statusCode : 200,
    responseHeaders: row.responseHeaders ?? null,
    inlinePayload: row.payload,
    latencyMs: typeof row.latencyMs === "number" ? row.latencyMs : 0,
    domSelector: row.domSelector ?? null,
    domPatch: row.domPatch ?? null,
    version: typeof row.version === "number" && row.version >= 1 ? row.version : 1,
    updatedAt: row.updatedAt,
  };
}

function mapRemoteSessionToSnapshot(
  row: RemoteSessionRow,
  targetOrigin: string,
  rules: RemoteRuleRow[]
): ActiveSessionSnapshot {
  return {
    enabled: row.isEnabled !== false,
    livePreviewBypass: Boolean(row.livePreviewBypass),
    sessionId: row.id,
    sessionName: row.name || "My View",
    origin: targetOrigin,
    storageDriver: row.storageDriver ?? "LOCAL_STORAGE",
    version: typeof row.version === "number" && row.version >= 1 ? row.version : 1,
    updatedAt: row.updatedAt ?? new Date().toISOString(),
    rules: rules.map(mapRemoteRuleToLocal),
  };
}

function toSafeRuleChange(rule: SerializedOverrideRule, sessionId: string): SyncRuleChange {
  return {
    id: rule.id,
    sessionId,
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
    responseHeaders: rule.responseHeaders ? redactSecrets(rule.responseHeaders) : null,
    payload: rule.inlinePayload !== undefined ? redactSecrets(rule.inlinePayload) : undefined,
    latencyMs: rule.latencyMs ?? 0,
    domSelector: rule.domSelector ?? null,
    domPatch: rule.domPatch ?? null,
    version: rule.version ?? 1,
  };
}

function ruleDiffers(local: SerializedOverrideRule, remote: RemoteRuleRow): boolean {
  if (local.enabled !== Boolean(remote.enabled)) return true;
  if (local.name !== remote.name) return true;
  if ((local.editedPreview ?? null) !== (remote.editedPreview ?? null)) return true;
  if ((local.originalPreview ?? null) !== (remote.originalPreview ?? null)) return true;
  if (local.urlPattern !== remote.urlPattern) return true;
  if (local.mode !== remote.mode) return true;
  const localPayload = JSON.stringify(
    local.inlinePayload !== undefined ? redactSecrets(local.inlinePayload) : null
  );
  const remotePayload = JSON.stringify(remote.payload !== undefined ? remote.payload : null);
  return localPayload !== remotePayload;
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { message?: string } | string };
    if (typeof data?.error === "string") return data.error;
    if (typeof data?.error?.message === "string") return data.error.message;
  } catch {
    // Ignore parse error
  }
  return `${fallback} (${res.status})`;
}

/**
 * Performs 1-tap Cloud Sync against RespLayer API:
 * - Optional login via `POST /api/v1/auth/login`
 * - Finds or creates the origin via `GET/POST /api/v1/origins`
 * - Pulls remote sessions/rules and pushes local edits (always redacting secrets via `redactSecrets()`)
 * - Merges updated sessions/rules back so desktop/Studio edits appear live on this device
 */
export async function syncOriginWithCloud(input: CloudSyncInput): Promise<CloudSyncOutcome> {
  const apiUrl = normalizeApiUrl(input.apiUrl ?? input.existingAuth?.apiUrl);
  let auth: StoredCloudAuth | null = input.existingAuth
    ? { ...input.existingAuth, apiUrl }
    : null;

  try {
    if (input.email?.trim() && input.password) {
      const loginRes = await fetch(`${apiUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: input.email.trim(),
          password: input.password,
          deviceName: input.deviceName ?? "RespLayer In-Page HUD",
        }),
      });
      if (!loginRes.ok) {
        return {
          ok: false,
          message: await readErrorMessage(loginRes, "Sign-in failed"),
        };
      }
      const loginData = (await loginRes.json()) as {
        accessToken?: string;
        refreshToken?: string;
        user?: { email?: string };
      };
      if (!loginData.accessToken) {
        return { ok: false, message: "Sign-in response did not include an access token." };
      }
      auth = {
        apiUrl,
        email: loginData.user?.email ?? input.email.trim(),
        accessToken: loginData.accessToken,
        refreshToken: loginData.refreshToken ?? null,
        lastSyncAt: null,
      };
    }

    if (!auth?.accessToken) {
      return { ok: false, message: "Enter your email and password to connect." };
    }

    const activeAuth: StoredCloudAuth = auth;

    const authedFetch = async (path: string, init?: RequestInit): Promise<Response> => {
      const makeHeaders = (token: string): Headers => {
        const headers = new Headers(init?.headers);
        headers.set("Authorization", `Bearer ${token}`);
        if (init?.body && !headers.has("Content-Type")) {
          headers.set("Content-Type", "application/json");
        }
        return headers;
      };

      const first = await fetch(`${apiUrl}${path}`, {
        ...init,
        headers: makeHeaders(activeAuth.accessToken),
      });

      if (first.status === 401 && activeAuth.refreshToken) {
        const refreshRes = await fetch(`${apiUrl}/api/v1/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: activeAuth.refreshToken }),
        });
        if (refreshRes.ok) {
          const refreshed = (await refreshRes.json()) as {
            accessToken?: string;
            refreshToken?: string;
          };
          if (refreshed.accessToken) {
            activeAuth.accessToken = refreshed.accessToken;
            if (refreshed.refreshToken) {
              activeAuth.refreshToken = refreshed.refreshToken;
            }
            return fetch(`${apiUrl}${path}`, {
              ...init,
              headers: makeHeaders(activeAuth.accessToken),
            });
          }
        }
      }

      return first;
    };

    // 1. Find or create targetOrigin
    const originsRes = await authedFetch("/api/v1/origins");
    if (!originsRes.ok) {
      return {
        ok: false,
        message: await readErrorMessage(originsRes, "Could not load synced sites"),
        auth: originsRes.status === 401 ? null : activeAuth,
      };
    }
    const originsData = (await originsRes.json()) as { origins?: RemoteOriginRow[] };
    const normalizedTarget = new URL(input.targetOrigin).origin;
    let remoteOrigin = (originsData.origins ?? []).find((o) => {
      try {
        return new URL(o.origin).origin === normalizedTarget;
      } catch {
        return o.origin === normalizedTarget;
      }
    });

    if (!remoteOrigin) {
      const createRes = await authedFetch("/api/v1/origins", {
        method: "POST",
        body: JSON.stringify({
          origin: normalizedTarget,
          label: deriveFriendlySiteLabel(normalizedTarget),
        }),
      });
      if (!createRes.ok) {
        return {
          ok: false,
          message: await readErrorMessage(createRes, "Could not register this website for sync"),
          auth: activeAuth,
        };
      }
      const createdData = (await createRes.json()) as { origin: RemoteOriginRow };
      remoteOrigin = createdData.origin;
    }

    // 2. Pull remote sessions & rules for this origin
    const sessionsRes = await authedFetch(`/api/v1/origins/${remoteOrigin.id}/sessions`);
    if (!sessionsRes.ok) {
      return {
        ok: false,
        message: await readErrorMessage(sessionsRes, "Could not pull saved views"),
        auth: activeAuth,
      };
    }
    const sessionsData = (await sessionsRes.json()) as { sessions?: RemoteSessionRow[] };
    const remoteSessions = sessionsData.sessions ?? [];

    const remoteSessionById = new Map<string, RemoteSessionRow>();
    const remoteSessionByName = new Map<string, RemoteSessionRow>();
    const remoteRuleById = new Map<string, RemoteRuleRow>();

    for (const s of remoteSessions) {
      remoteSessionById.set(s.id, s);
      if (s.name) {
        remoteSessionByName.set(s.name.trim().toLowerCase(), s);
      }
      for (const r of s.rules ?? []) {
        remoteRuleById.set(r.id, r);
      }
    }

    // 3. Prepare local changes to push (strictly redacted)
    const localList =
      input.localSessions.length > 0
        ? input.localSessions
        : input.localSession
          ? [input.localSession]
          : [];

    const sessionsToPush: SyncSessionChange[] = [];
    const rulesToPush: SyncRuleChange[] = [];
    const pushedSessionIds = new Set<string>();

    for (const local of localList) {
      const hasRules = local.rules.length > 0;
      const byId = remoteSessionById.get(local.sessionId);
      const byName = remoteSessionByName.get((local.sessionName || "My View").trim().toLowerCase());
      const targetRemote = byId ?? byName ?? null;
      const targetSessionId = targetRemote ? targetRemote.id : local.sessionId;

      if (!targetRemote && hasRules && !pushedSessionIds.has(local.sessionId)) {
        sessionsToPush.push({
          id: local.sessionId,
          originId: remoteOrigin.id,
          name: local.sessionName || "My View",
          description: null,
          isEnabled: local.enabled,
          livePreviewBypass: local.livePreviewBypass,
          storageDriver: local.storageDriver ?? "LOCAL_STORAGE",
          version: 0,
        });
        pushedSessionIds.add(local.sessionId);
      }

      for (const rule of local.rules) {
        const remoteRule = remoteRuleById.get(rule.id);
        if (!remoteRule) {
          rulesToPush.push(toSafeRuleChange(rule, targetSessionId));
        } else if (
          ruleDiffers(rule, remoteRule) &&
          (rule.version ?? 1) >= (remoteRule.version ?? 1)
        ) {
          rulesToPush.push({
            ...toSafeRuleChange(rule, remoteRule.sessionId),
            version: remoteRule.version,
          });
        }
      }
    }

    let finalSessions: RemoteSessionRow[] = remoteSessions;
    let finalRulesBySession = new Map<string, RemoteRuleRow[]>();
    for (const s of remoteSessions) {
      finalRulesBySession.set(s.id, [...(s.rules ?? [])]);
    }

    let conflictCount = 0;
    if (sessionsToPush.length > 0 || rulesToPush.length > 0) {
      const deltaRes = await authedFetch("/api/v1/sync/delta", {
        method: "POST",
        body: JSON.stringify({
          cursor: null,
          sessions: sessionsToPush,
          rules: rulesToPush,
        }),
      });

      if (deltaRes.ok || deltaRes.status === 409) {
        const deltaData = (await deltaRes.json()) as {
          serverSessions?: RemoteSessionRow[];
          serverRules?: RemoteRuleRow[];
          conflicts?: unknown[];
        };
        conflictCount = deltaData.conflicts?.length ?? 0;

        // Filter server state strictly to this origin so rules from other sites never leak in
        const originSessions = (deltaData.serverSessions ?? []).filter(
          (s) => !s.originId || s.originId === remoteOrigin!.id
        );
        if (originSessions.length > 0) {
          const originSessionIds = new Set(originSessions.map((s) => s.id));
          finalSessions = originSessions;
          finalRulesBySession = new Map<string, RemoteRuleRow[]>();
          for (const s of originSessions) {
            finalRulesBySession.set(s.id, []);
          }
          for (const r of deltaData.serverRules ?? []) {
            if (originSessionIds.has(r.sessionId)) {
              const bucket = finalRulesBySession.get(r.sessionId) ?? [];
              bucket.push(r);
              finalRulesBySession.set(r.sessionId, bucket);
            }
          }
        }
      } else {
        return {
          ok: false,
          message: await readErrorMessage(deltaRes, "Could not push local edits"),
          auth: activeAuth,
        };
      }
    }

    const snapshots: ActiveSessionSnapshot[] = finalSessions.map((s) =>
      mapRemoteSessionToSnapshot(s, normalizedTarget, finalRulesBySession.get(s.id) ?? [])
    );

    const activeSnapshot =
      (input.localSession
        ? snapshots.find((s) => s.sessionId === input.localSession!.sessionId) ??
          snapshots.find(
            (s) =>
              (s.sessionName ?? "").trim().toLowerCase() ===
              (input.localSession!.sessionName ?? "").trim().toLowerCase()
          )
        : undefined) ??
      snapshots[0] ??
      input.localSession ??
      createDefaultSession(normalizedTarget);

    const totalRules = snapshots.reduce((sum, s) => sum + s.rules.length, 0);
    activeAuth.lastSyncAt = new Date().toISOString();

    return {
      ok: true,
      syncedEmail: activeAuth.email,
      auth: activeAuth,
      sessions: snapshots.length > 0 ? snapshots : [activeSnapshot],
      activeSession: activeSnapshot,
      message:
        conflictCount > 0
          ? `Synced (${totalRules} edits · ${conflictCount} resolved from cloud).`
          : totalRules === 0
            ? "Connected & up to date."
            : totalRules === 1
              ? "Synced 1 edit across devices."
              : `Synced ${totalRules} edits across devices.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not reach RespLayer Cloud API.",
      auth,
    };
  }
}
