import { prisma } from "./prisma";
import { deleteObject } from "./media-storage";

/** Delete Bunny/local objects then MediaAsset rows for a story (or matching URL). */
export async function purgeStoryMedia(opts: {
  storyId: string;
  /** If set, only purge assets whose url matches (old cover). */
  url?: string | null;
}) {
  const where: { storyId: string; url?: string } = { storyId: opts.storyId };
  if (opts.url?.trim()) where.url = opts.url.trim();

  const assets = await prisma.mediaAsset.findMany({
    where,
    select: { id: true, objectKey: true },
  });
  for (const a of assets) {
    await deleteObject(a.objectKey);
  }
  if (assets.length) {
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assets.map((a) => a.id) } } });
  }
}

/** Fetch keys, delete storage objects, then remove DB rows (ingest replace). */
export async function purgeMediaByStoryProvider(storyId: string, provider = "bunny") {
  const assets = await prisma.mediaAsset.findMany({
    where: { storyId, provider },
    select: { id: true, objectKey: true },
  });
  for (const a of assets) {
    await deleteObject(a.objectKey);
  }
  if (assets.length) {
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assets.map((a) => a.id) } } });
  }
}
