import path from "path";
import { readFile } from "fs/promises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
};

/** Serve nested object keys under MEDIA_ROOT (e.g. media/india/…, brand/…). */
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const segments = (await params).path ?? [];
  if (!segments.length || segments.some((s) => !s || s === ".." || s.includes("\0"))) {
    return new Response("Not found", { status: 404 });
  }
  if (!segments.every((s) => /^[\w.\-]+$/.test(s))) {
    return new Response("Not found", { status: 404 });
  }

  const rel = segments.join("/");
  const root = path.resolve(process.cwd(), process.env.MEDIA_ROOT || "./media/uploads");
  const full = path.resolve(root, rel);
  if (!full.startsWith(root + path.sep) && full !== root) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const data = await readFile(full);
    const type = TYPES[path.extname(rel).toLowerCase()] ?? "application/octet-stream";
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
