import {
  coerceEditedValue,
  isJsonPathPatchEnvelope,
  setAtJsonPath,
  type ActiveSessionSnapshot,
  type AutoTraceMatch,
  type JsonPathEdit,
  type JsonPathPatchEnvelope,
  type SerializedOverrideRule,
} from "@resplayer/shared";

export interface BuildRuleInput {
  sessionId: string;
  originalText: string;
  newText: string;
  lockFullReplace: boolean;
  matches: AutoTraceMatch[];
  domSelector: string;
  existingRules?: SerializedOverrideRule[];
  pageUrl?: string;
}

export interface BuildRuleResult {
  rule: SerializedOverrideRule;
  source: "JSON_PATCH" | "FULL_REPLACE" | "DOM_PATCH";
  matchedPath?: string;
  matchedUrl?: string;
  mergedIntoExisting: boolean;
}

function makeRuleId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `rule_${prefix}_${Date.now().toString(36)}_${rand}`;
}

function truncateLabel(value: string, maxLen = 28): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function formatRuleName(originalText: string, newText: string): string {
  return `Changed "${truncateLabel(originalText)}" to "${truncateLabel(newText)}"`;
}

function makeFriendlyPreview(original: string, edited: string): {
  originalPreview: string;
  editedPreview: string;
} {
  return {
    originalPreview: original.trim(),
    editedPreview: edited.trim(),
  };
}

/**
 * Selects the highest-confidence Auto-Trace match for a clicked page value.
 * Prefers exact display matches (e.g. "$149.00" string) over derived numeric cents.
 */
export function selectBestAutoTraceMatch(matches: AutoTraceMatch[]): AutoTraceMatch | null {
  if (!matches || matches.length === 0) return null;
  const sorted = [...matches].sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    if (b.entry.timestamp !== a.entry.timestamp) return b.entry.timestamp - a.entry.timestamp;
    return a.jsonPath.length - b.jsonPath.length;
  });
  const best = sorted[0];
  return best && best.confidence >= 0.8 ? best : null;
}

function parsePageUrl(pageUrl?: string): { urlPattern: string; pagePath?: string } {
  if (!pageUrl || !pageUrl.trim()) {
    return { urlPattern: "*" };
  }
  try {
    const parsed = new URL(pageUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { urlPattern: "*" };
    }
    const pathname = parsed.pathname || "/";
    return {
      urlPattern: `${parsed.origin}${pathname}*`,
      pagePath: pathname,
    };
  } catch {
    return { urlPattern: "*" };
  }
}

/**
 * Merges a new JSON path edit into an existing JSON_PATCH rule targeting the same endpoint
 * (important because matchRule() applies the first matching rule for a request URL).
 */
