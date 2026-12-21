import dns from "node:dns";
import net from "node:net";

export type SsrfBlockedCode = "INVALID_URL" | "BLOCKED_PRIVATE_URL";

export type PreviewErrorCode =
  | SsrfBlockedCode
  | "RESPONSE_TOO_LARGE"
  | "TOO_MANY_REDIRECTS"
  | "UPSTREAM_TIMEOUT"
  | "UPSTREAM_FORBIDDEN"
  | "UPSTREAM_ERROR";

export class SsrfBlockedError extends Error {
  readonly code: SsrfBlockedCode;
  readonly status: number;

  constructor(code: SsrfBlockedCode, message: string) {
    super(message);
    this.name = "SsrfBlockedError";
    this.code = code;
    this.status = code === "INVALID_URL" ? 400 : 403;
  }
}

export class PreviewFetchError extends Error {
  readonly code: PreviewErrorCode;
  readonly status: number;

  constructor(status: number, code: PreviewErrorCode, message: string) {
    super(message);
    this.name = "PreviewFetchError";
    this.code = code;
    this.status = status;
  }
}

export interface SafeFetchPublicOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  accept?: string;
}

export interface SafeFetchPublicResult {
  finalUrl: URL;
  status: number;
  contentType: string;
  headers: Headers;
  body: Uint8Array;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

// [networkInt, maskInt]
const BLOCKED_IPV4_CIDRS: ReadonlyArray<readonly [number, number]> = [
  [0x00000000, 0xff000000], // 0.0.0.0/8
  [0x0a000000, 0xff000000], // 10.0.0.0/8
  [0x64400000, 0xffc00000], // 100.64.0.0/10
  [0x7f000000, 0xff000000], // 127.0.0.0/8
  [0xa9fe0000, 0xffff0000], // 169.254.0.0/16
  [0xac100000, 0xfff00000], // 172.16.0.0/12
  [0xc0000000, 0xffffff00], // 192.0.0.0/24
  [0xc0000200, 0xffffff00], // 192.0.2.0/24
  [0xc0a80000, 0xffff0000], // 192.168.0.0/16
  [0xc6120000, 0xfffe0000], // 198.18.0.0/15
  [0xe0000000, 0xf0000000], // 224.0.0.0/4 (multicast)
  [0xf0000000, 0xf0000000], // 240.0.0.0/4 (reserved + broadcast)
];

function stripIpDecorators(raw: string): string {
  let value = raw.trim().toLowerCase();
  if (value.startsWith("[") && value.endsWith("]")) {
    value = value.slice(1, -1);
  }
  const zoneIndex = value.indexOf("%");
  if (zoneIndex !== -1) {
    value = value.slice(0, zoneIndex);
  }
  return value;
}

function parseIpv4ToUint32(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;
    num = ((num << 8) | octet) >>> 0;
  }
  return num >>> 0;
}

function expandIpv6Groups(ip: string): number[] | null {
  let working = ip;

  // Convert trailing embedded dotted-quad IPv4 (e.g. ::ffff:127.0.0.1) to two hex groups
  const lastColon = working.lastIndexOf(":");
  if (lastColon !== -1 && working.slice(lastColon + 1).includes(".")) {
    const ipv4Part = working.slice(lastColon + 1);
    const ipv4Int = parseIpv4ToUint32(ipv4Part);
    if (ipv4Int === null) return null;
    const hi = (ipv4Int >>> 16) & 0xffff;
    const lo = ipv4Int & 0xffff;
    working = `${working.slice(0, lastColon + 1)}${hi.toString(16)}:${lo.toString(16)}`;
  }

  const halves = working.split("::");
  if (halves.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const groups: number[] = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
      groups.push(parseInt(token, 16));
    }
    return groups;
  };

  const left = parseSide(halves[0] ?? "");
  if (!left) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseSide(halves[1] ?? "");
  if (!right) return null;

  const missing = 8 - left.length - right.length;
  if (missing < 0) return null;

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const ipInt = parseIpv4ToUint32(ip);
  if (ipInt === null) return false;
  for (const [network, mask] of BLOCKED_IPV4_CIDRS) {
    if (((ipInt & mask) >>> 0) === network >>> 0) {
      return true;
    }
  }
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const groups = expandIpv6Groups(ip);
  if (!groups) return false;

  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];

  // :: (unspecified)
  if (
    g0 === 0 &&
    g1 === 0 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0 &&
    g6 === 0 &&
    g7 === 0
  ) {
    return true;
  }

  // ::1 (loopback)
  if (
    g0 === 0 &&
    g1 === 0 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0 &&
    g6 === 0 &&
    g7 === 1
  ) {
    return true;
  }

  // ::ffff:0:0/96 (IPv4-mapped) — re-check embedded IPv4
  if (
    g0 === 0 &&
    g1 === 0 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0xffff
  ) {
    const embedded = `${(g6 >>> 8) & 0xff}.${g6 & 0xff}.${(g7 >>> 8) & 0xff}.${g7 & 0xff}`;
    return isPrivateOrReservedIpv4(embedded);
  }

  // Deprecated ::x.x.x.x (IPv4-compatible) — re-check embedded IPv4
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    const embedded = `${(g6 >>> 8) & 0xff}.${g6 & 0xff}.${(g7 >>> 8) & 0xff}.${g7 & 0xff}`;
    return isPrivateOrReservedIpv4(embedded);
  }

  // fc00::/7 (Unique Local Address)
  if ((g0 & 0xfe00) === 0xfc00) {
    return true;
  }

  // fe80::/10 (Link-Local)
  if ((g0 & 0xffc0) === 0xfe80) {
    return true;
  }

  // ff00::/8 (Multicast)
  if ((g0 & 0xff00) === 0xff00) {
    return true;
  }

  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = stripIpDecorators(ip);
  const ipVersion = net.isIP(cleaned);
  if (ipVersion === 4) {
    return isPrivateOrReservedIpv4(cleaned);
  }
  if (ipVersion === 6) {
    return isPrivateOrReservedIpv6(cleaned);
  }
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  if (!hostname) return true;
  if (hostname === "localhost" || hostname === "0.0.0.0") return true;
  if (
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    return true;
  }
  return false;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  if (typeof rawUrl !== "string") {
    throw new SsrfBlockedError(
      "INVALID_URL",
      "Please enter a valid http:// or https:// website URL."
    );
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new SsrfBlockedError(
      "INVALID_URL",
      "Please enter a valid http:// or https:// website URL."
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SsrfBlockedError(
      "INVALID_URL",
      "Please enter a valid http:// or https:// website URL."
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfBlockedError(
      "INVALID_URL",
      "Only http:// and https:// website links can be previewed."
    );
  }

  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError(
      "INVALID_URL",
      "Website links with embedded usernames or passwords are not allowed."
    );
  }

  const hostname = stripIpDecorators(parsed.hostname).replace(/\.+$/, "");
  if (isBlockedHostname(hostname)) {
    throw new SsrfBlockedError(
      "BLOCKED_PRIVATE_URL",
      "Private, local, or internal addresses cannot be previewed."
    );
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new SsrfBlockedError(
        "BLOCKED_PRIVATE_URL",
        "Private, local, or internal IP addresses cannot be previewed."
      );
    }
    return parsed;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    const lookedUp = await dns.promises.lookup(hostname, { all: true });
    records = Array.isArray(lookedUp) ? lookedUp : [lookedUp];
  } catch {
    throw new SsrfBlockedError(
      "INVALID_URL",
      "Could not reach that website address. Please check the link and try again."
    );
  }

  if (records.length === 0) {
    throw new SsrfBlockedError(
      "INVALID_URL",
      "Could not resolve that website address."
    );
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new SsrfBlockedError(
        "BLOCKED_PRIVATE_URL",
        "Private, local, or internal network addresses cannot be previewed."
      );
    }
  }

  return parsed;
}

