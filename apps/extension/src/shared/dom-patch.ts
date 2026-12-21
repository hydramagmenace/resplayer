import {
  isJsonPathPatchEnvelope,
  matchUrl,
  type ActiveSessionSnapshot,
  type DomPatchConfig,
  type SerializedOverrideRule,
} from "@resplayer/shared";

export const ORIGINAL_TEXT_ATTR = "data-resplayer-original";
export const ORIGINAL_DISPLAY_ATTR = "data-resplayer-original-display";
export const PATCHED_MARKER_ATTR = "data-resplayer-patched";

const ANCHOR_SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "INPUT",
  "TEXTAREA",
  "SELECT",
  "OPTION",
  "TEMPLATE",
  "SVG",
  "PATH",
]);

/**
 * Minimal subset of DOM interfaces so DOM_PATCH logic is 100% unit-testable in Node.
 */
export interface PatchableElement {
  textContent: string | null;
  tagName?: string;
  id?: string;
  children?: ArrayLike<PatchableElement>;
  parentElement?: PatchableElement | null;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  hasAttribute(name: string): boolean;
  style?: { display: string };
}

export interface PatchableRoot {
  body?: PatchableElement | null;
  querySelectorAll(selector: string): ArrayLike<PatchableElement>;
}

export interface PreviewSwapPair {
  selector: string;
  originalPreview: string;
  editedPreview: string;
}

function isInsideHudRoot(el: PatchableElement): boolean {
  let cur: PatchableElement | null | undefined = el;
  while (cur) {
    if (cur.id === "resplayer-hud-root") return true;
    cur = cur.parentElement;
  }
  return false;
}

function elementMatchesAnchorText(el: PatchableElement, targetTrimmed: string): boolean {
  const savedOriginal = el.getAttribute(ORIGINAL_TEXT_ATTR);
  if (savedOriginal !== null && savedOriginal.trim() === targetTrimmed) {
    return true;
  }
  return (el.textContent ?? "").trim() === targetTrimmed;
}

/**
 * Safely locates the deepest (leaf) text-bearing elements inside `root.body`
 * matching an exact trimmed original text string (or matching saved
 * `data-resplayer-original`). Never reads or writes `innerHTML`.
 */
function findTextAnchorElements(
  root: PatchableRoot,
  targetOriginal: string,
  matchAll: boolean
): PatchableElement[] {
  const targetTrimmed = targetOriginal.trim();
  if (targetTrimmed.length < 2) return [];

  const matches: PatchableElement[] = [];

  if (root.body) {
    const visit = (el: PatchableElement): boolean => {
      if (!el) return false;
      if (el.id === "resplayer-hud-root") return false;
      const tag = (el.tagName ?? "").toUpperCase();
      if (tag && ANCHOR_SKIP_TAGS.has(tag)) return false;

      let childMatched = false;
      const children = el.children;
      if (children && children.length > 0) {
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (child && visit(child)) {
            childMatched = true;
            if (!matchAll && matches.length >= 1) {
              return true;
            }
          }
        }
      }

      if (!childMatched && el !== root.body && elementMatchesAnchorText(el, targetTrimmed)) {
        matches.push(el);
        return true;
      }

      return childMatched;
    };

    visit(root.body);
    return matches;
  }

  // Fallback for lightweight mocks without `.body`
  let all: ArrayLike<PatchableElement>;
  try {
    all = root.querySelectorAll("*");
  } catch {
    return [];
  }

  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (!el || isInsideHudRoot(el)) continue;
    const tag = (el.tagName ?? "").toUpperCase();
    if (tag && ANCHOR_SKIP_TAGS.has(tag)) continue;

    if (!elementMatchesAnchorText(el, targetTrimmed)) continue;

    const children = el.children;
    let hasMatchingChild = false;
    if (children && children.length > 0) {
      for (let c = 0; c < children.length; c++) {
        const child = children[c];
        if (child && elementMatchesAnchorText(child, targetTrimmed)) {
          hasMatchingChild = true;
          break;
        }
      }
    }

    if (!hasMatchingChild) {
      matches.push(el);
      if (!matchAll) break;
    }
  }

  return matches;
}

