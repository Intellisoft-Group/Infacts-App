import path from "path";
import { mkdir, unlink, writeFile } from "fs/promises";

export type StoredObject = {
  /** Public URL (CDN absolute, or `/media/...` locally). */
  url: string;
  /** Object key / filename (Bunny zone key, often `media/india/...`). */
  name: string;
  backend: "bunny" | "local";
};

function bunnyConfigured() {
  return !!(
    process.env.BUNNY_STORAGE_ZONE?.trim() &&
    process.env.BUNNY_STORAGE_API_KEY?.trim() &&
    process.env.BUNNY_CDN_URL?.trim()
  );
}

export function isBunnyMediaEnabled() {
  return bunnyConfigured();
}

function mediaRoot() {
  return path.resolve(process.cwd(), process.env.MEDIA_ROOT || "./media/uploads");
}

function cdnBase() {
  return (process.env.BUNNY_CDN_URL || "").replace(/\/+$/, "");
}

/**
 * Bunny object keys are `media/india/...`.
 * MEDIA_ROOT is the filesystem root behind the public `/media/` URL
 * (e.g. /var/www/infacts/media), so on disk we store without the extra `media/` prefix
 * to avoid `/media/media/...` 404s via nginx alias.
 */
export function localDiskKey(name: string) {
  return name.replace(/^\/+/, "").replace(/^media\//, "");
}

/**
 * Storage API hostname only (no zone path, never the CDN).
 * Wrong examples that cause 405: "cdn.infacts.net", "storage.bunnycdn.com/infacts"
 */
function storageHost() {
  let raw = (process.env.BUNNY_STORAGE_HOST || "storage.bunnycdn.com").trim();
  raw = raw.replace(/^https?:\/\//i, "");
  // Drop any path (zone belongs in BUNNY_STORAGE_ZONE, not the host)
  raw = raw.split("/")[0] || "storage.bunnycdn.com";
  raw = raw.replace(/:\d+$/, "").replace(/\/+$/, "").toLowerCase();

  // CDN hostnames reject PUT → 405 Method Not Allowed
  if (raw.includes("cdn.infacts.net") || raw.endsWith(".b-cdn.net") || raw === "infacts.net") {
    console.error(`[media] BUNNY_STORAGE_HOST="${raw}" is a CDN hostname; using storage.bunnycdn.com`);
    return "storage.bunnycdn.com";
  }
  if (!raw.includes("storage.bunnycdn.com") && !raw.includes("storage.bunny.net")) {
    console.error(`[media] BUNNY_STORAGE_HOST="${raw}" looks invalid; using storage.bunnycdn.com`);
    return "storage.bunnycdn.com";
  }
  return raw;
}

export function publicUrl(name: string) {
  const key = name.replace(/^\/+/, "");
  if (bunnyConfigured()) return `${cdnBase()}/${key}`;
  return `/media/${localDiskKey(key)}`;
}

function localPublicUrl(diskKey: string) {
  return `/media/${diskKey.replace(/^\/+/, "")}`;
}

/** Upload bytes to Bunny Storage when configured, otherwise local MEDIA_ROOT. */
export async function putObject(name: string, buf: Buffer, contentType: string): Promise<StoredObject> {
  const key = name.replace(/^\/+/, "");

  if (bunnyConfigured()) {
    try {
      const zone = process.env.BUNNY_STORAGE_ZONE!.trim();
      const apiKey = process.env.BUNNY_STORAGE_API_KEY!.trim();
      const host = storageHost();
      const url = `https://${host}/${zone}/${key}`;
      const res = await fetch(url, {
        method: "PUT",
        headers: {
          AccessKey: apiKey,
          "Content-Type": contentType || "application/octet-stream",
          accept: "application/json",
        },
        body: new Uint8Array(buf),
        redirect: "manual",
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(
          `Bunny upload failed (${res.status}) host=${host} zone=${zone}${detail ? `: ${detail.slice(0, 160)}` : ""}`
        );
      }
      return { url: publicUrl(key), name: key, backend: "bunny" };
    } catch (err) {
      // Keep desk/preview working if CDN keys/DNS are wrong — local nginx /media/ fallback.
      console.error("[media] Bunny failed, writing local:", (err as Error).message);
    }
  }

  const diskKey = localDiskKey(key);
  const full = path.join(mediaRoot(), diskKey);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, buf);
  return { url: localPublicUrl(diskKey), name: key, backend: "local" };
}

/**
 * Remove a stored object by key. Tries Bunny when configured, always attempts local unlink.
 * Never throws — missing files are treated as already gone.
 */
export async function deleteObject(name: string | null | undefined): Promise<void> {
  const key = (name || "").replace(/^\/+/, "").trim();
  if (!key) return;

  if (bunnyConfigured()) {
    try {
      const zone = process.env.BUNNY_STORAGE_ZONE!.trim();
      const apiKey = process.env.BUNNY_STORAGE_API_KEY!.trim();
      const host = storageHost();
      const url = `https://${host}/${zone}/${key}`;
      const res = await fetch(url, {
        method: "DELETE",
        headers: { AccessKey: apiKey, accept: "application/json" },
        redirect: "manual",
      });
      if (!res.ok && res.status !== 404) {
        const detail = await res.text().catch(() => "");
        console.error(`[media] Bunny delete failed (${res.status})${detail ? `: ${detail.slice(0, 160)}` : ""}`);
      }
    } catch (err) {
      console.error("[media] Bunny delete error:", (err as Error).message);
    }
  }

  const root = mediaRoot();
  for (const candidate of [localDiskKey(key), key]) {
    try {
      await unlink(path.join(root, candidate));
      break;
    } catch {
      /* try next */
    }
  }
}
