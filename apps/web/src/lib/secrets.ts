/** Shared weak-secret detection for JWT / captcha / seed passwords. */

const WEAK_FRAGMENTS = [
  "change-me",
  "dev-secret",
  "dev-refresh",
  "dev-captcha",
  "changeme",
  "infacts@admin1",
  "admin1",
];

export function isWeakSecret(value: string | undefined | null, minLen = 16) {
  const s = (value ?? "").trim();
  if (!s || s.length < minLen) return true;
  const lower = s.toLowerCase();
  return WEAK_FRAGMENTS.some((w) => lower.includes(w));
}

export function requireSecret(
  name: string,
  value: string | undefined,
  opts?: { minLen?: number; allowDevFallback?: string }
): string {
  const v = (value ?? "").trim();
  const production = process.env.NODE_ENV === "production";
  if (!isWeakSecret(v, opts?.minLen ?? 16)) return v;

  if (production) {
    throw new Error(`${name} is missing or too weak — set a long random value before production use`);
  }

  const fallback = opts?.allowDevFallback;
  if (fallback) {
    const g = globalThis as unknown as { __infactsSecretWarn?: Set<string> };
    if (!g.__infactsSecretWarn) g.__infactsSecretWarn = new Set();
    if (!g.__infactsSecretWarn.has(name)) {
      g.__infactsSecretWarn.add(name);
      console.warn(`[security] ${name} is weak/unset — using insecure dev fallback. Do not deploy like this.`);
    }
    return fallback;
  }

  throw new Error(`${name} is missing or too weak`);
}