function matchesExpectedOriginal(el: PatchableElement, expectedOriginal: string): boolean {
  const savedOriginal = el.getAttribute(ORIGINAL_TEXT_ATTR);
  if (savedOriginal !== null) {
    return savedOriginal.trim() === expectedOriginal;
  }
  return (el.textContent ?? "").trim() === expectedOriginal;
}

/**
 * Applies a single DomPatchConfig safely using strictly `textContent`
 * (NEVER `innerHTML`), preserving original text inside `data-resplayer-original`.
 * Enforces `matchOriginalText` safety and optional `fallbackTextAnchor` recovery.
 */
export function applySingleDomPatch(
  root: PatchableRoot,
  patch: DomPatchConfig
): number {
  if (!patch || !patch.selector) return 0;

  let nodes: PatchableElement[] = [];
  try {
    const queried = root.querySelectorAll(patch.selector);
    for (let i = 0; i < queried.length; i++) {
      const node = queried[i];
      if (node) nodes.push(node);
    }
  } catch {
    nodes = [];
  }

  const trimmedOriginal =
    typeof patch.originalText === "string" ? patch.originalText.trim() : "";
  const requireOriginalMatch = Boolean(patch.matchOriginalText && trimmedOriginal.length > 0);

  if (
    nodes.length === 0 &&
    patch.fallbackTextAnchor &&
    trimmedOriginal.length >= 2 &&
    (patch.action === "setText" || patch.action === "replaceText")
  ) {
    nodes = findTextAnchorElements(root, trimmedOriginal, Boolean(patch.matchAll));
  }

  if (nodes.length === 0) return 0;

  let applied = 0;

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    if (!el) continue;

    if (requireOriginalMatch && !matchesExpectedOriginal(el, trimmedOriginal)) {
      continue;
    }

    if (patch.action === "setText" && typeof patch.text === "string") {
      if (!el.hasAttribute(ORIGINAL_TEXT_ATTR)) {
        el.setAttribute(ORIGINAL_TEXT_ATTR, el.textContent ?? "");
      }
      if (el.textContent !== patch.text) {
        el.textContent = patch.text;
      }
      el.setAttribute(PATCHED_MARKER_ATTR, "text");
      applied += 1;
      if (!patch.matchAll) break;
      continue;
    }

    if (
      patch.action === "replaceText" &&
      typeof patch.originalText === "string" &&
      typeof patch.text === "string"
    ) {
      const current = el.textContent ?? "";
      if (!el.hasAttribute(ORIGINAL_TEXT_ATTR)) {
        el.setAttribute(ORIGINAL_TEXT_ATTR, current);
      }
      const next = current.includes(patch.originalText)
        ? current.replaceAll(patch.originalText, patch.text)
        : patch.text;
      if (current !== next) {
        el.textContent = next;
      }
      el.setAttribute(PATCHED_MARKER_ATTR, "text");
      applied += 1;
      if (!patch.matchAll) break;
      continue;
    }

    if (patch.action === "hide" && el.style) {
      if (!el.hasAttribute(ORIGINAL_DISPLAY_ATTR)) {
        el.setAttribute(ORIGINAL_DISPLAY_ATTR, el.style.display ?? "");
      }
      el.style.display = "none";
      el.setAttribute(PATCHED_MARKER_ATTR, "hide");
      applied += 1;
      if (!patch.matchAll) break;
      continue;
    }

    if (patch.action === "show" && el.style) {
      if (el.hasAttribute(ORIGINAL_DISPLAY_ATTR)) {
        el.style.display = el.getAttribute(ORIGINAL_DISPLAY_ATTR) ?? "";
        el.removeAttribute(ORIGINAL_DISPLAY_ATTR);
      } else if (el.style.display === "none") {
        el.style.display = "";
      }
      el.removeAttribute(PATCHED_MARKER_ATTR);
      applied += 1;
      if (!patch.matchAll) break;
      continue;
    }
  }

  return applied;
}

