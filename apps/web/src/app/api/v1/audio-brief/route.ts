import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { str, wrap } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const language = str(new URL(req.url).searchParams.get("language") ?? undefined, 5) ?? "en";
  let rows = await prisma.audioBrief.findMany({
    where: { active: true, language },
    orderBy: { publishedAt: "desc" },
    take: 10,
  });
  if (rows.length === 0 && language !== "en") {
    rows = await prisma.audioBrief.findMany({
      where: { active: true, language: "en" },
      orderBy: { publishedAt: "desc" },
      take: 10,
    });
  }
  const items = rows.map((a) => ({
    id: a.id,
    language: a.language,
    title: a.title,
    audioUrl: a.audioUrl,
    durationSec: a.durationSec,
    publishedAt: a.publishedAt,
    chapters: a.chapters,
  }));
  return json({ items, brief: items[0] ?? null });
});
