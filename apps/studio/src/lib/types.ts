import type {
  DomPatchConfig,
  MatchType,
  OverrideMode,
  SerializedOverrideRule,
  StorageDriver,
} from "@resplayer/shared";

export type ThemeMode = "light" | "dark";

export type ExtensionStatus = "checking" | "connected" | "disconnected";

export type SyncStatus = "idle" | "syncing" | "synced" | "error";

export interface StudioRevision {
  id: string;
  ruleId: string;
  versionNumber: number;
  snapshotPayload: {
    name?: string;
    originalPreview?: string | null;
    editedPreview?: string | null;
    mode?: OverrideMode;
    matchType?: MatchType;
    urlPattern?: string;
    httpMethod?: string;
    graphqlOperation?: string | null;
    statusCode?: number;
    responseHeaders?: Record<string, string> | null;
    payload?: unknown;
    latencyMs?: number;
    domSelector?: string | null;
    domPatch?: DomPatchConfig | null;
  };
  changeNote?: string | null;
  createdAt: string;
}

export interface StudioRule extends SerializedOverrideRule {
  revisions?: StudioRevision[];
  cloudId?: string;
}

export interface StudioSession {
  id: string;
  originId: string;
  name: string;
  description?: string | null;
  isEnabled: boolean;
  livePreviewBypass: boolean;
  storageDriver: StorageDriver;
  version: number;
  updatedAt: string;
  rules: StudioRule[];
  isSample?: boolean;
}

export interface StudioOrigin {
  id: string;
  origin: string;
  label: string;
  faviconUrl?: string | null;
  accentColor?: string;
  sessions: StudioSession[];
  activeSessionId: string;
  updatedAt: string;
  isSample?: boolean;
  source?: "sample" | "local" | "extension" | "cloud";
}

export interface StudioUser {
  id: string;
  email: string;
  displayName?: string | null;
  avatarUrl?: string | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface ToastItem {
  id: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

export type SandboxFieldKey = "revenue" | "status" | "orders";

export interface SandboxFieldEdit {
  key: SandboxFieldKey;
  label: string;
  originalValue: string;
  editedValue: string;
  locked: boolean;
  updatedAt: string;
}

export interface DemoStorefrontItem {
  id: string;
  name: string;
  price: string;
  priceCents?: number;
  inStock?: boolean;
  category?: string;
  stock?: string;
  orders?: number;
}

export interface DemoStorefrontData {
  storeName: string;
  updatedAt?: string;
  metrics: {
    revenue: string;
    revenueCents: number;
    orders: number;
    status: string;
  };
  items: DemoStorefrontItem[];
}

export interface DemoPrivateDashboardData {
  account: {
    name: string;
    plan: string;
    status: string;
  };
  metrics: {
    balance: string;
    balanceCents: number;
    monthlySpend: string;
    seats: number;
  };
  billing: {
    nextInvoiceDate: string;
    cardLast4: string;
    billingEmail: string;
  };
}

export interface StudioPersistedState {
  version: 1;
  theme: ThemeMode;
  storageDriver: StorageDriver;
  advancedMode: boolean;
  extensionId: string;
  origins: StudioOrigin[];
  hasCustomizedOrigins: boolean;
}

export interface SharePayloadEnvelope {
  v: 1;
  title: string;
  origin?: string;
  originLabel?: string | null;
  createdAt: string;
  frozenRules: SerializedOverrideRule[];
}

export function extractOriginHostname(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withProtocol).hostname.replace(/^www\./, "");
  } catch {
    return trimmed.replace(/^https?:\/\//i, "").split("/")[0] || trimmed;
  }
}

export function normalizeOriginUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withProtocol).origin;
  } catch {
    return trimmed;
  }
}

export function getMonogram(label: string): string {
  const cleaned = label.trim().replace(/^https?:\/\//i, "");
  if (!cleaned) return "R";
  const parts = cleaned.split(/[\s.-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}