/**
 * Restores every element patched by RespLayer back to its exact saved original text/display.
 */
export function restoreOriginalDom(root: PatchableRoot): number {
  let restored = 0;

  const textPatched = root.querySelectorAll(`[${ORIGINAL_TEXT_ATTR}]`);
  for (let i = 0; i < textPatched.length; i++) {
    const el = textPatched[i];
    if (!el) continue;
    const orig = el.getAttribute(ORIGINAL_TEXT_ATTR);
    if (orig !== null && el.textContent !== orig) {
      el.textContent = orig;
    }
    el.removeAttribute(ORIGINAL_TEXT_ATTR);
    el.removeAttribute(PATCHED_MARKER_ATTR);
    restored += 1;
  }

  const displayPatched = root.querySelectorAll(`[${ORIGINAL_DISPLAY_ATTR}]`);
  for (let i = 0; i < displayPatched.length; i++) {
    const el = displayPatched[i];
    if (!el) continue;
    const origDisplay = el.getAttribute(ORIGINAL_DISPLAY_ATTR) ?? "";
    if (el.style) {
      el.style.display = origDisplay;
    }
    el.removeAttribute(ORIGINAL_DISPLAY_ATTR);
    el.removeAttribute(PATCHED_MARKER_ATTR);
    restored += 1;
  }

  return restored;
}

/**
 * Applies optimistic text update for a single element right when the user clicks Save,
 * preserving `data-resplayer-original` so flipping to "Show Original" restores cleanly.
 */
export function applyOptimisticElementText(
  el: PatchableElement,
  newText: string
): void {
  if (!el.hasAttribute(ORIGINAL_TEXT_ATTR)) {
    el.setAttribute(ORIGINAL_TEXT_ATTR, el.textContent ?? "");
  }
  el.textContent = newText;
  el.setAttribute(PATCHED_MARKER_ATTR, "text");
}

/**
 * Extracts all `(selector, originalPreview, editedPreview)` swap pairs for a rule.
 * Supports multi-edit `JSON_PATCH` envelopes cleanly while falling back to rule-level metadata.
 */
export function getPreviewSwapPairs(rule: SerializedOverrideRule): PreviewSwapPair[] {
  if (!rule || rule.mode === "PASS_THROUGH") {
    return [];
  }

  if (isJsonPathPatchEnvelope(rule.inlinePayload)) {
    const pairs: PreviewSwapPair[] = [];
    for (const edit of rule.inlinePayload.edits) {
      if (
        edit &&
        typeof edit.domSelector === "string" &&
        edit.domSelector.trim().length > 0 &&
        typeof edit.originalPreview === "string" &&
        typeof edit.editedPreview === "string" &&
        edit.originalPreview !== edit.editedPreview
      ) {
        pairs.push({
          selector: edit.domSelector.trim(),
          originalPreview: edit.originalPreview,
          editedPreview: edit.editedPreview,
        });
      }
    }
    if (pairs.length > 0) {
      return pairs;
    }
  }

  const selector = rule.domPatch?.selector ?? rule.domSelector ?? "";
  if (
    selector &&
    typeof rule.originalPreview === "string" &&
    typeof rule.editedPreview === "string" &&
    rule.originalPreview !== rule.editedPreview
  ) {
    return [
      {
        selector,
        originalPreview: rule.originalPreview,
        editedPreview: rule.editedPreview,
      },
    ];
  }

  return [];
}

function doesDomRuleMatchUrl(rule: SerializedOverrideRule, currentUrl?: string): boolean {
  const pattern = rule.urlPattern?.trim();
  if (!pattern || pattern === "*") return true;
  if (!currentUrl) return true;
  return matchUrl(pattern, currentUrl, rule.matchType || "GLOB");
}

