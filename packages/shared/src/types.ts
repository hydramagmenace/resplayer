export const WorkspaceRole = {
  OWNER: "OWNER",
  EDITOR: "EDITOR",
  VIEWER: "VIEWER",
} as const;
export type WorkspaceRole = (typeof WorkspaceRole)[keyof typeof WorkspaceRole];

export const StorageDriver = {
  LOCAL_STORAGE: "LOCAL_STORAGE",
  INDEXED_DB: "INDEXED_DB",
  SESSION_STORAGE: "SESSION_STORAGE",
} as const;
export type StorageDriver = (typeof StorageDriver)[keyof typeof StorageDriver];

export const MatchType = {
  EXACT: "EXACT",
  GLOB: "GLOB",
  REGEX: "REGEX",
  GRAPHQL_OPERATION: "GRAPHQL_OPERATION",
} as const;
export type MatchType = (typeof MatchType)[keyof typeof MatchType];

export const OverrideMode = {
  FULL_REPLACE: "FULL_REPLACE",
  JSON_PATCH: "JSON_PATCH",
  DOM_PATCH: "DOM_PATCH",
  PASS_THROUGH: "PASS_THROUGH",
} as const;
export type OverrideMode = (typeof OverrideMode)[keyof typeof OverrideMode];

export interface DomPatchConfig {
  selector: string;
  action: "replaceText" | "setText" | "hide" | "show" | "setAttribute";
  text?: string;
  originalText?: string;
  attribute?: string;
  attributeValue?: string;
  matchAll?: boolean;
  matchOriginalText?: boolean;
  pagePath?: string;
  fallbackTextAnchor?: boolean;
}

export interface JsonPathEdit {
  path: string;
  value: unknown;
  originalPreview?: string;
  editedPreview?: string;
  domSelector?: string;
}

export interface JsonPathPatchEnvelope {
  __resplayerPatch: "paths";
  edits: JsonPathEdit[];
}

export interface SerializedOverrideRule {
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
  inlinePayload?: unknown;
  payloadRef?: string | null;
  latencyMs?: number;
  domSelector?: string | null;
  domPatch?: DomPatchConfig | null;
  version: number;
  updatedAt?: string;
}

export interface ActiveSessionSnapshot {
  enabled: boolean;
  livePreviewBypass: boolean;
  sessionId: string;
  sessionName?: string;
  origin?: string;
  storageDriver?: StorageDriver;
  version?: number;
  updatedAt?: string;
  rules: SerializedOverrideRule[];
}

export interface AutoTraceEntry {
  id: string;
  url: string;
  method: string;
  status: number;
  timestamp: number;
  graphqlOperation?: string | null;
  body: unknown;
}

export type AutoTraceMatchKind = "exact" | "currency" | "numeric" | "substring";

export interface AutoTraceMatch {
  entry: AutoTraceEntry;
  jsonPath: string;
  matchedValue: unknown;
  matchKind: AutoTraceMatchKind;
  confidence: number;
  suggestedPattern: string;
}

export interface SyncSessionChange {
  id?: string;
  originId: string;
  name: string;
  description?: string | null;
  isEnabled: boolean;
  livePreviewBypass: boolean;
  storageDriver: StorageDriver;
  version: number;
  deleted?: boolean;
}

export interface SyncRuleChange {
  id?: string;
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
  deleted?: boolean;
}

export interface SyncDeltaRequest {
  cursor?: string | null;
  sessions?: SyncSessionChange[];
  rules?: SyncRuleChange[];
}

export interface SyncConflict {
  entity: "session" | "rule";
  id: string;
  clientVersion: number;
  serverVersion: number;
  serverRecord: Record<string, unknown>;
}

export interface SyncDeltaResponse {
  cursor: string;
  appliedSessions: Array<Record<string, unknown>>;
  appliedRules: Array<Record<string, unknown>>;
  serverSessions: Array<Record<string, unknown>>;
  serverRules: Array<Record<string, unknown>>;
  conflicts: SyncConflict[];
}

export interface SharedSnapshotData {
  id: string;
  shareToken: string;
  title: string;
  origin?: string;
  originLabel?: string | null;
  frozenRules: SerializedOverrideRule[];
  expiresAt?: string | null;
  createdAt: string;
}

export type ExtensionBridgeMessage =
  | { type: "RESPLAYER_PING" }
  | { type: "RESPLAYER_PONG"; version: string; extensionId?: string }
  | { type: "RESPLAYER_GET_STATE"; origin?: string }
  | { type: "RESPLAYER_STATE_UPDATE"; origin: string; snapshot: ActiveSessionSnapshot | null }
  | { type: "RESPLAYER_SET_SESSION"; origin: string; snapshot: ActiveSessionSnapshot }
  | { type: "RESPLAYER_TOGGLE_BYPASS"; origin: string; livePreviewBypass: boolean }
  | { type: "RESPLAYER_TOGGLE_RULE"; origin: string; ruleId: string; enabled: boolean }
  | { type: "RESPLAYER_UPSERT_RULE"; origin: string; rule: SerializedOverrideRule }
  | { type: "RESPLAYER_DELETE_RULE"; origin: string; ruleId: string }
  | { type: "RESPLAYER_CLEAR_SESSION"; origin: string }
  | { type: "RESPLAYER_IMPORT_SNAPSHOT"; snapshot: SharedSnapshotData }
  | { type: "RESPLAYER_LIST_ORIGINS" }
  | { type: "RESPLAYER_ORIGINS_RESULT"; origins: Array<{ origin: string; snapshot: ActiveSessionSnapshot }> }
  | { type: "RESPLAYER_AUTOTRACE_FIND"; clickedText: string }
  | { type: "RESPLAYER_AUTOTRACE_RESULT"; matches: AutoTraceMatch[] }
  | { type: "RESPLAYER_AUTOTRACE_RECORD"; entry: AutoTraceEntry }
  | { type: "RESPLAYER_TOGGLE_EDIT_MODE"; active: boolean }
  | { type: "RESPLAYER_OPEN_STUDIO"; origin?: string; sessionId?: string };

/**
 * Plain-English vocabulary mapping (Section 7.2).
 * Technical terms are strictly reserved for optional Advanced Mode.
 */
export const VOCABULARY = {
  session: "Saved View",
  sessions: "Saved Views",
  rule: "Edit",
  rules: "Edits",
  activeMode: "My Edits",
  livePreviewBypass: "Show Original",
  FULL_REPLACE: "Lock My Edit",
  JSON_PATCH: "Keep site live, swap only my edits",
  DOM_PATCH: "Visual page edit",
  PASS_THROUGH: "Show Original",
  LOCAL_STORAGE: "Saved on this browser",
  INDEXED_DB: "Saved on this browser",
  SESSION_STORAGE: "Temporary (clears when tab closes)",
  revision: "History / Undo",
  sharedSnapshot: "Share a Copy",
  editPageCta: "Edit Page",
  resetToOriginal: "Reset to Original",
  lockTooltip: "Keep even if this website updates",
  advancedModeLabel: "Enable Advanced Developer Mode",
} as const;
