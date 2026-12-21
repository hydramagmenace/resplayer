const SENSITIVE_KEY_EXACT = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "api-key",
  "apikey",
  "x-auth-token",
  "private-key",
  "private_key",
]);

const SENSITIVE_KEY_SUBSTRING = [
  "password",
  "passwd",
  "secret",
  "token",
  "apikey",
  "api_key",
  "api-key",
  "authorization",
  "cookie",
];

const BEARER_REGEX = /\b(Bearer)\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_REGEX = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const API_PREFIX_REGEX =
  /\b(?:sk_live_[A-Za-z0-9]+|sk_test_[A-Za-z0-9]+|ghp_[A-Za-z0-9]+|gho_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+|AKIA[0-9A-Z]{16})\b/g;

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (SENSITIVE_KEY_EXACT.has(lower)) {
    return true;
  }
  return SENSITIVE_KEY_SUBSTRING.some((part) => lower.includes(part));
}

function redactString(value: string): string {
  return value
    .replace(BEARER_REGEX, "$1 [REDACTED]")
    .replace(JWT_REGEX, "[REDACTED_JWT]")
    .replace(API_PREFIX_REGEX, "[REDACTED_SECRET]");
}

function redactRecursive(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "string") {
    return redactString(value);
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (seen.has(value)) {
    return "[CIRCULAR]";
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactRecursive(item, seen));
  }

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      out[key] = "[REDACTED]";
    } else {
      out[key] = redactRecursive(entry, seen);
    }
  }
  return out;
}

/**
 * Deeply redacts sensitive headers, secret/password/token fields, Bearer tokens,
 * JWTs, and common API key prefixes before syncing payloads to the cloud.
 */
export function redactSecrets<T>(input: T): T {
  return redactRecursive(input, new WeakSet<object>()) as T;
}