function getDomPatchRules(
  session: ActiveSessionSnapshot | null,
  currentUrl?: string
): SerializedOverrideRule[] {
  if (!session || !session.enabled || session.livePreviewBypass) {
    return [];
  }
  return session.rules.filter(
    (r) =>
      r.enabled &&
      r.mode === "DOM_PATCH" &&
      ((r.domPatch !== null && r.domPatch !== undefined) || Boolean(r.domSelector)) &&
      doesDomRuleMatchUrl(r, currentUrl)
  );
}

function getPreviewSwapRules(
  session: ActiveSessionSnapshot | null,
  currentUrl?: string
): SerializedOverrideRule[] {
  if (!session || !session.enabled) {
    return [];
  }
  return session.rules.filter(
    (r) =>
      r.enabled &&
      r.mode !== "PASS_THROUGH" &&
      (r.mode !== "DOM_PATCH" || doesDomRuleMatchUrl(r, currentUrl)) &&
      getPreviewSwapPairs(r).length > 0
  );
}

function getApiPreviewSwapRules(session: ActiveSessionSnapshot | null): SerializedOverrideRule[] {
  return getPreviewSwapRules(session).filter(
    (r) => r.mode === "JSON_PATCH" || r.mode === "FULL_REPLACE"
  );
}

/**
 * Safely swaps visible text between `originalPreview` and `editedPreview` strictly
 * via `textContent` when the current element text matches `expectedCurrent`.
 * Enables instant 0ms Show Original <-> My Edits toggles even after a page reload
 * where main-hook intercepted fetch directly before React rendered.
 */
function swapMatchingPreviewText(
  root: PatchableRoot,
  selector: string,
  expectedCurrent: string,
  nextText: string,
  recordOriginal: string | null,
  onlyAlreadyPatched = false
): number {
  let nodes: ArrayLike<PatchableElement>;
  try {
    nodes = root.querySelectorAll(selector);
  } catch {
    return 0;
  }

  let changed = 0;
  const expectedTrimmed = expectedCurrent.trim();
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    if (!el) continue;
    if (onlyAlreadyPatched && el.getAttribute(PATCHED_MARKER_ATTR) !== "text") continue;
    const currentTrimmed = (el.textContent ?? "").trim();
    if (currentTrimmed !== expectedTrimmed) continue;

    if (recordOriginal !== null) {
      if (!el.hasAttribute(ORIGINAL_TEXT_ATTR)) {
        el.setAttribute(ORIGINAL_TEXT_ATTR, el.textContent ?? recordOriginal);
      }
      el.setAttribute(PATCHED_MARKER_ATTR, "text");
    } else {
      el.removeAttribute(ORIGINAL_TEXT_ATTR);
      el.removeAttribute(PATCHED_MARKER_ATTR);
    }

    el.textContent = nextText;
    changed += 1;
  }
  return changed;
}

/**
 * Immediately swaps visible preview text for a single rule (including every field
 * in a multi-edit `JSON_PATCH`) when toggling it on/off or deleting it from the drawer.
 */
export function applyRulePreviewSwap(
  root: PatchableRoot,
  rule: SerializedOverrideRule,
  enabled: boolean
): number {
  const pairs = getPreviewSwapPairs(rule);
  if (pairs.length === 0) return 0;

  let changed = 0;
  for (const pair of pairs) {
    if (enabled) {
      changed += swapMatchingPreviewText(
        root,
        pair.selector,
        pair.originalPreview,
        pair.editedPreview,
        pair.originalPreview
      );
    } else {
      changed += swapMatchingPreviewText(
        root,
        pair.selector,
        pair.editedPreview,
        pair.originalPreview,
        null
      );
    }
  }
  return changed;
}

