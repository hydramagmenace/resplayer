import {
  redactSecrets,
  type MatchType,
  type OverrideMode,
  type SerializedOverrideRule,
  type SharedSnapshotData,
  type StorageDriver,
  type SyncDeltaRequest,
  type SyncDeltaResponse,
} from "@resplayer/shared";
import { FALLBACK_DEMO_PRIVATE_DASHBOARD, FALLBACK_DEMO_STOREFRONT } from "./seed";
import type {
  AuthTokens,
  DemoPrivateDashboardData,
  DemoStorefrontData,
  StudioUser,
} from "./types";

const TOKEN_STORAGE_KEY = "resplayer_studio_auth_v1";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/+$/, "");
}

export function getBasePath(): string {
  return (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");
}

export interface ApiOriginRecord {
  id: string;
  workspaceId: string;
  origin: string;
  label?: string | null;
  faviconUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  sessions?: ApiSessionRecord[];
}

export interface ApiSessionRecord {
  id: string;
  originId: string;
  name: string;
  description?: string | null;
  isEnabled: boolean;
  livePreviewBypass: boolean;
  storageDriver: StorageDriver;
  version: number;
  createdAt: string;
  updatedAt: string;
  rules?: ApiRuleRecord[];
}

export interface ApiRevisionRecord {
  id: string;
  ruleId: string;
  versionNumber: number;
  snapshotPayload: Record<string, unknown>;
  changeNote?: string | null;
  createdAt: string;
}

export interface ApiRuleRecord {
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
  domPatch?: unknown;
  version: number;
  createdAt: string;
  updatedAt: string;
  revisions?: ApiRevisionRecord[];
}

export interface PublicShareMeta {
  targetUrl?: string;
  targetOrigin?: string;
  sessionName?: string;
  rules?: Array<Partial<SerializedOverrideRule>>;
  hasCapturedHtml?: boolean;
}

export interface PublicSnapshotDetail extends SharedSnapshotData {
  shareMeta?: PublicShareMeta;
}

export interface CreatePublicSnapshotInput {
  title?: string;
  targetUrl: string;
  targetOrigin?: string;
  sessionName?: string;
  rules: SerializedOverrideRule[];
  capturedHtml?: string;
}

export interface CreatePublicSnapshotResponse {
  shareToken: string;
  expiresAt: string;
  hasCapturedHtml: boolean;
}

export interface AuthResponse {
  user: StudioUser;
  accessToken: string;
  refreshToken: string;
}

export interface DemoStorefrontResult {
  data: DemoStorefrontData;
  source: "server" | "override" | "fallback";
  overrideHeader: string | null;
}

export interface DemoPrivateDashboardResult {
  data: DemoPrivateDashboardData;
  source: "server" | "override" | "fallback";
  overrideHeader: string | null;
}

export interface DemoLoginResult {
  token: string;
  user: { name: string; email: string };
  source: "server" | "fallback";
}

class StudioApiClient {
  private tokens: AuthTokens | null = null;
  private refreshPromise: Promise<AuthTokens | null> | null = null;

  constructor() {
    this.hydrateTokens();
  }

  private hydrateTokens(): void {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<AuthTokens>;
      if (parsed.accessToken && parsed.refreshToken) {
        this.tokens = {
          accessToken: parsed.accessToken,
          refreshToken: parsed.refreshToken,
        };
      }
    } catch {
      this.tokens = null;
    }
  }

  getTokens(): AuthTokens | null {
    if (!this.tokens && typeof window !== "undefined") {
      this.hydrateTokens();
    }
    return this.tokens;
  }

  setTokens(next: AuthTokens | null): void {
    this.tokens = next;
    if (typeof window === "undefined") return;
    try {
      if (next) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    options: { auth?: boolean; retryOn401?: boolean } = {}
  ): Promise<T> {
    const { auth = true, retryOn401 = true } = options;
    const headers = new Headers(init.headers);
    if (!headers.has("Content-Type") && init.body) {
      headers.set("Content-Type", "application/json");
    }

    const activeTokens = this.getTokens();
    if (auth && activeTokens?.accessToken) {
      headers.set("Authorization", `Bearer ${activeTokens.accessToken}`);
    }

    const res = await fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });

    if (res.status === 401 && auth && retryOn401 && activeTokens?.refreshToken) {
      const refreshed = await this.rotateRefreshToken();
      if (refreshed?.accessToken) {
        headers.set("Authorization", `Bearer ${refreshed.accessToken}`);
        return this.request<T>(path, { ...init, headers }, { auth: true, retryOn401: false });
      }
    }

    if (res.status === 204) {
      return undefined as T;
    }

    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }

    if (!res.ok) {
      const errObj = body as { error?: { code?: string; message?: string; details?: unknown } } | null;
      throw new ApiError(
        res.status,
        errObj?.error?.code || "REQUEST_FAILED",
        errObj?.error?.message || `Could not complete request (${res.status}).`,
        errObj?.error?.details
      );
    }

    return body as T;
  }

  private async rotateRefreshToken(): Promise<AuthTokens | null> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    const current = this.getTokens();
    if (!current?.refreshToken) return null;

    this.refreshPromise = (async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/v1/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: current.refreshToken }),
        });
        if (!res.ok) {
          this.setTokens(null);
          return null;
        }
        const data = (await res.json()) as { accessToken?: string; refreshToken?: string };
        if (!data.accessToken || !data.refreshToken) {
          this.setTokens(null);
          return null;
        }
        const next: AuthTokens = {
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
        };
        this.setTokens(next);
        return next;
      } catch {
        return null;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  async register(input: { email: string; password: string; displayName?: string }): Promise<AuthResponse> {
    const data = await this.request<AuthResponse>(
      "/api/v1/auth/register",
      { method: "POST", body: JSON.stringify(input) },
      { auth: false, retryOn401: false }
    );
    this.setTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
    return data;
  }

  async login(input: { email: string; password: string }): Promise<AuthResponse> {
    const data = await this.request<AuthResponse>(
      "/api/v1/auth/login",
      { method: "POST", body: JSON.stringify(input) },
      { auth: false, retryOn401: false }
    );
    this.setTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
    return data;
  }

  async logout(): Promise<void> {
    const current = this.getTokens();
    try {
      if (current?.refreshToken) {
        await this.request(
          "/api/v1/auth/logout",
          { method: "POST", body: JSON.stringify({ refreshToken: current.refreshToken }) },
          { auth: true, retryOn401: false }
        );
      }
    } catch {
      // Clear locally regardless of network availability
    } finally {
      this.setTokens(null);
    }
  }

  async me(): Promise<StudioUser> {
    const data = await this.request<{ user?: StudioUser } & StudioUser>("/api/v1/auth/me");
    return data.user ?? { id: data.id, email: data.email, displayName: data.displayName, avatarUrl: data.avatarUrl };
  }

  async listOrigins(): Promise<ApiOriginRecord[]> {
    const data = await this.request<{ origins?: ApiOriginRecord[] } | ApiOriginRecord[]>("/api/v1/origins");
    return Array.isArray(data) ? data : data.origins ?? [];
  }

  async createOrigin(input: { origin: string; label?: string; faviconUrl?: string }): Promise<ApiOriginRecord> {
    const data = await this.request<{ origin?: ApiOriginRecord } & ApiOriginRecord>("/api/v1/origins", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return data.origin && typeof data.origin === "object" ? data.origin : data;
  }

  async listOriginSessions(originId: string): Promise<ApiSessionRecord[]> {
    const data = await this.request<{ sessions?: ApiSessionRecord[] } | ApiSessionRecord[]>(
      `/api/v1/origins/${encodeURIComponent(originId)}/sessions`
    );
    return Array.isArray(data) ? data : data.sessions ?? [];
  }

  async createSession(input: {
    originId: string;
    name: string;
    description?: string;
    storageDriver?: StorageDriver;
  }): Promise<ApiSessionRecord> {
    const data = await this.request<{ session?: ApiSessionRecord } & ApiSessionRecord>("/api/v1/sessions", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return data.session ?? data;
  }

  async updateSession(
    sessionId: string,
    patch: Partial<{
      name: string;
      description: string | null;
      isEnabled: boolean;
      livePreviewBypass: boolean;
      storageDriver: StorageDriver;
    }>
  ): Promise<ApiSessionRecord> {
    const data = await this.request<{ session?: ApiSessionRecord } & ApiSessionRecord>(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: JSON.stringify(patch) }
    );
    return data.session ?? data;
  }

  async createRule(
    sessionId: string,
    input: Record<string, unknown>
  ): Promise<ApiRuleRecord> {
    const safeInput = {
      ...input,
      payload: input.payload !== undefined ? redactSecrets(input.payload) : undefined,
      responseHeaders:
        input.responseHeaders && typeof input.responseHeaders === "object"
          ? redactSecrets(input.responseHeaders)
          : input.responseHeaders,
    };
    const data = await this.request<{ rule?: ApiRuleRecord } & ApiRuleRecord>(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}/rules`,
      { method: "POST", body: JSON.stringify(safeInput) }
    );
    return data.rule ?? data;
  }

  async getRule(ruleId: string): Promise<ApiRuleRecord> {
    const data = await this.request<{ rule?: ApiRuleRecord } & ApiRuleRecord>(
      `/api/v1/rules/${encodeURIComponent(ruleId)}`
    );
    return data.rule ?? data;
  }

  async updateRule(ruleId: string, patch: Record<string, unknown>): Promise<ApiRuleRecord> {
    const safePatch = {
      ...patch,
      payload: patch.payload !== undefined ? redactSecrets(patch.payload) : undefined,
      responseHeaders:
        patch.responseHeaders && typeof patch.responseHeaders === "object"
          ? redactSecrets(patch.responseHeaders)
          : patch.responseHeaders,
    };
    const data = await this.request<{ rule?: ApiRuleRecord } & ApiRuleRecord>(
      `/api/v1/rules/${encodeURIComponent(ruleId)}`,
      { method: "PATCH", body: JSON.stringify(safePatch) }
    );
    return data.rule ?? data;
  }

  async deleteRule(ruleId: string): Promise<void> {
    await this.request(`/api/v1/rules/${encodeURIComponent(ruleId)}`, { method: "DELETE" });
  }

  async rollbackRule(ruleId: string, version: number): Promise<ApiRuleRecord> {
    const data = await this.request<{ rule?: ApiRuleRecord } & ApiRuleRecord>(
      `/api/v1/rules/${encodeURIComponent(ruleId)}/rollback/${version}`,
      { method: "POST" }
    );
    return data.rule ?? data;
  }

  async syncDelta(payload: SyncDeltaRequest): Promise<SyncDeltaResponse> {
    const safePayload: SyncDeltaRequest = {
      ...payload,
      rules: payload.rules?.map((rule) => ({
        ...rule,
        payload: rule.payload !== undefined ? redactSecrets(rule.payload) : undefined,
        responseHeaders: rule.responseHeaders ? redactSecrets(rule.responseHeaders) : null,
      })),
    };
    return this.request<SyncDeltaResponse>("/api/v1/sync/delta", {
      method: "POST",
      body: JSON.stringify(safePayload),
    });
  }

  async createShareSnapshot(
    sessionId: string,
    input: { title: string; expiresAt?: string | null }
  ): Promise<SharedSnapshotData> {
    const data = await this.request<{ snapshot?: SharedSnapshotData } & SharedSnapshotData>(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}/share`,
      { method: "POST", body: JSON.stringify(input) }
    );
    return data.snapshot ?? data;
  }

  async getShareSnapshot(shareToken: string): Promise<PublicSnapshotDetail> {
    const data = await this.request<{ snapshot?: PublicSnapshotDetail } & PublicSnapshotDetail>(
      `/api/v1/snapshots/${encodeURIComponent(shareToken)}`,
      {},
      { auth: false, retryOn401: false }
    );
    return data.snapshot ?? data;
  }

  async createPublicSnapshot(
    input: CreatePublicSnapshotInput
  ): Promise<CreatePublicSnapshotResponse> {
    const safeRules = input.rules.map((rule) => ({
      ...rule,
      responseHeaders: rule.responseHeaders ? redactSecrets(rule.responseHeaders) : null,
      inlinePayload:
        rule.inlinePayload !== undefined ? redactSecrets(rule.inlinePayload) : undefined,
    }));
    return this.request<CreatePublicSnapshotResponse>(
      "/api/v1/snapshots/public",
      {
        method: "POST",
        body: JSON.stringify({
          ...input,
          rules: safeRules,
        }),
      },
      { auth: false, retryOn401: false }
    );
  }

  async fetchDemoStorefront(): Promise<DemoStorefrontResult> {
    const apiUrl = `${getApiBaseUrl()}/api/v1/demo/storefront`;
    try {
      const res = await fetch(apiUrl, { cache: "no-store" });
      if (res.ok) {
        const overrideHeader = res.headers.get("x-resplayer-override");
        const data = (await res.json()) as DemoStorefrontData;
        return {
          data,
          source: overrideHeader ? "override" : "server",
          overrideHeader,
        };
      }
    } catch {
      // Fall through to local static JSON fallback
    }

    try {
      const fallbackUrl = `${getBasePath()}/demo-storefront.json`;
      const res = await fetch(fallbackUrl, { cache: "no-store" });
      if (res.ok) {
        const overrideHeader = res.headers.get("x-resplayer-override");
        const data = (await res.json()) as DemoStorefrontData;
        return {
          data,
          source: overrideHeader ? "override" : "fallback",
          overrideHeader,
        };
      }
    } catch {
      // Final in-memory safety fallback
    }

    return {
      data: FALLBACK_DEMO_STOREFRONT,
      source: "fallback",
      overrideHeader: null,
    };
  }

  async demoLogin(email: string, password: string): Promise<DemoLoginResult> {
    const cleanEmail = email.trim() || "alex@shopexample.com";
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/v1/demo/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, password }),
        cache: "no-store",
      });
      if (res.ok) {
        const body = (await res.json()) as {
          token?: string;
          user?: { name?: string; email?: string };
        };
        if (body.token) {
          return {
            token: body.token,
            user: {
              name: body.user?.name || "Alex",
              email: body.user?.email || cleanEmail,
            },
            source: "server",
          };
        }
      }
    } catch {
      // Graceful local fallback when API is unreachable
    }

    return {
      token: "demo_session_alex_2026",
      user: { name: "Alex", email: cleanEmail },
      source: "fallback",
    };
  }

  async fetchDemoPrivateDashboard(token: string): Promise<DemoPrivateDashboardResult> {
    const apiUrl = `${getApiBaseUrl()}/api/v1/demo/private-dashboard`;
    try {
      const res = await fetch(apiUrl, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (res.ok) {
        const overrideHeader = res.headers.get("x-resplayer-override");
        const data = (await res.json()) as DemoPrivateDashboardData;
        return {
          data,
          source: overrideHeader ? "override" : "server",
          overrideHeader,
        };
      }
    } catch {
      // Graceful static fallback when API is unreachable
    }

    return {
      data: FALLBACK_DEMO_PRIVATE_DASHBOARD,
      source: "fallback",
      overrideHeader: null,
    };
  }
}

export const apiClient = new StudioApiClient();
