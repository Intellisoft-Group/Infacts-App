import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, currentUser, str, wrap } from "@/lib/http";
import { serializeStories, storyInclude } from "@/lib/serializers";
import { publishedWhere } from "@/lib/feed";
import { ancestorsOf, descendantIds, resolveNewsPlaceId } from "@/lib/locations";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const user = await currentUser(req);
  const rawId =
    str(new URL(req.url).searchParams.get("locationId") ?? undefined, 60) ?? user?.locationId ?? undefined;
  if (!rawId) throw new ApiError("locationId required", 422);
  const locationId = (await resolveNewsPlaceId(rawId)) ?? rawId;
  const loc = await prisma.location.findUnique({
    where: { id: locationId },
    include: { parent: { include: { parent: true } }, children: true },
  });
  if (!loc) throw new ApiError("Location not found", 404);

  // my-area is the place-specific view: the place itself, every ancestor and every descendant
  // (national/place-less stories belong to the main feed). PINCODE is resolved to a news place first.
  const [ancestors, descendants] = await Promise.all([ancestorsOf(loc.id), descendantIds(loc.id)]);
  const ids = [...new Set([loc.id, ...ancestors.map((a) => a.id), ...descendants])];

  const [stories, essentials, tasks] = await Promise.all([
    prisma.story.findMany({
      where: { ...publishedWhere(), locationId: { in: ids } },
      orderBy: { publishedAt: "desc" },
      take: 20,
      include: storyInclude,
    }),
    prisma.localEssential.findMany({
      where: { locationId: { in: [loc.id, ...(loc.parent ? [loc.parent.id] : [])] } },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.task.count({ where: { locationId: loc.id, status: "OPEN" } }),
  ]);

  return json({
    location: {
      id: loc.id,
      name: loc.name,
      level: loc.level,
      parent: loc.parent ? { id: loc.parent.id, name: loc.parent.name, level: loc.parent.level } : null,
    },
    essentials: essentials.map((e) => ({
      id: e.id,
      kind: e.kind,
      title: e.title,
      value: e.value,
      unit: e.unit,
      meta: e.meta,
      updatedAt: e.updatedAt,
    })),
    items: await serializeStories(stories, user?.id, user?.language),
    openTasks: tasks,
  });
});