async function readStreamWithLimit(
  response: Response,
  maxBytes: number
): Promise<Uint8Array> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength) {
    const parsedLength = Number(declaredLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new PreviewFetchError(
        413,
        "RESPONSE_TOO_LARGE",
        `This page is larger than the ${Math.round(maxBytes / (1024 * 1024))} MB preview limit.`
      );
    }
  }

  if (!response.body) {
    return new Uint8Array(0);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new PreviewFetchError(
          413,
          "RESPONSE_TOO_LARGE",
          `This page is larger than the ${Math.round(maxBytes / (1024 * 1024))} MB preview limit.`
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

function isTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "TimeoutError" || error.name === "AbortError";
}

export async function safeFetchPublic(
  rawUrl: string,
  opts: SafeFetchPublicOptions = {}
): Promise<SafeFetchPublicResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = opts.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const accept = opts.accept ?? DEFAULT_ACCEPT;

  const deadline = Date.now() + timeoutMs;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new PreviewFetchError(
        504,
        "UPSTREAM_TIMEOUT",
        "The website took too long to respond. Please try again."
      );
    }

    let response: Response;
    try {
      // Read-only GET only; never forwards Cookie or Authorization headers.
      response = await fetch(safeUrl.toString(), {
        method: "GET",
        redirect: "manual",
        headers: {
          Accept: accept,
          "Accept-Encoding": "identity",
          "User-Agent": "RespLayerPreview/1.0 (+https://resplayer.app)",
        },
        signal: AbortSignal.timeout(remainingMs),
      });
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new PreviewFetchError(
          504,
          "UPSTREAM_TIMEOUT",
          "The website took too long to respond. Please try again."
        );
      }
      throw new PreviewFetchError(
        502,
        "UPSTREAM_ERROR",
        "Could not load this website right now. It may block web previews."
      );
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      await response.body?.cancel().catch(() => undefined);
      const location = response.headers.get("location");
      if (!location) {
        throw new PreviewFetchError(
          502,
          "UPSTREAM_ERROR",
          "This website sent an incomplete redirect."
        );
      }
      if (hop >= maxRedirects) {
        throw new PreviewFetchError(
          502,
          "TOO_MANY_REDIRECTS",
          "This website redirected too many times."
        );
      }
      try {
        currentUrl = new URL(location, safeUrl).toString();
      } catch {
        throw new SsrfBlockedError(
          "INVALID_URL",
          "This website redirected to an invalid address."
        );
      }
      continue;
    }

    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel().catch(() => undefined);
      throw new PreviewFetchError(
        502,
        "UPSTREAM_FORBIDDEN",
        "This website needs your personal login or blocks web previews."
      );
    }

    let body: Uint8Array;
    try {
      body = await readStreamWithLimit(response, maxBytes);
    } catch (error) {
      if (error instanceof PreviewFetchError) throw error;
      if (isTimeoutError(error)) {
        throw new PreviewFetchError(
          504,
          "UPSTREAM_TIMEOUT",
          "The website took too long to finish loading."
        );
      }
      throw new PreviewFetchError(
        502,
        "UPSTREAM_ERROR",
        "Failed while reading the website response."
      );
    }

    return {
      finalUrl: safeUrl,
      status: response.status,
      contentType: response.headers.get("content-type") ?? "application/octet-stream",
      headers: response.headers,
      body,
    };
  }

  throw new PreviewFetchError(
    502,
    "TOO_MANY_REDIRECTS",
    "This website redirected too many times."
  );
}
