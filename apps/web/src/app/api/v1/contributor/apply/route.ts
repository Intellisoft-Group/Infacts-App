import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, requireUser, str, wrap } from "@/lib/http";

export const POST = wrap(async (req) => {
  const user = await requireUser(req);
  if (user.guest) throw new ApiError("Sign in with your phone to apply", 403);
  if (user.kind !== "READER") throw new ApiError("Already a contributor", 409);
  const b = await readBody(req);
  const fullName = str(b.fullName ?? b.name, 100);
  if (!fullName) throw new ApiError("fullName required", 422);
  const languages = Array.isArray(b.languages)
    ? (b.languages as unknown[]).filter((l): l is string => typeof l === "string")
    : [];
  const data = {
    fullName,
    city: str(b.city, 100),
    about: str(b.about, 1000),
    languages,
    idFrontUrl: str(b.idFrontUrl, 500),
    idBackUrl: str(b.idBackUrl, 500),
    selfieUrl: str(b.selfieUrl, 500),
    status: "UNDER_REVIEW" as const,
    rejectReason: null,
  };
  const existing = await prisma.contributorApplication.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });
  if (existing?.status === "APPROVED") throw new ApiError("Already approved", 409);
  const application = existing && existing.status !== "REJECTED"
    ? await prisma.contributorApplication.update({ where: { id: existing.id }, data })
    : await prisma.contributorApplication.create({ data: { ...data, userId: user.id } });
  if (!user.name) await prisma.user.update({ where: { id: user.id }, data: { name: fullName } });
  return json({ application }, existing ? 200 : 201);
});
