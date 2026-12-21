import { describe, expect, it, vi } from "vitest";
import type { ActiveSessionSnapshot } from "@resplayer/shared";
import {
  applyOptimisticElementText,
  applySingleDomPatch,
  createDomPatchEngine,
  getPreviewSwapPairs,
  ORIGINAL_TEXT_ATTR,
  PATCHED_MARKER_ATTR,
  reconcileDomPatches,
  restoreOriginalDom,
  type PatchableElement,
  type PatchableRoot,
} from "../shared/dom-patch";

function createFakeElement(
  initialText: string,
  testId?: string,
  extra?: { tagName?: string; id?: string; children?: ReturnType<typeof createFakeElement>[] }
): PatchableElement & {
  tagName: string;
  id: string;
  children: ReturnType<typeof createFakeElement>[];
  parentElement: ReturnType<typeof createFakeElement> | null;
  style: { display: string };
  attrs: Map<string, string>;
  innerHTMLWriteCount: number;
} {
  const attrs = new Map<string, string>();
  if (testId) attrs.set("data-testid", testId);
  const children = extra?.children ?? [];

  let innerHTMLWriteCount = 0;
  const el = {
    tagName: extra?.tagName ?? "DIV",
    id: extra?.id ?? "",
    children,
    parentElement: null as ReturnType<typeof createFakeElement> | null,
    attrs,
    textContent: initialText as string | null,
    style: { display: "" },
    get innerHTMLWriteCount() {
      return innerHTMLWriteCount;
    },
    set innerHTML(_val: string) {
      innerHTMLWriteCount += 1;
      throw new Error("innerHTML must never be written by DOM_PATCH engine!");
    },
    getAttribute: (name: string) => attrs.get(name) ?? null,
    setAttribute: (name: string, value: string) => {
      attrs.set(name, value);
    },
    removeAttribute: (name: string) => {
      attrs.delete(name);
    },
    hasAttribute: (name: string) => attrs.has(name),
  };

  for (const child of children) {
    child.parentElement = el;
  }

  return el;
}

function createFakeRoot(
  elements: Record<string, ReturnType<typeof createFakeElement> | ReturnType<typeof createFakeElement>[]>,
  body?: ReturnType<typeof createFakeElement>
): PatchableRoot {
  const collectAll = (): ReturnType<typeof createFakeElement>[] => {
    const out: ReturnType<typeof createFakeElement>[] = [];
    const seen = new Set<ReturnType<typeof createFakeElement>>();
    const add = (item: ReturnType<typeof createFakeElement>) => {
      if (seen.has(item)) return;
      seen.add(item);
      out.push(item);
      for (const child of item.children) add(child);
    };
    if (body) add(body);
    for (const val of Object.values(elements)) {
      if (Array.isArray(val)) val.forEach(add);
      else add(val);
    }
    return out;
  };

  return {
    body: body ?? null,
    querySelectorAll(selector: string) {
      if (selector === "*") {
        return collectAll();
      }
      if (selector === `[${ORIGINAL_TEXT_ATTR}]`) {
        return collectAll().filter((el) => el.hasAttribute(ORIGINAL_TEXT_ATTR));
      }
      if (selector === "[data-resplayer-original-display]") {
        return collectAll().filter((el) =>
          el.hasAttribute("data-resplayer-original-display")
        );
      }
      const match = elements[selector];
      if (!match) return [];
      return Array.isArray(match) ? match : [match];
    },
  };
}