export interface ReconcileDomOptions {
  /**
   * When true (flipping back from Show Original -> My Edits), swaps visible
   * `originalPreview` text to `editedPreview` for enabled API rules immediately.
   * Defaults to false so initial page load never mutates pre-hydration SSG HTML.
   */
  swapApiPreviewOnEnable?: boolean;
}

/**
 * Applies active DOM_PATCH rules in a single pass, preserves optimistic API edit
 * text nodes for enabled JSON_PATCH/FULL_REPLACE rules (including multi-edit envelopes),
 * skips DOM_PATCH rules whose `urlPattern` doesn't match `currentUrl`, and swaps preview
 * text immediately when toggling Show Original <-> My Edits.
 */
export function reconcileDomPatches(
  root: PatchableRoot,
  session: ActiveSessionSnapshot | null,
  options: ReconcileDomOptions = {},
  currentUrl: string | undefined = typeof window !== "undefined" ? window.location.href : undefined
): { applied: number; restored: number } {
  if (!session || !session.enabled || session.livePreviewBypass) {
    let restored = restoreOriginalDom(root);

    // After reload, API-intercepted values may lack data-resplayer-original;
    // swap every matching editedPreview -> originalPreview immediately for instant Show Original.
    if (session?.livePreviewBypass) {
      for (const rule of getPreviewSwapRules(session, currentUrl)) {
        for (const pair of getPreviewSwapPairs(rule)) {
          restored += swapMatchingPreviewText(
            root,
            pair.selector,
            pair.editedPreview,
            pair.originalPreview,
            null
          );
        }
      }
    }
    return { applied: 0, restored };
  }

  const activeDomRules = getDomPatchRules(session, currentUrl);
  const activeApiPreviewRules = getApiPreviewSwapRules(session);

  // Protect elements belonging to ANY enabled matching rule (DOM_PATCH, JSON_PATCH, or FULL_REPLACE)
  const protectedElements = new Set<PatchableElement>();
  const addProtectedSelector = (selector: string) => {
    if (!selector) return;
    try {
      const matched = root.querySelectorAll(selector);
      for (let i = 0; i < matched.length; i++) {
        const el = matched[i];
        if (el) protectedElements.add(el);
      }
    } catch {
      // Ignore malformed selectors
    }
  };

  for (const rule of activeDomRules) {
    const selector = rule.domPatch?.selector ?? rule.domSelector ?? "";
    let selectorCount = 0;
    if (selector) {
      try {
        const matched = root.querySelectorAll(selector);
        selectorCount = matched.length;
        const requireOrig = Boolean(
          rule.domPatch?.matchOriginalText &&
            typeof rule.domPatch.originalText === "string" &&
            rule.domPatch.originalText.trim().length > 0
        );
        const expectedOrig = requireOrig ? rule.domPatch!.originalText!.trim() : "";
        for (let i = 0; i < matched.length; i++) {
          const el = matched[i];
          if (!el) continue;
          if (!requireOrig || matchesExpectedOriginal(el, expectedOrig)) {
            protectedElements.add(el);
          }
        }
      } catch {
        selectorCount = 0;
      }
    }

    if (
      selectorCount === 0 &&
      rule.domPatch?.fallbackTextAnchor &&
      typeof rule.domPatch.originalText === "string" &&
      rule.domPatch.originalText.trim().length >= 2
    ) {
      for (const anchorEl of findTextAnchorElements(root, rule.domPatch.originalText.trim(), true)) {
        protectedElements.add(anchorEl);
      }
    }
  }

  for (const rule of session.rules) {
    if (!rule.enabled || rule.mode === "PASS_THROUGH" || rule.mode === "DOM_PATCH") continue;
    const pairs = getPreviewSwapPairs(rule);
    if (pairs.length > 0) {
      for (const pair of pairs) {
        addProtectedSelector(pair.selector);
      }
    } else {
      addProtectedSelector(rule.domPatch?.selector ?? rule.domSelector ?? "");
    }
  }

  // Restore ONLY elements whose rule was removed, disabled, or no longer matches current URL/text
  let restored = 0;
  const textPatched = root.querySelectorAll(`[${ORIGINAL_TEXT_ATTR}]`);
  const toRestore: PatchableElement[] = [];
  for (let i = 0; i < textPatched.length; i++) {
    const el = textPatched[i];
    if (el && !protectedElements.has(el)) {
      toRestore.push(el);
    }
  }
  for (const el of toRestore) {
    const orig = el.getAttribute(ORIGINAL_TEXT_ATTR);
    if (orig !== null && el.textContent !== orig) {
      el.textContent = orig;
    }
    el.removeAttribute(ORIGINAL_TEXT_ATTR);
    el.removeAttribute(PATCHED_MARKER_ATTR);
    restored += 1;
  }

  let applied = 0;
  for (const rule of activeDomRules) {
    const patch: DomPatchConfig | null =
      rule.domPatch ??
      (rule.domSelector && typeof rule.editedPreview === "string"
        ? {
            selector: rule.domSelector,
            action: "setText",
            text: rule.editedPreview,
            originalText: rule.originalPreview ?? undefined,
          }
        : null);
    if (patch) {
      applied += applySingleDomPatch(root, patch);
    }
  }

  // On explicit enable/IMPORT_EDITS swap all matching API preview elements; on regular
  // passes only re-apply to elements already marked `data-resplayer-patched="text"` so
  // in-flight fetches cannot clobber imported/optimistic edits while SSR/SSG stays untouched.
  const swapAll = Boolean(options.swapApiPreviewOnEnable);
  for (const rule of activeApiPreviewRules) {
    for (const pair of getPreviewSwapPairs(rule)) {
      applied += swapMatchingPreviewText(
        root,
        pair.selector,
        pair.originalPreview,
        pair.editedPreview,
        pair.originalPreview,
        !swapAll
      );
    }
  }

  return { applied, restored };
}

