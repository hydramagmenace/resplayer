import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ActiveSessionSnapshot } from "@resplayer/shared";
import {
  applyRulePreviewSwap,
  ORIGINAL_TEXT_ATTR,
  type PatchableElement,
  type PatchableRoot,
} from "../shared/dom-patch";
import { installNetworkInterceptor, resolvePreviewRequest } from "../shared/interceptor";
import { removeRuleFromSession, toggleRuleInSession } from "../shared/rule-builder";
import {
  buildWhatsappShareUrl,
  captureSanitizedPageSnapshot,
  createShareLink,
  encodeEditsBase64Url,
  MAX_CAPTURED_SNAPSHOT_BYTES,
} from "../shared/share-link";
import {
  createOriginScopedStorage,
  createPreviewBridge,
  getClearedShareKey,
  getHydratedShareKey,
  getStorageKeysForOrigin,
  hydrateInitialShareEdits,
  markShareCleared,
  normalizeImportedRule,
  PREVIEW_CMD_TYPE,
  PREVIEW_STATE_TYPE,
  type PreviewStateMessage,
  type StorageLike,
} from "../userscript/preview";

const rootDir = path.resolve(__dirname, "..", "..");
const releaseDir = path.join(rootDir, "release");

function readManifestFromZip(zipPath: string): Record<string, unknown> {
  const out = execFileSync("unzip", ["-p", zipPath, "manifest.json"], {
    encoding: "utf8",
  });
  return JSON.parse(out) as Record<string, unknown>;
}

function createFakeElement(initialText: string): PatchableElement & {
  attrs: Map<string, string>;
} {
  const attrs = new Map<string, string>();
  return {
    attrs,
    textContent: initialText,
    getAttribute: (name: string) => attrs.get(name) ?? null,
    setAttribute: (name: string, value: string) => {
      attrs.set(name, value);
    },
    removeAttribute: (name: string) => {
      attrs.delete(name);
    },
    hasAttribute: (name: string) => attrs.has(name),
  };
}

function createFakeRoot(elements: Record<string, ReturnType<typeof createFakeElement>>): PatchableRoot {
  return {
    querySelectorAll(selector: string) {
      const match = elements[selector];
      return match ? [match] : [];
    },
  };
}

