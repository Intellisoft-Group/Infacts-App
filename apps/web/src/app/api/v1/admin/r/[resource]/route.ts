/* eslint-disable @typescript-eslint/no-explicit-any */
import { json } from "@/lib/api";
import { ApiError, int, readBody, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { RESOURCES, assertLocationHierarchy, buildData, delegate } from "@/lib/admin-resources";

type Ctx = { params: Promise<{ resource: string }> };

function getRes(name: string) {
  const res = RESOURCES[name];
  if (!res) throw new ApiError("Unknown resource", 404);
  return res;
}

export const dynamic = "force-dynamic";

export const GET = wrap<Ctx>(async (req, { params }) => {
  const name = (await params).resource;
  const res = getRes(name);
  await requireStaff(req, res.area, "view");
  const sp = new URL(req.url).searchParams;
  const page = int(sp.get("page"), 1, 1, 100000);
  const limit = int(sp.get("limit"), 50, 1, 500);

  const and: any[] = [];
  if (res.where) and.push(res.where);
  const q = sp.get("q")?.trim();
  if (q && res.search?.length) {
    and.push({ OR: res.search.map((f) => ({ [f]: { contains: q, mode: "insensitive" } })) });
  }
  // Media library: news vs KYC scope, type chips, optional KYC user folder
  if (name === "media") {
    const scope = sp.get("scope")?.trim() || "news";
    if (scope === "kyc") {
      and.push({ objectKey: { startsWith: "kyc/" } });
      const userId = sp.get("userId")?.trim();
      if (userId) {
        and.push({
          OR: [{ objectKey: { startsWith: `kyc/${userId}/` } }, { uploadedBy: userId }],
        });
      }
    } else {
      // news (default): everything that is not KYC
      and.push({
        OR: [{ objectKey: null }, { NOT: { objectKey: { startsWith: "kyc/" } } }],
      });
    }
    const kind = sp.get("kind")?.trim();
    if (kind === "image" || kind === "video" || kind === "audio") {
      and.push({ mimeType: { startsWith: `${kind}/` } });
    }
  }
  for (const key of res.filters ?? []) {
    const v = sp.get(key);
    if (!v) continue;
    const def = res.fields[key];
    if (def?.t === "enum" && !def.values?.includes(v)) continue;
    and.push({ [key]: v });
  }
  const where = and.length ? { AND: and } : {};
  const d = delegate(res);
  const [items, total] = await Promise.all([
    d.findMany({ where, orderBy: res.orderBy, include: res.include, skip: (page - 1) * limit, take: limit }),
    d.count({ where }),
  ]);
  return json({ items, total, page, limit });
});

export const POST = wrap<Ctx>(async (req, { params }) => {
  const name = (await params).resource;
  const res = getRes(name);
  if (!res.create) throw new ApiError("Not allowed", 405);
  const ctx = await requireStaff(req, res.area, "edit");
  const body = await readBody(req);
  const data = buildData(res, body, "create");
  if (res.model === "factCheckClaim" && !data.claimText && !data.claimUrl && !data.imageUrl) {
    throw new ApiError("claimText, claimUrl or imageUrl required", 422);
  }
  if (res.model === "campaign") {
    const { foldCreativeFromBody } = await import("@/lib/ad-events");
    const { feedLiveBlockReason } = await import("@/lib/campaigns");
    const format = String(data.format ?? "SPONSORED_CARD");
    const creative = foldCreativeFromBody(format, body as Record<string, unknown>, data.creative);
    if (creative !== undefined) data.creative = creative;
    const block = feedLiveBlockReason(data);
    if (block) throw new ApiError(block, 422);
  }
  if (res.model === "location") await assertLocationHierarchy(data);
  if (res.model === "task" && data.locationId) {
    const { resolveNewsPlaceId } = await import("@/lib/locations");
    data.locationId = await resolveNewsPlaceId(String(data.locationId));
  }
  const item = await delegate(res).create({ data, include: res.include });
  await audit(ctx, `create:${name}`, res.area, item.id);
  return json({ item }, 201);
});
