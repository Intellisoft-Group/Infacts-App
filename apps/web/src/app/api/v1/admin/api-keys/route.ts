import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/auth";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  await requireStaff(req, "settings", "view");
  const items = await prisma.apiKey.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, prefix: true, scopes: true, active: true, lastUsedAt: true, createdAt: true },
  });
  return json({ items });
});

/** Returns the plaintext key exactly once. */
export const POST = wrap(async (req) => {
  const ctx = await requireStaff(req, "settings", "edit");
  const b = await readBody(req);
  const name = str(b.name, 80);
  if (!name) throw new ApiError("name required", 422);
  const scopes = Array.isArray(b.scopes) ? b.scopes.filter((s: unknown) => typeof s === "string") : [];
  const key = "ifk_" + randomBytes(24).toString("hex");
  const row = await prisma.apiKey.create({
    data: { name, keyHash: hashToken(key), prefix: key.slice(0, 10), scopes },
  });
  await audit(ctx, "apikey:create", "settings", row.id);
  return json({ id: row.id, key, prefix: row.prefix }, 201);
});