describe("Mobile packaging & release artifacts", () => {
  it("Firefox MV3 zip includes gecko_android under browser_specific_settings", () => {
    const firefoxZip = path.join(releaseDir, "resplayer-firefox-mv3.zip");
    expect(fs.existsSync(firefoxZip)).toBe(true);

    const manifest = readManifestFromZip(firefoxZip);
    expect(manifest.manifest_version).toBe(3);

    const bss = manifest.browser_specific_settings as {
      gecko?: { id?: string; strict_min_version?: string };
      gecko_android?: { strict_min_version?: string };
    };
    expect(bss?.gecko?.id).toBe("resplayer@local.dev");
    expect(bss?.gecko_android?.strict_min_version).toBe("121.0");
  });

  it("iOS Safari MV3 zip exists with valid Safari-compatible MV3 manifest", () => {
    const safariZip = path.join(releaseDir, "resplayer-ios-safari-mv3.zip");
    expect(fs.existsSync(safariZip)).toBe(true);

    const manifest = readManifestFromZip(safariZip);
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.side_panel).toBeUndefined();
    expect(manifest.externally_connectable).toBeUndefined();

    const perms = manifest.permissions as string[];
    expect(perms).not.toContain("sidePanel");
    expect(perms).toEqual(expect.arrayContaining(["storage", "tabs"]));

    const scripts = manifest.content_scripts as Array<{
      world: string;
      run_at: string;
      js: string[];
    }>;
    expect(scripts.some((s) => s.world === "MAIN" && s.run_at === "document_start")).toBe(true);
    expect(scripts.some((s) => s.world === "ISOLATED" && s.run_at === "document_start")).toBe(true);

    expect(manifest.action).toBeDefined();
    expect(manifest.icons).toBeDefined();
    expect(manifest.background).toBeDefined();
  });

  it("release/resplayer.user.js has valid UserScript metadata and JS syntax", () => {
    const userScriptPath = path.join(releaseDir, "resplayer.user.js");
    expect(fs.existsSync(userScriptPath)).toBe(true);

    const content = fs.readFileSync(userScriptPath, "utf8");
    expect(content.startsWith("// ==UserScript==")).toBe(true);
    expect(content).toContain("@name RespLayer Mobile");
    expect(content).toContain("@namespace https://resplayer.app");
    expect(content).toContain("@version 0.1.0");
    expect(content).toContain("@match *://*/*");
    expect(content).toContain("@run-at document-start");
    expect(content).toContain("@grant none");
    expect(content).toContain("// ==/UserScript==");

    // Syntax check only (never executes body)
    expect(() => new Function(content)).not.toThrow();

    // Preview iframe runtime markers
    expect(content).toContain("RESPLAYER_PREVIEW_CMD");
    expect(content).toContain("RESPLAYER_PREVIEW_STATE");
    expect(content).toContain("__RESPLAYER_PREVIEW_ORIGIN__");
    expect(content).toContain("__RESPLAYER_PREVIEW_PROXY_BASE__");
    expect(content).toContain("__resplayer_web_v1__:");
  });

  it("release/resplayer-bookmarklet.txt is valid single-line javascript: URI under 35 KB", () => {
    const bmPath = path.join(releaseDir, "resplayer-bookmarklet.txt");
    expect(fs.existsSync(bmPath)).toBe(true);

    const raw = fs.readFileSync(bmPath, "utf8");
    const bytes = Buffer.byteLength(raw, "utf8");
    expect(raw.startsWith("javascript:")).toBe(true);
    expect(raw.startsWith("javascript:(()=>{")).toBe(true);
    expect(raw.includes("\n")).toBe(false);
    expect(raw.includes("\r")).toBe(false);
    expect(bytes).toBeLessThan(35000);

    const body = raw.slice("javascript:".length);
    // Syntax check only (never executes body)
    expect(() => new Function(body)).not.toThrow();
  });

  it("ships executable scripts/ios-safari-setup.sh and MOBILE.md", () => {
    const scriptPath = path.join(rootDir, "scripts", "ios-safari-setup.sh");
    const docsPath = path.join(rootDir, "MOBILE.md");
    expect(fs.existsSync(scriptPath)).toBe(true);
    expect(fs.existsSync(docsPath)).toBe(true);
    const mode = fs.statSync(scriptPath).mode;
    expect((mode & 0o111) !== 0).toBe(true);
  });
});

