import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, requireUser, str, wrap } from "@/lib/http";
import { isProductLang } from "@/lib/langs";

/** Real uploaded KYC URL — reject placeholders / empty. */
function requireKycUrl(raw: unknown, label: string): string {
  const u = str(raw, 500);
  if (!u) throw new ApiError(`${label} required — upload the photo first`, 422);
  if (/^pending:\/\//i.test(u)) {
    throw new ApiError(`${label} is not uploaded yet`, 422);
  }
  if (!/^https?:\/\//i.test(u) && !u.startsWith("/media/") && !u.startsWith("kyc/")) {
    throw new ApiError(`${label} must be a stored media URL`, 422);
  }
  return u;
}

export const POST = wrap(async (req) => {
  const user = await requireUser(req);
  if (user.guest) throw new ApiError("Sign in with your phone to apply", 403);
  if (user.kind !== "READER") throw new ApiError("Already a contributor", 409);
  const b = await readBody(req);
  const fullName = str(b.fullName ?? b.name, 100);
  if (!fullName) throw new ApiError("fullName required", 422);
  const languages = Array.isArray(b.languages)
    ? (b.languages as unknown[])
        .filter((l): l is string => typeof l === "string")
        .map((l) => l.trim().toLowerCase())
        .filter((l) => isProductLang(l))
    : [];
  const data = {
    fullName,
    city: str(b.city, 100),
    about: str(b.about, 1000),
    languages,
    idFrontUrl: requireKycUrl(b.idFrontUrl, "ID front"),
    idBackUrl: requireKycUrl(b.idBackUrl, "ID back"),
    selfieUrl: requireKycUrl(b.selfieUrl, "Selfie"),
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