describe("DOM_PATCH safe textContent engine", () => {
  it("updates textContent safely without ever touching innerHTML and saves original", () => {
    const priceEl = createFakeElement("$149.00", "metric-revenue");
    const root = createFakeRoot({ '[data-testid="metric-revenue"]': priceEl });

    const count = applySingleDomPatch(root, {
      selector: '[data-testid="metric-revenue"]',
      action: "setText",
      text: "<script>alert(1)</script> $99.00",
    });

    expect(count).toBe(1);
    expect(priceEl.innerHTMLWriteCount).toBe(0);
    expect(priceEl.textContent).toBe("<script>alert(1)</script> $99.00");
    expect(priceEl.getAttribute(ORIGINAL_TEXT_ATTR)).toBe("$149.00");
  });

  it("restores exact original DOM when toggling Show Original and re-applies cleanly", () => {
    const priceEl = createFakeElement("$149.00", "metric-revenue");
    const root = createFakeRoot({ '[data-testid="metric-revenue"]': priceEl });

    const session: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s1",
      rules: [
        {
          id: "r1",
          sessionId: "s1",
          name: "Change price",
          enabled: true,
          priority: 100,
          mode: "DOM_PATCH",
          matchType: "GLOB",
          urlPattern: "*",
          httpMethod: "ANY",
          statusCode: 200,
          domSelector: '[data-testid="metric-revenue"]',
          domPatch: {
            selector: '[data-testid="metric-revenue"]',
            action: "setText",
            text: "$99.00",
          },
          version: 1,
        },
      ],
    };

    reconcileDomPatches(root, session);
    expect(priceEl.textContent).toBe("$99.00");

    // Flip to Show Original
    reconcileDomPatches(root, { ...session, livePreviewBypass: true });
    expect(priceEl.textContent).toBe("$149.00");
    expect(priceEl.hasAttribute(ORIGINAL_TEXT_ATTR)).toBe(false);

    // Flip back to My Edits
    reconcileDomPatches(root, session);
    expect(priceEl.textContent).toBe("$99.00");
  });

  it("supports hide/show actions and restores original display style", () => {
    const bannerEl = createFakeElement("Promo Banner");
    bannerEl.style.display = "flex";
    const root = createFakeRoot({ "#promo": bannerEl });

    applySingleDomPatch(root, { selector: "#promo", action: "hide" });
    expect(bannerEl.style.display).toBe("none");

    restoreOriginalDom(root);
    expect(bannerEl.style.display).toBe("flex");
  });

  it("preserves original text across multiple optimistic inline edits", () => {
    const el = createFakeElement("$149.00");
    applyOptimisticElementText(el, "$120.00");
    applyOptimisticElementText(el, "$99.00");

    expect(el.textContent).toBe("$99.00");
    expect(el.getAttribute(ORIGINAL_TEXT_ATTR)).toBe("$149.00");
  });

  it("preserves optimistic JSON_PATCH text during reconcileDomPatches and toggles Original <-> My Edits instantly", () => {
    const priceEl = createFakeElement("$149.00", "metric-revenue");
    const root = createFakeRoot({ '[data-testid="metric-revenue"]': priceEl });

    const apiSession: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s_api",
      rules: [
        {
          id: "r_json",
          sessionId: "s_api",
          name: "Changed \"$149.00\" to \"$99.00\"",
          originalPreview: "$149.00",
          editedPreview: "$99.00",
          enabled: true,
          priority: 100,
          mode: "JSON_PATCH",
          matchType: "GLOB",
          urlPattern: "http://localhost:4000/api/v1/demo/storefront",
          httpMethod: "GET",
          statusCode: 200,
          domSelector: '[data-testid="metric-revenue"]',
          inlinePayload: {
            __resplayerPatch: "paths",
            edits: [{ path: "$.metrics.revenue", value: "$99.00" }],
          },
          version: 1,
        },
      ],
    };

    // 1. Optimistic save immediately followed by reconcileDomPatches must keep "$99.00"
    applyOptimisticElementText(priceEl, "$99.00");
    reconcileDomPatches(root, apiSession);
    expect(priceEl.textContent).toBe("$99.00");

    // 2. Simulate post-reload state where main-hook intercepted fetch (no data-resplayer-original attr)
    priceEl.removeAttribute(ORIGINAL_TEXT_ATTR);
    priceEl.textContent = "$99.00";

    // Flip to Show Original -> immediately restores "$149.00"
    reconcileDomPatches(root, { ...apiSession, livePreviewBypass: true });
    expect(priceEl.textContent).toBe("$149.00");

    // Default initial load pass must NOT mutate pre-hydration SSG fallback "$149.00"
    reconcileDomPatches(root, apiSession);
    expect(priceEl.textContent).toBe("$149.00");

    // Flip back to My Edits (swapApiPreviewOnEnable: true) -> immediately re-applies "$99.00"
    reconcileDomPatches(root, apiSession, { swapApiPreviewOnEnable: true });
    expect(priceEl.textContent).toBe("$99.00");
    expect(priceEl.getAttribute("data-resplayer-patched")).toBe("text");

    // Simulate in-flight fetch resolving late and clobbering textContent back to "$149.00"
    // while data-resplayer-patched="text" remains set -> must immediately re-apply "$99.00"!
    priceEl.textContent = "$149.00";
    reconcileDomPatches(root, apiSession);
    expect(priceEl.textContent).toBe("$99.00");

    // Flip to Show Original -> removes marker and restores "$149.00" cleanly
    reconcileDomPatches(root, { ...apiSession, livePreviewBypass: true });
    expect(priceEl.textContent).toBe("$149.00");
    expect(priceEl.hasAttribute("data-resplayer-patched")).toBe(false);
    // Subsequent non-bypass default pass without marker stays untouched
    reconcileDomPatches(root, apiSession);
    expect(priceEl.textContent).toBe("$149.00");
  });

  it("restores optimistic JSON_PATCH element if its rule is disabled or removed", () => {
    const priceEl = createFakeElement("$149.00", "metric-revenue");
    const root = createFakeRoot({ '[data-testid="metric-revenue"]': priceEl });

    applyOptimisticElementText(priceEl, "$99.00");
    reconcileDomPatches(root, {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s_api",
      rules: [],
    });

    expect(priceEl.textContent).toBe("$149.00");
    expect(priceEl.hasAttribute(ORIGINAL_TEXT_ATTR)).toBe(false);
  });

  it("leaves same-URL login screen untouched when matchOriginalText is true and applies after login mounts", () => {
    const loginHeading = createFakeElement("Sign in to ShopExample", "demo-login-heading", {
      tagName: "H1",
    });
    const sameUrl = "http://localhost:3000/playground/?auth=required";
    const session: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s_auth",
      rules: [
        {
          id: "r_dom_auth",
          sessionId: "s_auth",
          name: 'Changed "Welcome back, Alex" to "Welcome back, VIP"',
          originalPreview: "Welcome back, Alex",
          editedPreview: "Welcome back, VIP",
          enabled: true,
          priority: 100,
          mode: "DOM_PATCH",
          matchType: "GLOB",
          urlPattern: "http://localhost:3000/playground/*",
          httpMethod: "ANY",
          statusCode: 200,
          domSelector: "h1",
          domPatch: {
            selector: "h1",
            action: "setText",
            text: "Welcome back, VIP",
            originalText: "Welcome back, Alex",
            pagePath: "/playground/",
            matchOriginalText: true,
            fallbackTextAnchor: true,
          },
          version: 1,
        },
      ],
    };

    // 1. Logged-out screen at the EXACT same URL stays completely untouched
    const loggedOutRoot = createFakeRoot({ h1: loginHeading });
    const outRes = reconcileDomPatches(loggedOutRoot, session, {}, sameUrl);
    expect(outRes.applied).toBe(0);
    expect(loginHeading.textContent).toBe("Sign in to ShopExample");
    expect(loginHeading.hasAttribute(ORIGINAL_TEXT_ATTR)).toBe(false);

    // 2. Post-login dashboard mounts at the EXACT same URL -> auto-applies DOM_PATCH
    const greetingHeading = createFakeElement("Welcome back, Alex", "private-greeting", {
      tagName: "H1",
    });
    const loggedInRoot = createFakeRoot({ h1: greetingHeading });
    const inRes = reconcileDomPatches(loggedInRoot, session, {}, sameUrl);
    expect(inRes.applied).toBe(1);
    expect(greetingHeading.textContent).toBe("Welcome back, VIP");
    expect(greetingHeading.getAttribute(ORIGINAL_TEXT_ATTR)).toBe("Welcome back, Alex");

    // 3. Different route path skips rule cleanly
    const otherPageHeading = createFakeElement("Welcome back, Alex", undefined, { tagName: "H1" });
    const otherRoot = createFakeRoot({ h1: otherPageHeading });
    const otherRes = reconcileDomPatches(otherRoot, session, {}, "http://localhost:3000/settings/");
    expect(otherRes.applied).toBe(0);
    expect(otherPageHeading.textContent).toBe("Welcome back, Alex");
  });

  it("recovers via smart text-anchor fallback when selector changes while skipping scripts/inputs/HUD", () => {
    const scriptNode = createFakeElement("Welcome back, Alex", undefined, { tagName: "SCRIPT" });
    const inputNode = createFakeElement("Welcome back, Alex", undefined, { tagName: "INPUT" });
    const hudChild = createFakeElement("Welcome back, Alex", undefined, { tagName: "SPAN" });
    const hudRoot = createFakeElement("", undefined, {
      tagName: "DIV",
      id: "resplayer-hud-root",
      children: [hudChild],
    });
    const realLeaf = createFakeElement("Welcome back, Alex", undefined, { tagName: "H2" });
    const wrapper = createFakeElement("Welcome back, Alex", undefined, {
      tagName: "SECTION",
      children: [realLeaf],
    });
    const body = createFakeElement("", undefined, {
      tagName: "BODY",
      children: [scriptNode, inputNode, hudRoot, wrapper],
    });

    const root = createFakeRoot({}, body);
    const session: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s_anchor",
      rules: [
        {
          id: "r_anchor",
          sessionId: "s_anchor",
          name: "Anchor fallback",
          originalPreview: "Welcome back, Alex",
          editedPreview: "Welcome back, VIP",
          enabled: true,
          priority: 100,
          mode: "DOM_PATCH",
          matchType: "GLOB",
          urlPattern: "http://localhost:3000/playground/*",
          httpMethod: "ANY",
          statusCode: 200,
          domSelector: ".old-hashed-class-123",
          domPatch: {
            selector: ".old-hashed-class-123",
            action: "setText",
            text: "Welcome back, VIP",
            originalText: "Welcome back, Alex",
            pagePath: "/playground/",
            matchOriginalText: true,
            fallbackTextAnchor: true,
          },
          version: 1,
        },
      ],
    };

    const res = reconcileDomPatches(root, session, {}, "http://localhost:3000/playground/");
    expect(res.applied).toBe(1);
    expect(realLeaf.textContent).toBe("Welcome back, VIP");
    expect(realLeaf.getAttribute(ORIGINAL_TEXT_ATTR)).toBe("Welcome back, Alex");
    expect(realLeaf.innerHTMLWriteCount).toBe(0);
    // Parent wrapper, script, input, and HUD nodes must remain untouched
    expect(wrapper.textContent).toBe("Welcome back, Alex");
    expect(scriptNode.textContent).toBe("Welcome back, Alex");
    expect(inputNode.textContent).toBe("Welcome back, Alex");
    expect(hudChild.textContent).toBe("Welcome back, Alex");

    // Subsequent reconcile pass protects the anchor-patched element instead of restoring it
    const secondPass = reconcileDomPatches(root, session, {}, "http://localhost:3000/playground/");
    expect(secondPass.restored).toBe(0);
    expect(realLeaf.textContent).toBe("Welcome back, VIP");
  });

  it("triggers reconciliation on SPA history.pushState, popstate, and restores originals on destroy", async () => {
    const greeting = createFakeElement("Welcome back, Alex", "private-greeting", { tagName: "H1" });
    const root = createFakeRoot({ '[data-testid="private-greeting"]': greeting });
    const listeners = new Map<string, Set<() => void>>();

    const originalPushState = vi.fn(function (
      this: { href: string },
      _data: unknown,
      _unused: string,
      url?: string | URL | null
    ) {
      if (typeof url === "string") {
        fakeWin.location.href = new URL(url, fakeWin.location.href).href;
      }
    });
    const originalReplaceState = vi.fn(function (
      _data: unknown,
      _unused: string,
      url?: string | URL | null
    ) {
      if (typeof url === "string") {
        fakeWin.location.href = new URL(url, fakeWin.location.href).href;
      }
    });

    const fakeWin = {
      location: { href: "http://localhost:3000/login/" },
      history: {
        pushState: originalPushState,
        replaceState: originalReplaceState,
      },
      addEventListener(type: string, fn: () => void) {
        const set = listeners.get(type) ?? new Set();
        set.add(fn);
        listeners.set(type, set);
      },
      removeEventListener(type: string, fn: () => void) {
        listeners.get(type)?.delete(fn);
      },
    };

    const fakeDoc = {
      documentElement: null,
      body: null,
      defaultView: fakeWin,
      querySelectorAll: root.querySelectorAll.bind(root),
    } as unknown as Document;

    const engine = createDomPatchEngine(fakeDoc);
    engine.updateSession({
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s_spa",
      rules: [
        {
          id: "r_spa",
          sessionId: "s_spa",
          name: "SPA greeting",
          originalPreview: "Welcome back, Alex",
          editedPreview: "Welcome back, VIP",
          enabled: true,
          priority: 100,
          mode: "DOM_PATCH",
          matchType: "GLOB",
          urlPattern: "http://localhost:3000/dashboard/*",
          httpMethod: "ANY",
          statusCode: 200,
          domSelector: '[data-testid="private-greeting"]',
          domPatch: {
            selector: '[data-testid="private-greeting"]',
            action: "setText",
            text: "Welcome back, VIP",
            originalText: "Welcome back, Alex",
            pagePath: "/dashboard/",
            matchOriginalText: true,
            fallbackTextAnchor: true,
          },
          version: 1,
        },
      ],
    });

    // Still on /login/ -> untouched
    expect(greeting.textContent).toBe("Welcome back, Alex");

    // Client-side pushState -> /dashboard/ -> triggers reconciliation
    fakeWin.history.pushState({}, "", "/dashboard/");
    await Promise.resolve();
    expect(greeting.textContent).toBe("Welcome back, VIP");

    // Client-side popstate back to /login/ -> restores original
    fakeWin.location.href = "http://localhost:3000/login/";
    for (const fn of listeners.get("popstate") ?? []) fn();
    await Promise.resolve();
    expect(greeting.textContent).toBe("Welcome back, Alex");

    // destroy() restores exact original history methods and removes listeners
    engine.destroy();
    expect(fakeWin.history.pushState).toBe(originalPushState);
    expect(fakeWin.history.replaceState).toBe(originalReplaceState);
    expect(listeners.get("popstate")?.size ?? 0).toBe(0);
    expect(listeners.get("hashchange")?.size ?? 0).toBe(0);
  });

  it("extracts and toggles ALL fields in a multi-edit JSON_PATCH rule cleanly", () => {
    const balanceEl = createFakeElement("$12,450.00", "private-balance");
    const planEl = createFakeElement("Starter", "private-plan");
    const root = createFakeRoot({
      '[data-testid="private-balance"]': balanceEl,
      '[data-testid="private-plan"]': planEl,
    });

    const multiRule = {
      id: "r_multi_json",
      sessionId: "s_multi",
      name: "Edited 2 items on /api/v1/demo/private-dashboard",
      originalPreview: "$12,450.00",
      editedPreview: "Enterprise",
      enabled: true,
      priority: 100,
      mode: "JSON_PATCH" as const,
      matchType: "GLOB" as const,
      urlPattern: "http://localhost:4000/api/v1/demo/private-dashboard",
      httpMethod: "GET",
      statusCode: 200,
      domSelector: '[data-testid="private-plan"]',
      inlinePayload: {
        __resplayerPatch: "paths" as const,
        edits: [
          {
            path: "$.metrics.balance",
            value: "$48,900.00",
            originalPreview: "$12,450.00",
            editedPreview: "$48,900.00",
            domSelector: '[data-testid="private-balance"]',
          },
          {
            path: "$.account.plan",
            value: "Enterprise",
            originalPreview: "Starter",
            editedPreview: "Enterprise",
            domSelector: '[data-testid="private-plan"]',
          },
        ],
      },
      version: 2,
    };

    expect(getPreviewSwapPairs(multiRule)).toEqual([
      {
        selector: '[data-testid="private-balance"]',
        originalPreview: "$12,450.00",
        editedPreview: "$48,900.00",
      },
      {
        selector: '[data-testid="private-plan"]',
        originalPreview: "Starter",
        editedPreview: "Enterprise",
      },
    ]);

    const session: ActiveSessionSnapshot = {
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s_multi",
      rules: [multiRule],
    };

    // Simulate post-reload intercepted state (both fields edited, no data-resplayer-original yet)
    balanceEl.textContent = "$48,900.00";
    planEl.textContent = "Enterprise";

    // Flip to Show Original -> BOTH fields revert immediately
    reconcileDomPatches(root, { ...session, livePreviewBypass: true });
    expect(balanceEl.textContent).toBe("$12,450.00");
    expect(planEl.textContent).toBe("Starter");

    // Flip back to My Edits (swapApiPreviewOnEnable: true) -> BOTH fields swap immediately
    reconcileDomPatches(root, session, { swapApiPreviewOnEnable: true });
    expect(balanceEl.textContent).toBe("$48,900.00");
    expect(planEl.textContent).toBe("Enterprise");
    expect(balanceEl.getAttribute(PATCHED_MARKER_ATTR)).toBe("text");
    expect(planEl.getAttribute(PATCHED_MARKER_ATTR)).toBe("text");

    // Simulate late fetch clobbering BOTH fields back to originals -> both recover automatically
    balanceEl.textContent = "$12,450.00";
    planEl.textContent = "Starter";
    reconcileDomPatches(root, session);
    expect(balanceEl.textContent).toBe("$48,900.00");
    expect(planEl.textContent).toBe("Enterprise");
  });
});
