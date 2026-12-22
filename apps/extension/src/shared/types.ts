import type {
  ActiveSessionSnapshot,
  AutoTraceEntry,
  AutoTraceMatch,
  SerializedOverrideRule,
  SharedSnapshotData,
  StorageDriver,
} from "@resplayer/shared";

declare const __RESPLAYER_DEFAULT_STUDIO_URL__: string | undefined;
declare const __RESPLAYER_DEFAULT_API_URL__: string | undefined;

export const EXT_STATE_KEY = "resplayer_ext_state_v1";
export const DEFAULT_STUDIO_URL = (
  typeof __RESPLAYER_DEFAULT_STUDIO_URL__ !== "undefined" && __RESPLAYER_DEFAULT_STUDIO_URL__
    ? __RESPLAYER_DEFAULT_STUDIO_URL__
    : "http://localhost:3000"
).replace(/\/+$/, "");
export const DEFAULT_API_URL = (
  typeof __RESPLAYER_DEFAULT_API_URL__ !== "undefined" && __RESPLAYER_DEFAULT_API_URL__
    ? __RESPLAYER_DEFAULT_API_URL__
    : "http://localhost:4000"
).replace(/\/+$/, "");

export const TO_MAIN_EVENT = "resplayer:to-main";
export const FROM_MAIN_EVENT = "resplayer:from-main";

export const STUDIO_REQUEST_TYPE = "RESPLAYER_STUDIO_REQUEST";
export const STUDIO_RESPONSE_TYPE = "RESPLAYER_STUDIO_RESPONSE";

export interface ExtensionOriginRecord {
  origin: string;
  label: string;
  faviconUrl?: string | null;
  activeSessionId: string;
  sessions: ActiveSessionSnapshot[];
  updatedAt: string;
}

export interface ExtensionSettings {
  studioUrl: string;
  apiUrl: string;
  theme: "light" | "dark";
  advancedMode: boolean;
  accessToken?: string | null;
  refreshToken?: string | null;
  userEmail?: string | null;
  lastSyncAt?: string | null;
  syncCursor?: string | null;
}

export interface ExtensionStoreState {
  origins: Record<string, ExtensionOriginRecord>;
  settings: ExtensionSettings;
}

export const DEFAULT_EXTENSION_SETTINGS: ExtensionSettings = {
  studioUrl: DEFAULT_STUDIO_URL,
  apiUrl: DEFAULT_API_URL,
  theme: "light",
  advancedMode: false,
  accessToken: null,
  refreshToken: null,
  userEmail: null,
  lastSyncAt: null,
  syncCursor: null,
};

export function createDefaultSession(origin: string, name = "My View"): ActiveSessionSnapshot {
  const slug = origin.replace(/[^a-z0-9]/gi, "").slice(0, 12) || "site";
  return {
    enabled: true,
    livePreviewBypass: false,
    sessionId: `session_${slug}_${Date.now().toString(36)}`,
    sessionName: name,
    origin,
    storageDriver: "LOCAL_STORAGE",
    version: 1,
    updatedAt: new Date().toISOString(),
    rules: [],
  };
}

export function deriveFriendlySiteLabel(origin: string): string {
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.replace(/^www\./i, "");
    if (!host) return origin;
    if (host === "localhost" || host === "127.0.0.1") {
      return parsed.port ? `localhost:${parsed.port}` : host;
    }
    const base = host.split(".")[0] ?? host;
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return origin;
  }
}

export function countActiveEdits(session: ActiveSessionSnapshot | null | undefined): number {
  if (!session || !session.enabled || session.livePreviewBypass) {
    return 0;
  }
  return session.rules.filter((r) => r.enabled && r.mode !== "PASS_THROUGH").length;
}

export function countEnabledRules(session: ActiveSessionSnapshot | null | undefined): number {
  if (!session) return 0;
  return session.rules.filter((r) => r.enabled && r.mode !== "PASS_THROUGH").length;
}

export type MainHookRequestType =
  | "FIND_VALUE"
  | "GET_RECENT_TRACES"
  | "UPDATE_SESSION"
  | "CLEAR_TRACES"
  | "PING_HOOK";

export interface MainHookRequestEnvelope {
  requestId: string;
  type: MainHookRequestType;
  payload?: unknown;
}

export interface MainHookResponseEnvelope {
  requestId: string;
  type: MainHookRequestType;
  ok: boolean;
  payload?: unknown;
  error?: string;
}

export type BackgroundAction =
  | "PING"
  | "GET_ALL_STATE"
  | "GET_ORIGIN_STATE"
  | "SAVE_SESSION"
  | "DELETE_ORIGIN"
  | "TOGGLE_BYPASS"
  | "UPSERT_RULE"
  | "DELETE_RULE"
  | "TOGGLE_RULE"
  | "CREATE_VIEW"
  | "SWITCH_VIEW"
  | "DELETE_VIEW"
  | "SET_STORAGE_DRIVER"
  | "IMPORT_SNAPSHOT"
  | "SAVE_SETTINGS"
  | "SYNC_CLOUD"
  | "OPEN_STUDIO"
  | "OPEN_SIDEPANEL"
  | "TOGGLE_EDIT_MODE"
  | "GET_RECENT_TRACES"
  | "CREATE_SHARE_LINK"
  | "CAPTURE_PAGE_SNAPSHOT";

export interface BackgroundRequest<T = unknown> {
  action: BackgroundAction;
  payload?: T;
}

export interface BackgroundResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface OriginStatePayload {
  origin: string;
  originRecord: ExtensionOriginRecord | null;
  activeSession: ActiveSessionSnapshot | null;
  settings: ExtensionSettings;
}

export interface SaveSessionPayload {
  origin: string;
  session: ActiveSessionSnapshot;
  label?: string;
  faviconUrl?: string | null;
}

export interface ToggleBypassPayload {
  origin: string;
  livePreviewBypass: boolean;
}

export interface UpsertRulePayload {
  origin: string;
  rule: SerializedOverrideRule;
}

export interface DeleteRulePayload {
  origin: string;
  ruleId: string;
}

export interface ToggleRulePayload {
  origin: string;
  ruleId: string;
  enabled: boolean;
}

export interface CreateViewPayload {
  origin: string;
  name: string;
}

export interface SwitchViewPayload {
  origin: string;
  sessionId: string;
}

export interface DeleteViewPayload {
  origin: string;
  sessionId: string;
}

export interface SetStorageDriverPayload {
  origin: string;
  storageDriver: StorageDriver;
}

export interface ImportSnapshotPayload {
  snapshot: SharedSnapshotData;
  origin?: string;
}

export interface OpenStudioPayload {
  origin?: string;
  sessionId?: string;
  path?: string;
}

export interface RecentTracesData {
  traces: AutoTraceEntry[];
}

export interface FindValueData {
  matches: AutoTraceMatch[];
}

export interface CloudSyncResult {
  syncedAt: string;
  appliedSessions: number;
  appliedRules: number;
  conflicts: number;
  message: string;
}

export interface CreateShareLinkActionPayload {
  origin?: string;
  pageUrl?: string;
  includeSnapshot?: boolean;
  capturedHtml?: string;
}

export interface ShareLinkActionResult {
  shareUrl: string;
  whatsappUrl: string;
  mode: "hosted" | "encoded";
  hasCapturedHtml: boolean;
  shareToken?: string;
  expiresAt?: string;
}

export function isAllowedStudioOrigin(origin: string): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
      parsed.port === "3000"
    ) {
      return true;
    }
    if (parsed.protocol === "https:" && parsed.hostname.endsWith(".github.io")) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
