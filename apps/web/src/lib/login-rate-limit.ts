import { getRedis } from "./redis";

/** Per-IP login throttle — Redis when available, in-memory fallback. */

type Bucket = { count: number; resetAt: number };

const WINDOW_MS = 10 * 60_000;
const MAX_ATTEMPTS = 10;
const buckets = new Map<string, Bucket>();
const REDIS_KEY = "infacts:login:rl:";

function prune(now: number) {
  if (buckets.size < 500) return;
  for (const [k, v] of buckets) {
    if (v.resetAt <= now) buckets.delete(k);
  }
}

export function clientIp(req: Request) {
  const xf = req.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function memoryCheck(ip: string): number | null {
  const now = Date.now();
  prune(now);
  const b = buckets.get(ip);
  if (!b || b.resetAt <= now) return null;
  if (b.count >= MAX_ATTEMPTS) return b.resetAt - now;
  return null;
}

function memoryRecord(ip: string) {
  const now = Date.now();
  const b = buckets.get(ip);
  if (!b || b.resetAt <= now) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  b.count += 1;
}

function memoryClear(ip: string) {
  buckets.delete(ip);
}

/** Returns remaining ms until unlock when limited, else null. */
export async function checkLoginRateLimit(ip: string): Promise<number | null> {
  const redis = getRedis();
  if (redis) {
    try {
      if (redis.status !== "ready") await redis.connect().catch(() => null);
      const n = await redis.get(REDIS_KEY + ip);
      if (n && Number(n) >= MAX_ATTEMPTS) {
        const ttl = await redis.pttl(REDIS_KEY + ip);
        return ttl > 0 ? ttl : WINDOW_MS;
      }
      return null;
    } catch {
      /* fall through */
    }
  }
  return memoryCheck(ip);
}

export async function recordLoginAttempt(ip: string) {
  const redis = getRedis();
  if (redis) {
    try {
      if (redis.status !== "ready") await redis.connect().catch(() => null);
      const key = REDIS_KEY + ip;
      const n = await redis.incr(key);
      if (n === 1) await redis.pexpire(key, WINDOW_MS);
      return;
    } catch {
      /* fall through */
    }
  }
  memoryRecord(ip);
}

export async function clearLoginAttempts(ip: string) {
  const redis = getRedis();
  if (redis) {
    try {
      if (redis.status !== "ready") await redis.connect().catch(() => null);
      await redis.del(REDIS_KEY + ip);
      return;
    } catch {
      /* fall through */
    }
  }
  memoryClear(ip);
}
