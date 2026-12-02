import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, wrap, type IdCtx } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { processIngestItem } from "@/lib/ingest/pipeline";
import { afterPublish } from "@/lib/stories";

export const dynamic = "force-dynamic";

export const POST = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "automation", "edit");
  const { id } = await params;
  const body = await readBody(req);
  const action = String(body.action ?? "");
  if (action === "process") {
    const result = await processIngestItem(id);
    await audit(ctx, "automation:processItem", "automation", id, result);
    return json(result);
  }
  if (action === "publish") {
    const item = await prisma.ingestItem.findUnique({ where: { id }, include: { story: true } });
    if (!item?.story) throw new ApiError("Story not created yet", 409);
    const alreadyPublished = item.story.status === "PUBLISHED";
    const alreadyPushed = await prisma.pushCampaign.findFirst({
      where: { storyId: item.story.id, status: "sent" },
      select: { id: true },
    });
    await prisma.story.update({
      where: { id: item.story.id },
      data: {
        status: "PUBLISHED",
        publishedAt: alreadyPublished && item.story.publishedAt ? item.story.publishedAt : new Date(),
      },
    });
    await prisma.ingestItem.update({
      where: { id },
      data: { publishStatus: "PUBLISHED", autoPublishChosen: true, processedAt: new Date() },
    });
    // Do not re-fan-out if this story already pushed to readers.
    const storyId = item.story.id;
    if (!(alreadyPublished && alreadyPushed)) {
      await afterPublish(storyId).catch((e) => {
        console.error("[fcm] automation afterPublish failed", storyId, e);
      });
    }
    await audit(ctx, "automation:publishItem", "automation", id, {
      storyId: item.story.id,
      skippedPush: !!(alreadyPublished && alreadyPushed),
    });
    return json({ ok: true, storyId: item.story.id });
  }
  throw new ApiError("Unknown action", 422);
});
