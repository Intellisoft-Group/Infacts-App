import { getRedis } from "./redis";
import { clientIp } from "./login-rate-limit";
import { ApiError } from "./http";

type Bucket = { count: number; resetAt: number };
const memory = new Map<string, Bucket>();

function prune(now: number) {
  if (memory.size < 800) return;
  for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
}

async function hit(key: string, max: number, windowMs: number): Promise<number | null> {
  const redis = getRedis();
  if (redis) {
    try {
      if (redis.status !== "ready") await redis.connect().catch(() => null);
      const rk = `infacts:prl:${key}`;
      const n = await redis.incr(rk);
      if (n === 1) await redis.pexpire(rk, windowMs);
      if (n > max) {
        const ttl = await redis.pttl(rk);
        return ttl > 0 ? ttl : windowMs;
      }
      return null;
    } catch {
      /* fall through */
    }
  }
  const now = Date.now();
  prune(now);
  const b = memory.get(key);
  if (!b || b.resetAt <= now) {
    memory.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }
  b.count += 1;
  if (b.count > max) return b.resetAt - now;
  return null;
}

async function assertLimited(bucketKey: string, max: number, windowMs: number) {
  const wait = await hit(bucketKey, max, windowMs);
  if (wait != null) {
    throw new ApiError("Too many requests. Try again later.", 429, {
      retryAfterSec: Math.ceil(wait / 1000),
    });
  }
}

/** Throw 429 when over limit. keySuffix scopes the bucket (e.g. "grievance"). */
export async function assertPublicRateLimit(
  req: Request,
  keySuffix: string,
  max: number,
  windowMs: number
) {
  const ip = clientIp(req);
  await assertLimited(`${keySuffix}:${ip}`, max, windowMs);
}

/** Per-actor limit (user id, device id, etc.) — independent of IP. */
export async function assertActorRateLimit(
  actorKey: string,
  keySuffix: string,
  max: number,
  windowMs: number
) {
  const key = String(actorKey || "").trim();
  if (!key) throw new ApiError("Unauthorized", 401);
  await assertLimited(`${keySuffix}:actor:${key}`, max, windowMs);
}

export { clientIp };
