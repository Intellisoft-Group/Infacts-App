import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "Audio briefs" };
export const dynamic = "force-dynamic";

const LANGS = [
  { value: "en", label: "English" },
  { value: "te", label: "Telugu" },
  { value: "hi", label: "Hindi" },
  { value: "ta", label: "Tamil" },
  { value: "kn", label: "Kannada" },
];

export default async function AudioPage() {
  const { canEdit } = await requirePage("audio");
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const [today, active, total, langs, secs] = await Promise.all([
    prisma.audioBrief.count({ where: { publishedAt: { gte: start } } }),
    prisma.audioBrief.count({ where: { active: true } }),
    prisma.audioBrief.count(),
    prisma.audioBrief.groupBy({ by: ["language"], where: { active: true } }),
    prisma.audioBrief.aggregate({ where: { publishedAt: { gte: start } }, _sum: { durationSec: true } }),
  ]);
  const mins = Math.round((secs._sum.durationSec ?? 0) / 60);
  return (
    <>
      <PageHeader title="Audio briefs" />
      <div className="grid-kpi">
        <Kpi compact label="Briefs today" value={fmtNum(today)} />
        <Kpi compact label="Active briefs" value={fmtNum(active)} hint={`${fmtNum(total)} in total`} />
        <Kpi compact label="Languages covered" value={langs.length} hint={langs.map((l) => l.language.toUpperCase()).join(" · ") || undefined} />
        <Kpi compact label="Audio today" value={`${mins} min`} />
      </div>
      <ResourceManager
        resource="audio"
        title="Briefs"
        canEdit={canEdit}
        createLabel="New brief"
        emptyText="No audio briefs yet"
        columns={[
          { key: "title", label: "Brief", type: "strong" },
          { key: "language", label: "Language", type: "chip" },
          { key: "durationSec", label: "Seconds", type: "num" },
          { key: "audioUrl", label: "Audio", type: "link" },
          { key: "active", label: "Status", type: "live" },
          { key: "publishedAt", label: "Published", type: "date" },
        ]}
        fields={[
          { key: "title", label: "Title", required: true, full: true },
          { key: "language", label: "Language", type: "select", required: true, default: "en", options: LANGS },
          { key: "durationSec", label: "Duration (seconds)", type: "number", default: 60 },
          { key: "audioUrl", label: "Audio URL", type: "url", required: true, full: true, help: "Upload in Media, then paste the /media/… URL" },
          { key: "publishedAt", label: "Publish at", type: "datetime" },
          { key: "chapters", label: "Chapters (JSON, optional)", type: "json", help: '[{"t":0,"title":"Top story"}]' },
          { key: "active", label: "Active", type: "checkbox", default: true },
        ]}
        filters={[{ key: "language", label: "Language", options: LANGS }]}
      />
    </>
  );
}