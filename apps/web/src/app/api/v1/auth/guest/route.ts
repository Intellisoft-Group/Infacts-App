import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { readBody, str, wrap } from "@/lib/http";
import { issueSession } from "@/lib/session";
import { normalizeProductLang } from "@/lib/langs";

export const POST = wrap(async (req) => {
  const { assertPublicRateLimit } = await import("@/lib/public-rate-limit");
  await assertPublicRateLimit(req, "guest", 30, 60 * 60_000);
  const b = await readBody(req);
  const language = normalizeProductLang(str(b.language, 5));
  const user = await prisma.user.create({
    data: { guest: true, kind: "READER", language, name: "Guest" },
  });
  return json(await issueSession(user.id), 201);
});