describe("Drawer rule helpers & preview swaps", () => {
  const baseSession: ActiveSessionSnapshot = {
    enabled: true,
    livePreviewBypass: false,
    sessionId: "sess_mobile",
    sessionName: "Phone View",
    origin: "https://shop.example",
    storageDriver: "LOCAL_STORAGE",
    version: 3,
    rules: [
      {
        id: "r1",
        sessionId: "sess_mobile",
        name: 'Changed "$149.00" to "$99.00"',
        originalPreview: "$149.00",
        editedPreview: "$99.00",
        enabled: true,
        priority: 100,
        mode: "JSON_PATCH",
        matchType: "GLOB",
        urlPattern: "https://shop.example/api/price",
        httpMethod: "GET",
        statusCode: 200,
        domSelector: '[data-testid="metric-revenue"]',
        inlinePayload: {
          __resplayerPatch: "paths",
          edits: [{ path: "$.price", value: "$99.00" }],
        },
        version: 1,
      },
      {
        id: "r2",
        sessionId: "sess_mobile",
        name: 'Changed "Sale" to "VIP"',
        originalPreview: "Sale",
        editedPreview: "VIP",
        enabled: true,
        priority: 100,
        mode: "DOM_PATCH",
        matchType: "GLOB",
        urlPattern: "*",
        httpMethod: "ANY",
        statusCode: 200,
        domSelector: "#badge",
        domPatch: { selector: "#badge", action: "setText", text: "VIP" },
        version: 1,
      },
    ],
  };

  it("toggleRuleInSession toggles only the targeted rule immutably and bumps version", () => {
    const toggledOff = toggleRuleInSession(baseSession, "r1", false);
    expect(toggledOff.version).toBe(4);
    expect(toggledOff.rules.find((r) => r.id === "r1")?.enabled).toBe(false);
    expect(toggledOff.rules.find((r) => r.id === "r2")?.enabled).toBe(true);
    // Original snapshot untouched
    expect(baseSession.rules.find((r) => r.id === "r1")?.enabled).toBe(true);

    const toggledOn = toggleRuleInSession(toggledOff, "r1", true);
    expect(toggledOn.version).toBe(5);
    expect(toggledOn.rules.find((r) => r.id === "r1")?.enabled).toBe(true);
  });

  it("removeRuleFromSession removes the targeted rule cleanly", () => {
    const next = removeRuleFromSession(baseSession, "r1");
    expect(next.version).toBe(4);
    expect(next.rules).toHaveLength(1);
    expect(next.rules[0]?.id).toBe("r2");
  });

  it("applyRulePreviewSwap swaps edited <-> original text safely via textContent", () => {
    const priceEl = createFakeElement("$99.00");
    const root = createFakeRoot({ '[data-testid="metric-revenue"]': priceEl });
    const rule = baseSession.rules[0]!;

    const disabledChanges = applyRulePreviewSwap(root, rule, false);
    expect(disabledChanges).toBe(1);
    expect(priceEl.textContent).toBe("$149.00");
    expect(priceEl.hasAttribute(ORIGINAL_TEXT_ATTR)).toBe(false);

    const enabledChanges = applyRulePreviewSwap(root, rule, true);
    expect(enabledChanges).toBe(1);
    expect(priceEl.textContent).toBe("$99.00");
    expect(priceEl.getAttribute(ORIGINAL_TEXT_ATTR)).toBe("$149.00");
  });
});

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe("Preview iframe scoped storage, proxy routing & postMessage bridge", () => {
  it("isolates storage strictly per targetOrigin without touching standalone keys", () => {
    const localStorage = createMemoryStorage();
    const sessionStorage = createMemoryStorage();
    const fakeWin = { localStorage, sessionStorage };

    const standaloneKeys = getStorageKeysForOrigin(null);
    expect(standaloneKeys.scoped).toBe(false);
    expect(standaloneKeys.sessionKey).toBe("__resplayer_v1_session__");
    expect(standaloneKeys.viewsKey).toBe("__resplayer_v1_views__");

    const storeA = createOriginScopedStorage("https://demo-storefront.resplayer.app", fakeWin);
    const storeB = createOriginScopedStorage("https://demo-analytics.resplayer.app", fakeWin);

    expect(storeA.sessionKey).toBe("__resplayer_web_v1__:https://demo-storefront.resplayer.app");
    expect(storeA.viewsKey).toBe("__resplayer_web_v1_views__:https://demo-storefront.resplayer.app");
    expect(storeB.sessionKey).toBe("__resplayer_web_v1__:https://demo-analytics.resplayer.app");
    expect(storeB.viewsKey).toBe("__resplayer_web_v1_views__:https://demo-analytics.resplayer.app");

    const snapA: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s_store",
      sessionName: "Store View",
      origin: "https://demo-storefront.resplayer.app",
      storageDriver: "LOCAL_STORAGE",
      rules: [],
    };
    const snapB: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s_analytics",
      sessionName: "Analytics View",
      origin: "https://demo-analytics.resplayer.app",
      storageDriver: "LOCAL_STORAGE",
      rules: [
        {
          id: "ra1",
          sessionId: "s_analytics",
          name: "Change revenue",
          originalPreview: "$84,200",
          editedPreview: "$120,000",
          enabled: true,
          priority: 100,
          mode: "DOM_PATCH",
          matchType: "GLOB",
          urlPattern: "*",
          httpMethod: "ANY",
          statusCode: 200,
          domSelector: '[data-testid="metric-revenue"]',
          version: 1,
        },
      ],
    };

    storeA.writeSession(snapA);
    storeA.writeViews([snapA]);
    storeB.writeSession(snapB);
    storeB.writeViews([snapB]);

    expect(storeA.readSession()?.sessionId).toBe("s_store");
    expect(storeA.readSession()?.rules).toHaveLength(0);
    expect(storeB.readSession()?.sessionId).toBe("s_analytics");
    expect(storeB.readSession()?.rules).toHaveLength(1);
    expect(storeA.readViews()).toHaveLength(1);
    expect(storeB.readViews()).toHaveLength(1);
    expect(localStorage.getItem("__resplayer_v1_session__")).toBeNull();
    expect(localStorage.getItem("__resplayer_v1_views__")).toBeNull();

    storeA.clearSession("LOCAL_STORAGE");
    expect(storeA.readSession()).toBeNull();
    expect(storeB.readSession()?.sessionId).toBe("s_analytics");
  });

  it("rewrites same-target-origin GET requests through preview proxy and blocks non-GET", async () => {
    const baseParams = {
      previewOrigin: "https://example.com",
      previewProxyBase: "/api/v1/preview",
      currentOrigin: "http://localhost:4000",
      baseUri: "https://example.com/",
    };

    const absGet = resolvePreviewRequest({
      ...baseParams,
      rawUrl: "https://example.com/api/products.json",
      method: "GET",
    });
    expect(absGet.proxied).toBe(true);
    expect(absGet.blockedReadOnly).toBe(false);
    expect(absGet.logicalUrl).toBe("https://example.com/api/products.json");
    expect(absGet.networkUrl).toBe(
      "http://localhost:4000/api/v1/preview?url=https%3A%2F%2Fexample.com%2Fapi%2Fproducts.json"
    );

    const relGet = resolvePreviewRequest({
      ...baseParams,
      rawUrl: "/pricing.json",
      method: "GET",
    });
    expect(relGet.proxied).toBe(true);
    expect(relGet.logicalUrl).toBe("https://example.com/pricing.json");
    expect(relGet.networkUrl).toBe(
      "http://localhost:4000/api/v1/preview?url=https%3A%2F%2Fexample.com%2Fpricing.json"
    );

    const apiCall = resolvePreviewRequest({
      ...baseParams,
      rawUrl: "/api/v1/demo/storefront?preset=storefront",
      method: "GET",
    });
    expect(apiCall.proxied).toBe(false);
    expect(apiCall.blockedReadOnly).toBe(false);

    const alreadyProxied = resolvePreviewRequest({
      ...baseParams,
      rawUrl: "http://localhost:4000/api/v1/preview?url=https%3A%2F%2Fexample.com%2F",
      method: "GET",
    });
    expect(alreadyProxied.proxied).toBe(false);

    const dataUri = resolvePreviewRequest({
      ...baseParams,
      rawUrl: "data:text/plain;base64,SGVsbG8=",
      method: "GET",
    });
    expect(dataUri.proxied).toBe(false);

    const postMutation = resolvePreviewRequest({
      ...baseParams,
      rawUrl: "https://example.com/cart/add",
      method: "POST",
    });
    expect(postMutation.proxied).toBe(false);
    expect(postMutation.blockedReadOnly).toBe(true);

    const calls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
    const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ input, init });
      return new Response(JSON.stringify({ price: "$149.00" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const fakeWin = {
      fetch: fakeFetch,
      location: { origin: "http://localhost:4000", href: "http://localhost:4000/api/v1/preview?url=https%3A%2F%2Fexample.com" },
      document: { baseURI: "https://example.com/" },
    } as unknown as Window & typeof globalThis;

    const previewSession: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s_preview",
      origin: "https://example.com",
      rules: [
        {
          id: "r_price",
          sessionId: "s_preview",
          name: "Patch price",
          enabled: true,
          priority: 100,
          mode: "JSON_PATCH",
          matchType: "GLOB",
          urlPattern: "https://example.com/api/products.json",
          httpMethod: "GET",
          statusCode: 200,
          inlinePayload: {
            __resplayerPatch: "paths",
            edits: [{ path: "$.price", value: "$99.00" }],
          },
          version: 1,
        },
      ],
    };

    const interceptor = installNetworkInterceptor({
      targetWindow: fakeWin,
      getSession: () => previewSession,
      previewOrigin: "https://example.com",
      previewProxyBase: "/api/v1/preview",
    });

    try {
      const res = await fakeWin.fetch("https://example.com/api/products.json", {
        headers: { Authorization: "Bearer secret", Cookie: "sid=123", Accept: "application/json" },
        credentials: "include",
      });
      expect(res.headers.get("x-resplayer-override")).toBe("LOCAL_JSON_PATCH");
      expect(await res.json()).toEqual({ price: "$99.00" });

      expect(calls).toHaveLength(1);
      expect(calls[0]?.input).toBe(
        "http://localhost:4000/api/v1/preview?url=https%3A%2F%2Fexample.com%2Fapi%2Fproducts.json"
      );
      expect(calls[0]?.init?.credentials).toBe("omit");
      const sentHeaders = new Headers(calls[0]?.init?.headers);
      expect(sentHeaders.get("authorization")).toBeNull();
      expect(sentHeaders.get("cookie")).toBeNull();
      expect(sentHeaders.get("accept")).toBe("application/json");

      const blockedRes = await fakeWin.fetch("https://example.com/api/checkout", {
        method: "POST",
      });
      expect(blockedRes.status).toBe(403);
      expect(blockedRes.headers.get("x-resplayer-preview")).toBe("READ_ONLY_BLOCKED");
      expect(await blockedRes.json()).toMatchObject({ error: "PREVIEW_READ_ONLY" });
      expect(calls).toHaveLength(1);
    } finally {
      interceptor.uninstall();
    }
  });

  it("handles IMPORT_EDITS, TOGGLE_BYPASS, OPEN_DRAWER, SET_EDIT_MODE, RESET_ALL via postMessage bridge", async () => {
    const parentSource = {};
    const emitted: PreviewStateMessage[] = [];
    let editMode = false;
    let drawerOpen = false;
    let session: ActiveSessionSnapshot | null = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s_bridge",
      sessionName: "Demo Store",
      origin: "https://demo-storefront.resplayer.app",
      rules: [],
    };

    const bridge = createPreviewBridge({
      getState: () => ({
        targetOrigin: "https://demo-storefront.resplayer.app",
        session,
        editMode,
        drawerOpen,
      }),
      setEditMode: (active) => {
        editMode = active;
      },
      setBypass: (livePreviewBypass) => {
        if (session) session = { ...session, livePreviewBypass };
      },
      setDrawerOpen: (open) => {
        drawerOpen = open;
      },
      importEdits: ({ rules, sessionName, merge }) => {
        const base = session!;
        const normalized = rules.map((r, i) => normalizeImportedRule(r, base.sessionId, i));
        session = {
          ...base,
          sessionName: sessionName ?? base.sessionName,
          livePreviewBypass: false,
          rules: merge ? [...base.rules, ...normalized] : normalized,
        };
      },
      resetAll: () => {
        if (session) session = { ...session, livePreviewBypass: false, rules: [] };
      },
      postMessage: (msg) => {
        emitted.push(msg);
      },
      expectedSource: parentSource,
    });

    // Rejects untrusted frame source
    const ignored = await bridge.handleMessage(
      { type: PREVIEW_CMD_TYPE, command: "RESET_ALL" },
      {}
    );
    expect(ignored).toBe(false);
    expect(emitted).toHaveLength(0);

    // IMPORT_EDITS
    await bridge.handleMessage(
      {
        type: PREVIEW_CMD_TYPE,
        command: "IMPORT_EDITS",
        payload: {
          sessionName: "Shared Link",
          rules: [
            {
              originalPreview: "$149.00",
              editedPreview: "$79.00",
              domSelector: '[data-testid="metric-revenue"]',
            },
          ],
        },
      },
      parentSource
    );
    expect(emitted[0]).toMatchObject({
      type: PREVIEW_STATE_TYPE,
      targetOrigin: "https://demo-storefront.resplayer.app",
      editCount: 1,
      livePreviewBypass: false,
      editMode: false,
      sessionName: "Shared Link",
    });
    expect(emitted[0]?.rules[0]?.mode).toBe("DOM_PATCH");
    expect(emitted[0]?.rules[0]?.domPatch?.text).toBe("$79.00");

    // TOGGLE_BYPASS keeps saved editCount intact while flipping flag
    await bridge.handleMessage(
      { type: PREVIEW_CMD_TYPE, command: "TOGGLE_BYPASS", payload: { livePreviewBypass: true } },
      parentSource
    );
    expect(emitted[1]).toMatchObject({
      type: PREVIEW_STATE_TYPE,
      editCount: 1,
      livePreviewBypass: true,
    });

    // SET_EDIT_MODE & OPEN_DRAWER
    await bridge.handleMessage(
      { type: PREVIEW_CMD_TYPE, command: "SET_EDIT_MODE", payload: { active: true } },
      parentSource
    );
    expect(editMode).toBe(true);
    expect(emitted[2]?.editMode).toBe(true);

    await bridge.handleMessage(
      { type: PREVIEW_CMD_TYPE, command: "OPEN_DRAWER" },
      parentSource
    );
    expect(drawerOpen).toBe(true);

    // RESET_ALL clears rules and bypass
    await bridge.handleMessage(
      { type: PREVIEW_CMD_TYPE, command: "RESET_ALL" },
      parentSource
    );
    expect(emitted[4]).toMatchObject({
      type: PREVIEW_STATE_TYPE,
      targetOrigin: "https://demo-storefront.resplayer.app",
      editCount: 0,
      livePreviewBypass: false,
      rules: [],
    });
  });

  it("hydrates window.__RESPLAYER_INITIAL_EDITS__ synchronously into scoped localStorage and respects cleared marker", () => {
    const localStorage = createMemoryStorage();
    const sessionStorage = createMemoryStorage();
    const win = { localStorage, sessionStorage };
    const targetOrigin = "https://dashboard.example.com";
    const shareToken = "AbCdEf12345678";
    const storage = createOriginScopedStorage(targetOrigin, win);

    const first = hydrateInitialShareEdits({
      win,
      storage,
      targetOrigin,
      shareToken,
      initialEdits: {
        sessionName: "Client Q4",
        targetOrigin,
        targetUrl: "https://dashboard.example.com/reports",
        rules: [
          {
            id: "r_bal",
            originalPreview: "$12,450.00",
            editedPreview: "$48,900.00",
            domSelector: "#balance",
          },
        ],
      },
    });

    expect(first.hydrated).toBe(true);
    expect(first.cleared).toBe(false);
    expect(first.session?.sessionName).toBe("Client Q4");
    expect(first.session?.rules[0]?.domPatch?.fallbackTextAnchor).toBe(true);
    expect(localStorage.getItem(getHydratedShareKey(shareToken))).toBe("1");

    // Scoped localStorage persists synchronously across reloads
    const persisted = storage.readSession();
    expect(persisted?.rules).toHaveLength(1);
    expect(persisted?.rules[0]?.editedPreview).toBe("$48,900.00");

    // Simulate user tweaking the saved session locally; reload must NOT overwrite it
    storage.writeSession({
      ...persisted!,
      rules: [
        {
          ...persisted!.rules[0]!,
          editedPreview: "$55,000.00",
        },
      ],
    });
    const reload = hydrateInitialShareEdits({
      win,
      storage,
      targetOrigin,
      shareToken,
      initialEdits: {
        sessionName: "Client Q4",
        rules: [{ id: "r_bal", originalPreview: "$12,450.00", editedPreview: "$48,900.00" }],
      },
    });
    expect(reload.hydrated).toBe(false);
    expect(reload.session?.rules[0]?.editedPreview).toBe("$55,000.00");

    // Clear saved edits sets __resplayer_cleared_share__:<token>="1" and clears scoped storage
    markShareCleared(shareToken, win);
    storage.clearSession();
    storage.writeViews([]);
    expect(localStorage.getItem(getClearedShareKey(shareToken))).toBe("1");
    expect(storage.readSession()).toBeNull();

    // Reload after clearing must NOT re-hydrate
    const afterClear = hydrateInitialShareEdits({
      win,
      storage,
      targetOrigin,
      shareToken,
      initialEdits: {
        sessionName: "Client Q4",
        rules: [{ id: "r_bal", originalPreview: "$12,450.00", editedPreview: "$48,900.00" }],
      },
    });
    expect(afterClear.hydrated).toBe(false);
    expect(afterClear.cleared).toBe(true);
    expect(afterClear.session).toBeNull();
  });
});