export interface DomPatchEngine {
  updateSession(session: ActiveSessionSnapshot | null, options?: ReconcileDomOptions): void;
  restore(): void;
  destroy(): void;
}

/**
 * Installs a MutationObserver- and SPA history-backed DOM_PATCH engine on the live document.
 * Safely guards against self-triggered observer loops and restores history hooks on `destroy()`.
 */
export function createDomPatchEngine(doc: Document): DomPatchEngine {
  let currentSession: ActiveSessionSnapshot | null = null;
  let apiSwapActivated = false;
  let applying = false;
  let observer: MutationObserver | null = null;
  let scheduled = false;

  const win = doc.defaultView ?? (typeof window !== "undefined" ? window : null);
  const getHref = (): string | undefined => {
    try {
      return win?.location?.href;
    } catch {
      return undefined;
    }
  };

  const runPass = (options?: ReconcileDomOptions) => {
    if (applying) return;
    applying = true;
    try {
      reconcileDomPatches(doc as unknown as PatchableRoot, currentSession, options, getHref());
    } finally {
      applying = false;
    }
  };

  const schedulePass = () => {
    if (scheduled || applying) return;
    if (!currentSession || !currentSession.enabled || currentSession.livePreviewBypass) return;
    const hasAnyDomRules = currentSession.rules.some(
      (r) =>
        r.enabled &&
        r.mode === "DOM_PATCH" &&
        ((r.domPatch !== null && r.domPatch !== undefined) || Boolean(r.domSelector))
    );
    const hasApiRules = getApiPreviewSwapRules(currentSession).length > 0;
    if (!hasAnyDomRules && !hasApiRules) return;

    scheduled = true;
    const exec = () => {
      scheduled = false;
      runPass({ swapApiPreviewOnEnable: apiSwapActivated });
    };
    if (typeof queueMicrotask === "function") {
      queueMicrotask(exec);
    } else {
      Promise.resolve().then(exec);
    }
  };

  const startObserver = () => {
    if (observer || typeof MutationObserver === "undefined") return;
    const target = doc.documentElement || doc.body;
    if (!target) return;
    observer = new MutationObserver(() => {
      schedulePass();
    });
    observer.observe(target, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  };

  // SPA navigation lifecycle: popstate, hashchange, history.pushState, history.replaceState
  const onRouteChange = () => {
    schedulePass();
  };

  let rawPushState: History["pushState"] | null = null;
  let rawReplaceState: History["replaceState"] | null = null;
  let wrappedPushState: History["pushState"] | null = null;
  let wrappedReplaceState: History["replaceState"] | null = null;
  const historyObj = win?.history ?? null;

  if (win) {
    win.addEventListener("popstate", onRouteChange);
    win.addEventListener("hashchange", onRouteChange);
  }

  if (historyObj && typeof historyObj.pushState === "function") {
    rawPushState = historyObj.pushState;
    const savedPush = rawPushState;
    wrappedPushState = function patchedPushState(
      data: unknown,
      unused: string,
      url?: string | URL | null
    ) {
      const result = savedPush.call(historyObj, data, unused, url);
      onRouteChange();
      return result;
    };
    historyObj.pushState = wrappedPushState;
  }

  if (historyObj && typeof historyObj.replaceState === "function") {
    rawReplaceState = historyObj.replaceState;
    const savedReplace = rawReplaceState;
    wrappedReplaceState = function patchedReplaceState(
      data: unknown,
      unused: string,
      url?: string | URL | null
    ) {
      const result = savedReplace.call(historyObj, data, unused, url);
      onRouteChange();
      return result;
    };
    historyObj.replaceState = wrappedReplaceState;
  }

  startObserver();

  return {
    updateSession(nextSession, options) {
      const prevWasBypass = Boolean(currentSession?.livePreviewBypass);
      const nextIsBypass = Boolean(nextSession?.livePreviewBypass);
      const hadDomRules = getDomPatchRules(currentSession, getHref()).length > 0;
      const shouldActivateApiSwap =
        Boolean(options?.swapApiPreviewOnEnable) || (prevWasBypass && !nextIsBypass);

      // Restore originals cleanly before re-applying when exiting active DOM_PATCH state or toggling bypass
      if (
        hadDomRules &&
        (nextIsBypass || !nextSession || !nextSession.enabled || prevWasBypass !== nextIsBypass)
      ) {
        applying = true;
        try {
          restoreOriginalDom(doc as unknown as PatchableRoot);
        } finally {
          applying = false;
        }
      }

      currentSession = nextSession;
      if (
        !nextSession ||
        !nextSession.enabled ||
        nextIsBypass ||
        getApiPreviewSwapRules(nextSession).length === 0
      ) {
        apiSwapActivated = false;
      } else if (shouldActivateApiSwap) {
        apiSwapActivated = true;
      }
      startObserver();
      runPass({
        swapApiPreviewOnEnable: shouldActivateApiSwap,
      });
    },
    restore() {
      apiSwapActivated = false;
      applying = true;
      try {
        restoreOriginalDom(doc as unknown as PatchableRoot);
      } finally {
        applying = false;
      }
    },
    destroy() {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (win) {
        win.removeEventListener("popstate", onRouteChange);
        win.removeEventListener("hashchange", onRouteChange);
      }
      if (historyObj) {
        if (rawPushState && wrappedPushState && historyObj.pushState === wrappedPushState) {
          historyObj.pushState = rawPushState;
        }
        if (
          rawReplaceState &&
          wrappedReplaceState &&
          historyObj.replaceState === wrappedReplaceState
        ) {
          historyObj.replaceState = rawReplaceState;
        }
      }
      rawPushState = null;
      rawReplaceState = null;
      wrappedPushState = null;
      wrappedReplaceState = null;
      apiSwapActivated = false;
      currentSession = null;
    },
  };
}
