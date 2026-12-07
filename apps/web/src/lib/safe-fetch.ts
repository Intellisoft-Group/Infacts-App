import { lookup } from "dns/promises";
import { isIP } from "net";

const DEFAULT_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 3;

function isPrivateIp(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^::ffff:/, "");
  if (v === "127.0.0.1" || v === "::1" || v === "0.0.0.0") return true;
  if (v.startsWith("10.")) return true;
  if (v.startsWith("192.168.")) return true;
  if (v.startsWith("169.254.")) return true;
  if (v.startsWith("100.64.")) return true; // CGNAT
  if (v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
  const m = /^172\.(\d+)\./.exec(v);
  if (m) {
    const n = Number(m[1]);
    if (n >= 16 && n <= 31) return true;
  }
  // Link-local / metadata often used in cloud SSRF
  if (v === "169.254.169.254" || v === "metadata.google.internal") return true;
  return false;
}

/** Validate outbound URL before server-side fetch (SSRF guard). */
export async function assertSafeOutboundUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("Invalid URL");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Only http/https URLs allowed");
  }
  if (u.username || u.password) throw new Error("URL credentials not allowed");
  const host = u.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "metadata.google.internal" ||
    host.endsWith(".internal") ||
    host.endsWith(".local")
  ) {
    throw new Error("Blocked host");
  }

  const ipLiteral = isIP(host);
  if (ipLiteral && isPrivateIp(host)) throw new Error("Blocked private IP");

  if (!ipLiteral) {
    let records: string[] = [];
    try {
      const answered = await lookup(host, { all: true });
      records = answered.map((a) => a.address);
    } catch {
      throw new Error("DNS lookup failed");
    }
    if (!records.length || records.some(isPrivateIp)) throw new Error("Blocked resolved IP");
  }

  return u;
}

export type SafeFetchInit = RequestInit & { timeoutMs?: number; maxRedirects?: number };

/**
 * Server-side fetch with https/http only, private-IP block, redirect cap, timeout.
 * Does not follow redirects automatically into private ranges.
 */
export async function safeFetch(rawUrl: string, init: SafeFetchInit = {}): Promise<Response> {
  const timeoutMs = init.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRedirects = init.maxRedirects ?? MAX_REDIRECTS;
  const { timeoutMs: _t, maxRedirects: _m, redirect: _r, ...rest } = init;

  let current = rawUrl;
  for (let i = 0; i <= maxRedirects; i++) {
    const u = await assertSafeOutboundUrl(current);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(u.toString(), {
        ...rest,
        redirect: "manual",
        signal: init.signal ?? ctrl.signal,
        cache: rest.cache ?? "no-store",
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc || i === maxRedirects) throw new Error("Too many redirects");
        current = new URL(loc, u).toString();
        continue;
      }
      return res;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Too many redirects");
}