function mergeJsonPathEdit(
  existing: SerializedOverrideRule,
  nextEdit: JsonPathEdit
): SerializedOverrideRule {
  let existingEdits: JsonPathEdit[] = [];
  if (isJsonPathPatchEnvelope(existing.inlinePayload)) {
    existingEdits = existing.inlinePayload.edits.map((e, idx, arr) => {
      if (
        arr.length === 1 &&
        e.originalPreview === undefined &&
        e.editedPreview === undefined &&
        !e.domSelector &&
        (existing.originalPreview || existing.editedPreview || existing.domSelector)
      ) {
        return {
          ...e,
          ...(typeof existing.originalPreview === "string"
            ? { originalPreview: existing.originalPreview }
            : {}),
          ...(typeof existing.editedPreview === "string"
            ? { editedPreview: existing.editedPreview }
            : {}),
          ...(existing.domSelector ? { domSelector: existing.domSelector } : {}),
        };
      }
      return e;
    });
  }

  const prevSamePath = existingEdits.find((e) => e.path === nextEdit.path);
  const mergedEdit: JsonPathEdit = {
    path: nextEdit.path,
    value: nextEdit.value,
    ...(prevSamePath?.originalPreview !== undefined || nextEdit.originalPreview !== undefined
      ? { originalPreview: prevSamePath?.originalPreview ?? nextEdit.originalPreview }
      : {}),
    ...(nextEdit.editedPreview !== undefined ? { editedPreview: nextEdit.editedPreview } : {}),
    ...(nextEdit.domSelector || prevSamePath?.domSelector
      ? { domSelector: nextEdit.domSelector ?? prevSamePath?.domSelector }
      : {}),
  };

  const edits = existingEdits.filter((e) => e.path !== nextEdit.path);
  edits.push(mergedEdit);

  const envelope: JsonPathPatchEnvelope = {
    __resplayerPatch: "paths",
    edits,
  };

  return {
    ...existing,
    enabled: true,
    inlinePayload: envelope,
    version: (existing.version ?? 1) + 1,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeMethod(method: string | undefined): string {
  return (method || "ANY").toUpperCase();
}

/**
 * Builds a persistent rule from an inline Magic Click-to-Edit interaction:
 * - If Auto-Trace matched a recent JSON API response:
 *   - `lockFullReplace = true` -> FULL_REPLACE with cloned response body + edited value
 *   - `lockFullReplace = false` -> JSON_PATCH using `{ __resplayerPatch: "paths", edits }`
 * - Otherwise -> safe `DOM_PATCH` (`replaceText` / `setText`) fallback using resilient selector.
 */
export function buildRuleFromEdit(input: BuildRuleInput): BuildRuleResult {
  const {
    sessionId,
    originalText,
    newText,
    lockFullReplace,
    matches,
    domSelector,
    existingRules = [],
    pageUrl,
  } = input;

  const { originalPreview, editedPreview } = makeFriendlyPreview(originalText, newText);
  const name = formatRuleName(originalText, newText);
  const bestMatch = selectBestAutoTraceMatch(matches);

  if (bestMatch) {
    const httpMethod = normalizeMethod(bestMatch.entry.method);
    const urlPattern = bestMatch.suggestedPattern;
    const matchType = bestMatch.entry.graphqlOperation ? "GRAPHQL_OPERATION" : "GLOB";
    const graphqlOperation = bestMatch.entry.graphqlOperation ?? null;
    const coerced = coerceEditedValue(bestMatch.matchedValue, newText, originalText);

    // Check if an existing API rule already targets this exact endpoint + method
    const existingApiRule = existingRules.find((r) => {
      if (r.mode !== "JSON_PATCH" && r.mode !== "FULL_REPLACE") return false;
      if (normalizeMethod(r.httpMethod) !== httpMethod) return false;
      if (graphqlOperation && r.matchType === "GRAPHQL_OPERATION") {
        return r.graphqlOperation === graphqlOperation;
      }
      return r.urlPattern === urlPattern;
    });

    if (lockFullReplace) {
      const baseBody =
        existingApiRule?.mode === "FULL_REPLACE" &&
        existingApiRule.inlinePayload &&
        typeof existingApiRule.inlinePayload === "object"
          ? existingApiRule.inlinePayload
          : bestMatch.entry.body;

      let frozenPayload: unknown = baseBody;
      try {
        frozenPayload = setAtJsonPath(baseBody, bestMatch.jsonPath, coerced);
      } catch {
        frozenPayload = baseBody;
      }

      const rule: SerializedOverrideRule = {
        id: existingApiRule?.id ?? makeRuleId("full"),
        sessionId,
        name,
        originalPreview: existingApiRule?.originalPreview ?? originalPreview,
        editedPreview,
        enabled: true,
        priority: existingApiRule?.priority ?? 100,
        mode: "FULL_REPLACE",
        matchType,
        urlPattern,
        httpMethod,
        graphqlOperation,
        statusCode: existingApiRule?.statusCode ?? (bestMatch.entry.status || 200),
        responseHeaders: existingApiRule?.responseHeaders ?? {
          "content-type": "application/json; charset=utf-8",
        },
        inlinePayload: frozenPayload,
        latencyMs: existingApiRule?.latencyMs ?? 0,
        // Keep selector metadata so optimistic DOM updates & Reset work seamlessly
        domSelector,
        domPatch: {
          selector: domSelector,
          action: "setText",
          text: newText,
          originalText: originalPreview,
        },
        version: existingApiRule ? existingApiRule.version + 1 : 1,
        updatedAt: new Date().toISOString(),
      };

      return {
        rule,
        source: "FULL_REPLACE",
        matchedPath: bestMatch.jsonPath,
        matchedUrl: bestMatch.entry.url,
        mergedIntoExisting: Boolean(existingApiRule),
      };
    }

    // Preferred mode: JSON_PATCH (keeps live server data, swaps only edited fields)
    if (existingApiRule && existingApiRule.mode === "JSON_PATCH") {
      const merged = mergeJsonPathEdit(existingApiRule, {
        path: bestMatch.jsonPath,
        value: coerced,
        originalPreview,
        editedPreview,
        domSelector,
      });
      const existingPatchPaths = isJsonPathPatchEnvelope(merged.inlinePayload)
        ? merged.inlinePayload.edits.length
        : 1;
      merged.name =
        existingPatchPaths > 1
          ? `Edited ${existingPatchPaths} items on ${truncateLabel(urlPattern, 22)}`
          : name;
      merged.editedPreview = editedPreview;
      merged.originalPreview =
        existingPatchPaths === 1
          ? existingApiRule.originalPreview ?? originalPreview
          : existingApiRule.originalPreview ?? originalPreview;
      merged.domSelector = domSelector;
      merged.domPatch = {
        selector: domSelector,
        action: "setText",
        text: newText,
        originalText: originalPreview,
      };
      return {
        rule: merged,
        source: "JSON_PATCH",
        matchedPath: bestMatch.jsonPath,
        matchedUrl: bestMatch.entry.url,
        mergedIntoExisting: true,
      };
    }

    const envelope: JsonPathPatchEnvelope = {
      __resplayerPatch: "paths",
      edits: [
        {
          path: bestMatch.jsonPath,
          value: coerced,
          originalPreview,
          editedPreview,
          domSelector,
        },
      ],
    };

    const rule: SerializedOverrideRule = {
      id: existingApiRule?.id ?? makeRuleId("patch"),
      sessionId,
      name,
      originalPreview,
      editedPreview,
      enabled: true,
      priority: existingApiRule?.priority ?? 100,
      mode: "JSON_PATCH",
      matchType,
      urlPattern,
      httpMethod,
      graphqlOperation,
      statusCode: existingApiRule?.statusCode ?? (bestMatch.entry.status || 200),
      responseHeaders: existingApiRule?.responseHeaders ?? null,
      inlinePayload: envelope,
      latencyMs: existingApiRule?.latencyMs ?? 0,
      domSelector,
      domPatch: {
        selector: domSelector,
        action: "setText",
        text: newText,
        originalText: originalPreview,
      },
      version: existingApiRule ? existingApiRule.version + 1 : 1,
      updatedAt: new Date().toISOString(),
    };

    return {
      rule,
      source: "JSON_PATCH",
      matchedPath: bestMatch.jsonPath,
      matchedUrl: bestMatch.entry.url,
      mergedIntoExisting: Boolean(existingApiRule),
    };
  }

  // Fallback: static / SSR DOM_PATCH rule (safe textContent only)
  const { urlPattern, pagePath } = parsePageUrl(pageUrl);
  const existingDomRule = existingRules.find((r) => {
    if (r.mode !== "DOM_PATCH") return false;
    if (r.domSelector !== domSelector) return false;
    const existingOrig = (r.domPatch?.originalText ?? r.originalPreview ?? "").trim();
    const existingPath = r.domPatch?.pagePath ?? "";
    return existingOrig === originalPreview && existingPath === (pagePath ?? "");
  });

  const rule: SerializedOverrideRule = {
    id: existingDomRule?.id ?? makeRuleId("dom"),
    sessionId,
    name,
    originalPreview: existingDomRule?.originalPreview ?? originalPreview,
    editedPreview,
    enabled: true,
    priority: existingDomRule?.priority ?? 100,
    mode: "DOM_PATCH",
    matchType: "GLOB",
    urlPattern,
    httpMethod: "ANY",
    statusCode: 200,
    domSelector,
    domPatch: {
      selector: domSelector,
      action: "setText",
      text: newText,
      originalText: existingDomRule?.domPatch?.originalText ?? originalPreview,
      ...(pagePath !== undefined ? { pagePath } : {}),
      matchOriginalText: true,
      fallbackTextAnchor: true,
    },
    version: existingDomRule ? existingDomRule.version + 1 : 1,
    updatedAt: new Date().toISOString(),
  };

  return {
    rule,
    source: "DOM_PATCH",
    mergedIntoExisting: Boolean(existingDomRule),
  };
}

/** Upserts a rule into a session snapshot immutably and bumps version/updatedAt. */
export function upsertRuleInSession(
  session: ActiveSessionSnapshot,
  rule: SerializedOverrideRule
): ActiveSessionSnapshot {
  const index = session.rules.findIndex((r) => r.id === rule.id);
  const nextRules =
    index >= 0
      ? session.rules.map((r, i) => (i === index ? rule : r))
      : [...session.rules, rule];

  return {
    ...session,
    enabled: true,
    rules: nextRules,
    version: (session.version ?? 1) + 1,
    updatedAt: new Date().toISOString(),
  };
}

/** Removes a rule matching a given id or selector from a session immutably. */
export function removeRuleFromSession(
  session: ActiveSessionSnapshot,
  ruleId: string
): ActiveSessionSnapshot {
  return {
    ...session,
    rules: session.rules.filter((r) => r.id !== ruleId),
    version: (session.version ?? 1) + 1,
    updatedAt: new Date().toISOString(),
  };
}

/** Toggles a single rule's enabled flag immutably and bumps version/updatedAt. */
export function toggleRuleInSession(
  session: ActiveSessionSnapshot,
  ruleId: string,
  enabled: boolean
): ActiveSessionSnapshot {
  return {
    ...session,
    rules: session.rules.map((r) =>
      r.id === ruleId
        ? { ...r, enabled: Boolean(enabled), updatedAt: new Date().toISOString() }
        : r
    ),
    version: (session.version ?? 1) + 1,
    updatedAt: new Date().toISOString(),
  };
}

function escapeCssIdentifier(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/([ !"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, "\\$1");
}

/**
 * Generates a resilient CSS selector for an element, preferring
 * `data-testid` -> `#id` -> unique structural CSS path.
 */
export function generateResilientSelector(el: Element): string {
  const testId = el.getAttribute("data-testid");
  if (testId) {
    return `[data-testid="${testId.replace(/"/g, '\\"')}"]`;
  }

  if (el.id) {
    return `#${escapeCssIdentifier(el.id)}`;
  }

  const parts: string[] = [];
  let current: Element | null = el;
  let depth = 0;

  while (current && depth < 6) {
    const tag = current.tagName.toLowerCase();
    if (tag === "html") break;
    if (tag === "body") {
      parts.unshift("body");
      break;
    }

    const curTestId = current.getAttribute("data-testid");
    if (curTestId) {
      parts.unshift(`[data-testid="${curTestId.replace(/"/g, '\\"')}"]`);
      break;
    }

    if (current.id) {
      parts.unshift(`#${escapeCssIdentifier(current.id)}`);
      break;
    }

    let segment = tag;
    const parent: Element | null = current.parentElement;
    if (parent) {
      const sameTagSiblings = Array.from(parent.children).filter(
        (child: Element) => child.tagName === current?.tagName
      );
      if (sameTagSiblings.length > 1) {
        const idx = sameTagSiblings.indexOf(current) + 1;
        segment = `${tag}:nth-of-type(${idx})`;
      }
    }

    parts.unshift(segment);
    current = parent;
    depth += 1;
  }

  return parts.join(" > ") || el.tagName.toLowerCase();
}