describe("Share link creation & sanitized page snapshot capture", () => {
  it("captureSanitizedPageSnapshot clones without mutating, strips HUD/scripts/on*/passwords, resolves relative URLs, and caps <= 400 KB", () => {
    const removed: string[] = [];
    const attrsOf = (entries: Record<string, string>) => {
      const map = new Map(Object.entries(entries));
      return {
        map,
        get attributes() {
          return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
        },
        getAttribute: (name: string) => map.get(name) ?? null,
        setAttribute: (name: string, value: string) => {
          map.set(name, value);
        },
        removeAttribute: (name: string) => {
          map.delete(name);
        },
      };
    };

    const hudNode = {
      tagName: "DIV",
      id: "resplayer-hud-root",
      remove: () => removed.push("hud"),
      ...attrsOf({ id: "resplayer-hud-root" }),
    };
    const scriptNode = {
      tagName: "SCRIPT",
      remove: () => removed.push("script"),
      ...attrsOf({ src: "/app.js" }),
    };
    const iframeNode = {
      tagName: "IFRAME",
      remove: () => removed.push("iframe"),
      ...attrsOf({ src: "https://ads.example.com" }),
    };
    const metaCspNode = {
      tagName: "META",
      remove: () => removed.push("meta-csp"),
      ...attrsOf({ "http-equiv": "Content-Security-Policy", content: "default-src 'self'" }),
    };
    const linkCssNode = {
      tagName: "LINK",
      ...attrsOf({ rel: "stylesheet", href: "/assets/app.css" }),
    };
    const imgNode = {
      tagName: "IMG",
      ...attrsOf({ src: "/img/logo.png", onerror: "alert(1)" }),
    };
    const anchorBadNode = {
      tagName: "A",
      ...attrsOf({ href: "javascript:alert(1)", onclick: "alert(2)" }),
    };
    const pwNode = {
      tagName: "INPUT",
      value: "TopSecretPassword",
      ...attrsOf({ type: "password", value: "TopSecretPassword" }),
    };
    const textNode = {
      tagName: "INPUT",
      value: "alex@example.com",
      ...attrsOf({ type: "text", value: "alex@example.com" }),
    };

    const allNodes = [
      linkCssNode,
      imgNode,
      anchorBadNode,
      pwNode,
      textNode,
      metaCspNode,
    ];

    const fakeClone = {
      tagName: "HTML",
      ...attrsOf({ lang: "en", onload: "evil()" }),
      querySelector: (sel: string) => (sel === "#resplayer-hud-root" ? hudNode : null),
      querySelectorAll: (sel: string) => {
        if (sel === "#resplayer-hud-root") return [hudNode];
        if (sel === "script") return [scriptNode];
        if (sel === "iframe") return [iframeNode];
        if (sel === "meta") return [metaCspNode];
        if (sel === "*") return allNodes;
        return [];
      },
      get outerHTML() {
        return `<html lang="en"><head><link rel="stylesheet" href="${linkCssNode.getAttribute("href")}"><style>.bal{color:#0B57D0}</style></head><body><img src="${imgNode.getAttribute("src")}"><a href="${anchorBadNode.getAttribute("href")}">x</a><input type="password" value="${pwNode.getAttribute("value")}"><input type="text" value="${textNode.getAttribute("value")}"><div>${"$12,450.00"}</div></body></html>`;
      },
    };

    const cloneNode = vi.fn(() => fakeClone);
    const fakeDoc = {
      documentElement: { cloneNode },
    } as unknown as Document;

    const snapshot = captureSanitizedPageSnapshot(
      fakeDoc,
      "https://dashboard.example.com/reports/q4"
    );

    expect(cloneNode).toHaveBeenCalledWith(true);
    expect(removed).toContain("hud");
    expect(removed).toContain("script");
    expect(removed).toContain("iframe");
    expect(removed).toContain("meta-csp");
    expect(fakeClone.getAttribute("onload")).toBeNull();
    expect(imgNode.getAttribute("onerror")).toBeNull();
    expect(anchorBadNode.getAttribute("onclick")).toBeNull();
    expect(anchorBadNode.getAttribute("href")).toBe("");
    expect(pwNode.getAttribute("value")).toBe("");
    expect(pwNode.value).toBe("");
    expect(textNode.getAttribute("value")).toBe("alex@example.com");
    expect(linkCssNode.getAttribute("href")).toBe(
      "https://dashboard.example.com/assets/app.css"
    );
    expect(imgNode.getAttribute("src")).toBe(
      "https://dashboard.example.com/img/logo.png"
    );
    expect(snapshot).toContain("<style>.bal{color:#0B57D0}</style>");
    expect(snapshot).toContain("$12,450.00");
    expect(snapshot).not.toContain("TopSecretPassword");
    expect(Buffer.byteLength(snapshot, "utf8")).toBeLessThanOrEqual(
      MAX_CAPTURED_SNAPSHOT_BYTES
    );
  });

  it("createShareLink uses hosted short URL on success and falls back cleanly to encoded offline link + WhatsApp URL", async () => {
    const sampleSession: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "sess_share",
      sessionName: "Client Q4",
      origin: "https://dashboard.example.com",
      rules: [
        {
          id: "r1",
          sessionId: "sess_share",
          name: "Balance edit",
          originalPreview: "$12,450.00",
          editedPreview: "$48,900.00",
          enabled: true,
          priority: 100,
          mode: "DOM_PATCH",
          matchType: "GLOB",
          urlPattern: "*",
          httpMethod: "ANY",
          statusCode: 200,
          responseHeaders: { Authorization: "Bearer secret_header_token" },
          inlinePayload: { apiKey: "sk_live_secret_key" },
          domSelector: "#balance",
          version: 1,
        },
      ],
    };

    const okFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const sentBody = String(init?.body ?? "");
      expect(sentBody).not.toContain("secret_header_token");
      expect(sentBody).not.toContain("sk_live_secret_key");
      return new Response(
        JSON.stringify({
          shareToken: "ShortTok123456",
          expiresAt: "2027-01-05T00:00:00.000Z",
          hasCapturedHtml: true,
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const hosted = await createShareLink({
      studioUrl: "https://hydramagmenace.github.io/resplayer/",
      apiUrl: "https://resplayer-api.vercel.app/",
      pageUrl: "https://dashboard.example.com/reports",
      origin: "https://dashboard.example.com",
      session: sampleSession,
      includeSnapshot: true,
      capturedHtml: "<div>$12,450.00</div>",
      fetchImpl: okFetch,
    });

    expect(hosted.mode).toBe("hosted");
    expect(hosted.hasCapturedHtml).toBe(true);
    expect(hosted.shareUrl).toBe(
      "https://hydramagmenace.github.io/resplayer/open/?s=ShortTok123456&client=1"
    );
    expect(hosted.whatsappUrl).toBe(
      buildWhatsappShareUrl(hosted.shareUrl, "dashboard.example.com")
    );
    expect(hosted.whatsappUrl).toContain("https://wa.me/?text=");

    // Offline / network failure fallback
    const offlineFetch = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;

    const offline = await createShareLink({
      studioUrl: "https://hydramagmenace.github.io/resplayer",
      apiUrl: "https://resplayer-api.vercel.app",
      pageUrl: "https://dashboard.example.com/reports",
      origin: "https://dashboard.example.com",
      session: sampleSession,
      includeSnapshot: false,
      fetchImpl: offlineFetch,
    });

    expect(offline.mode).toBe("encoded");
    expect(offline.hasCapturedHtml).toBe(false);
    expect(offline.shareUrl).toContain(
      "https://hydramagmenace.github.io/resplayer/open/?url=https%3A%2F%2Fdashboard.example.com%2Freports&client=1#edits="
    );
    expect(offline.whatsappUrl).toContain(encodeURIComponent(offline.shareUrl));

    // Verify encoded base64url envelope decodes cleanly and redacted secrets
    const fragment = offline.shareUrl.split("#edits=")[1]!;
    const expected = encodeEditsBase64Url({
      sessionName: "Client Q4",
      rules: sampleSession.rules,
    });
    expect(fragment).toBe(expected);
    const decoded = JSON.parse(
      Buffer.from(
        fragment.replace(/-/g, "+").replace(/_/g, "/"),
        "base64"
      ).toString("utf8")
    );
    expect(decoded.v).toBe(1);
    expect(decoded.sessionName).toBe("Client Q4");
    expect(decoded.rules[0].responseHeaders.Authorization).toBe("[REDACTED]");
    expect(decoded.rules[0].inlinePayload.apiKey).toBe("[REDACTED]");
  });
});
