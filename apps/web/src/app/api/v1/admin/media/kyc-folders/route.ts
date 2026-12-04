import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { wrap } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

function userIdFromKey(objectKey: string | null, uploadedBy: string | null): string | null {
  if (objectKey?.startsWith("kyc/")) {
    const seg = objectKey.slice(4).split("/")[0]?.trim();
    if (seg) return seg;
  }
  return uploadedBy || null;
}

/** GET — one folder per KYC applicant with uploads. */
export const GET = wrap(async (req) => {
  await requireStaff(req, "media", "view");

  const assets = await prisma.mediaAsset.findMany({
    where: { objectKey: { startsWith: "kyc/" } },
    select: { id: true, objectKey: true, uploadedBy: true, createdAt: true, url: true, alt: true },
    orderBy: { createdAt: "desc" },
  });

  const byUser = new Map<
    string,
    { count: number; latestAt: Date; previewUrl: string | null }
  >();

  for (const a of assets) {
    const uid = userIdFromKey(a.objectKey, a.uploadedBy);
    if (!uid) continue;
    const cur = byUser.get(uid);
    if (!cur) {
      byUser.set(uid, { count: 1, latestAt: a.createdAt, previewUrl: a.url });
    } else {
      cur.count += 1;
      if (a.createdAt > cur.latestAt) {
        cur.latestAt = a.createdAt;
        cur.previewUrl = a.url;
      }
    }
  }

  const userIds = [...byUser.keys()];
  if (!userIds.length) {
    return json({ folders: [], totalFiles: 0 });
  }

  const [users, apps] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true, phone: true, contributorId: true },
    }),
    prisma.contributorApplication.findMany({
      where: { userId: { in: userIds } },
      orderBy: { updatedAt: "desc" },
      select: { userId: true, fullName: true, status: true, city: true, updatedAt: true },
    }),
  ]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const appMap = new Map<string, (typeof apps)[number]>();
  for (const a of apps) {
    if (!appMap.has(a.userId)) appMap.set(a.userId, a);
  }

  const folders = userIds
    .map((userId) => {
      const stats = byUser.get(userId)!;
      const user = userMap.get(userId);
      const app = appMap.get(userId);
      const name = (app?.fullName?.trim() || user?.name?.trim() || "Unknown applicant").trim();
      return {
        userId,
        name,
        phone: user?.phone ?? null,
        contributorId: user?.contributorId ?? null,
        status: app?.status ?? null,
        city: app?.city ?? null,
        fileCount: stats.count,
        latestAt: stats.latestAt.toISOString(),
        previewUrl: stats.previewUrl,
      };
    })
    .sort((a, b) => (a.latestAt < b.latestAt ? 1 : -1));

  return json({
    folders,
    totalFiles: assets.length,
  });
});
