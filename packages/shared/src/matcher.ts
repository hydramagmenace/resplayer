import type { MatchType, SerializedOverrideRule } from "./types";

export interface MatchRequest {
  url: string;
  method?: string;
  bodyText?: string;
}

const MAX_REGEX_LENGTH = 512;

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

function toPathnameAndSearch(url: string): string | null {
  try {
    const parsed = new URL(url, "http://resplayer.local");
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

function normalizeExactUrl(url: string): string {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

function globToRegex(pattern: string): RegExp {
  // Collapse consecutive stars while preserving literal URL characters such as '?'.
  const escaped = escapeRegexLiteral(pattern).replace(/\*+/g, ".*");
  return new RegExp(`^${escaped}$`);
}

export function extractGraphqlOperation(url: string, bodyText?: string): string | null {
  try {
    const parsed = new URL(url, "http://resplayer.local");
    const urlOp = parsed.searchParams.get("operationName")?.trim();
    if (urlOp) {
      return urlOp;
    }
  } catch {
    // Ignore malformed URLs and continue inspecting bodyText.
  }

  if (!bodyText || typeof bodyText !== "string") {
    return null;
  }

  const trimmed = bodyText.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("{")) {
    try {
      const json = JSON.parse(trimmed) as { operationName?: unknown; query?: unknown };
      if (typeof json.operationName === "string" && json.operationName.trim()) {
        return json.operationName.trim();
      }
      if (typeof json.query === "string") {
        const match = json.query.match(/\b(?:query|mutation|subscription)\s+([A-Za-z_][A-Za-z0-9_]*)/);
        if (match?.[1]) {
          return match[1];
        }
      }
    } catch {
      // Fall through to raw query regex.
    }
  }

  const rawMatch = trimmed.match(/\b(?:query|mutation|subscription)\s+([A-Za-z_][A-Za-z0-9_]*)/);
  return rawMatch?.[1] ?? null;
}

export function matchUrl(
  pattern: string,
  url: string,
  matchType: MatchType,
  bodyText?: string
): boolean {
  if (!pattern || !url) {
    return false;
  }

  switch (matchType) {
    case "EXACT": {
      if (pattern.startsWith("/")) {
        const candidate = toPathnameAndSearch(url);
        if (!candidate) return false;
        return pattern.includes("?") ? candidate === pattern : candidate.split("?")[0] === pattern;
      }
      return url === pattern || normalizeExactUrl(url) === normalizeExactUrl(pattern);
    }

    case "GLOB": {
      const regex = globToRegex(pattern);
      if (pattern.startsWith("/")) {
        const candidate = toPathnameAndSearch(url);
        if (!candidate) return false;
        return pattern.includes("?")
          ? regex.test(candidate)
          : regex.test(candidate) || regex.test(candidate.split("?")[0] ?? candidate);
      }
      return regex.test(url) || regex.test(normalizeExactUrl(url));
    }

    case "REGEX": {
      if (pattern.length > MAX_REGEX_LENGTH) {
        return false;
      }
      try {
        const regex = new RegExp(pattern);
        return regex.test(url);
      } catch {
        return false;
      }
    }

    case "GRAPHQL_OPERATION": {
      const op = extractGraphqlOperation(url, bodyText);
      if (!op) return false;
      return op === pattern.trim();
    }

    default:
      return false;
  }
}

export function matchRule(
  rules: readonly SerializedOverrideRule[],
  req: MatchRequest
): SerializedOverrideRule | null {
  const method = (req.method ?? "GET").toUpperCase();

  const sorted = rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => rule.enabled)
    .sort((a, b) => a.rule.priority - b.rule.priority || a.index - b.index);

  for (const { rule } of sorted) {
    const ruleMethod = (rule.httpMethod || "ANY").toUpperCase();
    if (ruleMethod !== "ANY" && ruleMethod !== method) {
      continue;
    }

    if (rule.matchType === "GRAPHQL_OPERATION") {
      const targetOp = (rule.graphqlOperation || rule.urlPattern).trim();
      const opMatches = matchUrl(targetOp, req.url, "GRAPHQL_OPERATION", req.bodyText);
      if (!opMatches) {
        continue;
      }
      if (
        rule.graphqlOperation &&
        rule.urlPattern &&
        rule.urlPattern !== "*" &&
        rule.urlPattern !== rule.graphqlOperation
      ) {
        if (!matchUrl(rule.urlPattern, req.url, "GLOB", req.bodyText)) {
          continue;
        }
      }
      return rule;
    }

    if (matchUrl(rule.urlPattern, req.url, rule.matchType, req.bodyText)) {
      return rule;
    }
  }

  return null;
}
