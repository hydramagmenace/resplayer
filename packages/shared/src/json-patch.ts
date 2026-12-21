import type { JsonPathPatchEnvelope } from "./types";

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isUnsafeKey(key: string | number): boolean {
  return typeof key === "string" && UNSAFE_KEYS.has(key);
}

/**
 * Parses a JSON path such as `$.metrics.revenue`, `items[0].price`, or `$["a.b"][1]`.
 */
export function parseJsonPath(path: string): Array<string | number> {
  const segments: Array<string | number> = [];
  let input = path.trim();
  if (!input) return segments;

  if (input === "$") return segments;
  if (input.startsWith("$.")) {
    input = input.slice(2);
  } else if (input.startsWith("$[")) {
    input = input.slice(1);
  } else if (input.startsWith("$")) {
    input = input.slice(1);
  }

  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === ".") {
      i += 1;
      continue;
    }

    if (ch === "[") {
      i += 1;
      const quote = input[i];
      if (quote === '"' || quote === "'") {
        i += 1;
        let key = "";
        while (i < input.length && input[i] !== quote) {
          if (input[i] === "\\" && i + 1 < input.length) {
            i += 1;
          }
          key += input[i];
          i += 1;
        }
        if (input[i] !== quote) {
          throw new Error(`Unterminated string key in JSON path: ${path}`);
        }
        i += 1;
        if (input[i] !== "]") {
          throw new Error(`Expected closing bracket in JSON path: ${path}`);
        }
        i += 1;
        segments.push(key);
      } else {
        const end = input.indexOf("]", i);
        if (end === -1) {
          throw new Error(`Unclosed bracket in JSON path: ${path}`);
        }
        const raw = input.slice(i, end).trim();
        if (/^\d+$/.test(raw)) {
          segments.push(Number(raw));
        } else {
          segments.push(raw);
        }
        i = end + 1;
      }
      continue;
    }

    let key = "";
    while (i < input.length && input[i] !== "." && input[i] !== "[") {
      key += input[i];
      i += 1;
    }
    if (key) {
      segments.push(key);
    }
  }

  return segments;
}

export function formatJsonPath(segments: ReadonlyArray<string | number>): string {
  let out = "$";
  for (const segment of segments) {
    if (typeof segment === "number") {
      out += `[${segment}]`;
    } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(segment)) {
      out += `.${segment}`;
    } else {
      out += `[${JSON.stringify(segment)}]`;
    }
  }
  return out;
}

export function getAtJsonPath(target: unknown, path: string): unknown {
  let segments: Array<string | number>;
  try {
    segments = parseJsonPath(path);
  } catch {
    return undefined;
  }

  let current: unknown = target;
  for (const segment of segments) {
    if (isUnsafeKey(segment)) {
      return undefined;
    }
    if (Array.isArray(current)) {
      if (typeof segment !== "number" || segment < 0 || segment >= current.length) {
        return undefined;
      }
      current = current[segment];
    } else if (isPlainObject(current)) {
      if (typeof segment === "number") {
        current = current[String(segment)];
      } else if (Object.prototype.hasOwnProperty.call(current, segment)) {
        current = current[segment];
      } else {
        return undefined;
      }
    } else {
      return undefined;
    }
  }

  return current;
}

function setRecursive(
  current: unknown,
  segments: ReadonlyArray<string | number>,
  index: number,
  value: unknown
): unknown {
  if (index >= segments.length) {
    return value;
  }

  const segment = segments[index]!;
  if (isUnsafeKey(segment)) {
    throw new Error(`Forbidden JSON path segment: ${String(segment)}`);
  }

  const nextSegment = segments[index + 1];

  if (typeof segment === "number") {
    const base = Array.isArray(current) ? current.slice() : [];
    const child = base[segment];
    const fallback = typeof nextSegment === "number" ? [] : {};
    base[segment] = setRecursive(
      child === undefined ? fallback : child,
      segments,
      index + 1,
      value
    );
    return base;
  }

  const base: Record<string, unknown> = isPlainObject(current) ? { ...current } : {};
  const hasOwn = Object.prototype.hasOwnProperty.call(base, segment);
  const child = hasOwn ? base[segment] : undefined;
  const fallback = typeof nextSegment === "number" ? [] : {};
  base[segment] = setRecursive(
    child === undefined ? fallback : child,
    segments,
    index + 1,
    value
  );
  return base;
}

export function setAtJsonPath<T>(target: T, path: string, value: unknown): T {
  const segments = parseJsonPath(path);
  for (const segment of segments) {
    if (isUnsafeKey(segment)) {
      throw new Error(`Forbidden JSON path segment: ${String(segment)}`);
    }
  }
  return setRecursive(target, segments, 0, value) as T;
}

export function isJsonPathPatchEnvelope(patch: unknown): patch is JsonPathPatchEnvelope {
  return (
    isPlainObject(patch) &&
    patch.__resplayerPatch === "paths" &&
    Array.isArray(patch.edits)
  );
}

function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(cloneValue);
  }
  if (isPlainObject(value)) {
    const copy: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (isUnsafeKey(key)) continue;
      copy[key] = cloneValue(entry);
    }
    return copy;
  }
  return value;
}

function mergePatchRfc7396(target: unknown, patch: unknown): unknown {
  if (!isPlainObject(patch)) {
    return cloneValue(patch);
  }

  const result: Record<string, unknown> = isPlainObject(target)
    ? (cloneValue(target) as Record<string, unknown>)
    : {};

  for (const [key, value] of Object.entries(patch)) {
    if (isUnsafeKey(key)) {
      continue;
    }
    if (value === null) {
      delete result[key];
    } else {
      const existing = Object.prototype.hasOwnProperty.call(result, key)
        ? result[key]
        : undefined;
      result[key] = mergePatchRfc7396(existing, value);
    }
  }

  return result;
}

/**
 * Applies either a RespLayer path-patch envelope or an RFC 7396 JSON Merge Patch.
 * Always returns a new immutable copy and blocks prototype-pollution keys.
 */
export function applyJsonPatch(target: unknown, patch: unknown): unknown {
  if (patch === undefined) {
    return cloneValue(target);
  }

  if (isJsonPathPatchEnvelope(patch)) {
    let current = cloneValue(target);
    for (const edit of patch.edits) {
      if (!edit || typeof edit.path !== "string") continue;
      try {
        current = setAtJsonPath(current, edit.path, cloneValue(edit.value));
      } catch {
        // Ignore unsafe or invalid path edits safely.
      }
    }
    return current;
  }

  return mergePatchRfc7396(target, patch);
}
