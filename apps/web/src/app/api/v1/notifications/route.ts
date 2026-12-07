import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { requireUser, wrap } from "@/lib/http";
import { readerHeroUrl } from "@/lib/ingest/images";
import { publicMediaUrl } from "@/lib/media-url";

export const dynamic = "force-dynamic";

function asDataMap(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  return data as Record<string, unknown>;
}

function storyPhotoUrl(
  url: string | null | undefined,
  imageOrigin?: string | null
): string | null {
  return publicMediaUrl(readerHeroUrl(url, imageOrigin));
}

export const GET = wrap(async (req) => {
  const user = await requireUser(req);
  const [rows, unreadTotal] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    prisma.notification.count({
      where: { userId: user.id, read: false },
    }),
  ]);

  const storyIds = [
    ...new Set(
      rows
        .map((n) => {
          const d = asDataMap(n.data);
          const id = `${d.storyId ?? ""}`.trim();
          return id || null;
        })
        .filter((id): id is string => !!id)
    ),
  ];

  const heroes =
    storyIds.length > 0
      ? await prisma.story.findMany({
          where: { id: { in: storyIds } },
          select: { id: true, heroUrl: true, imageOrigin: true },
        })
      : [];
  const heroByStory = new Map(heroes.map((s) => [s.id, s]));

  return json({
    items: rows.map((n) => {
      const raw = asDataMap(n.data);
      const storyId = `${raw.storyId ?? ""}`.trim();
      const fromStory = storyId ? heroByStory.get(storyId) : undefined;
      const imageUrl =
        storyPhotoUrl(`${raw.imageUrl ?? ""}`) ||
        storyPhotoUrl(`${raw.heroUrl ?? ""}`) ||
        (fromStory ? storyPhotoUrl(fromStory.heroUrl, fromStory.imageOrigin) : null);
      const data = {
        ...raw,
        ...(storyId ? { storyId } : {}),
        ...(imageUrl ? { imageUrl } : {}),
      };
      return {
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        data,
        read: n.read,
        createdAt: n.createdAt,
      };
    }),
    /** Unread in this page (legacy). */
    unread: rows.filter((n) => !n.read).length,
    /** True unread total across all notifications. */
    unreadTotal,
  });
});
