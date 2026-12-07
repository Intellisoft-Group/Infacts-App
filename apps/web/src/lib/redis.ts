import Redis from "ioredis";

let client: Redis | null | undefined;

/** Shared ioredis client when REDIS_URL is set; null if unset or connect fails at first use. */
export function getRedis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.REDIS_URL?.trim();
  if (!url) {
    client = null;
    return null;
  }
  try {
    client = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      lazyConnect: true,
    });
    client.on("error", () => {
      /* avoid unhandled error spam; callers fall back */
    });
    return client;
  } catch {
    client = null;
    return null;
  }
}
