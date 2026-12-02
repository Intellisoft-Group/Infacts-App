import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { bestEdition } from "@/lib/serializers";
import { publicMediaUrl } from "@/lib/media-url";
import { publishDueStories } from "@/lib/stories";
import { storyWhereForScope } from "@/lib/staff-scope";
import { Icon, PageHeader, TabsNav, fmtNum } from "@/components/admin/ui";
import NewsArticlesTable from "@/components/admin/NewsArticlesTable";
import { timeAgo } from "@/lib/admin-data";

export const metadata = { title: "News articles" };
export const dynamic = "force-dynamic";

const TABS: { label: string; status?: string }[] = [
  { label: "All" },
  { label: "Drafts", status: "DRAFT" },
  { label: "Review queue", status: "IN_REVIEW" },
  { label: "Scheduled", status: "SCHEDULED" },
  { label: "Published", status: "PUBLISHED" },
  { label: "Rejected", status: "REJECTED" },
];
const TINTS = ["#E4F3F1", "#FDEEEA", "#F6D9C9", "#FCEFC7", "#EFE3F6", "#D5E6F7"];
const DATES: Record<string, number> = { today: 1, week: 7, month: 30 };
const PAGE = 20;

export default async function PostsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { canEdit, ctx } = await requirePage("posts");
  await publishDueStories();
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const tab = TABS.find((t) => t.label === sp.tab) ?? TABS[0];

  const base: Prisma.StoryWhereInput = {};
  const scopeWhere = await storyWhereForScope(ctx.districtScope);
  if (scopeWhere) base.AND = [...((base.AND as Prisma.StoryWhereInput[]) ?? []), scopeWhere];
  if (sp.category) base.categoryId = sp.category;
  if (sp.lang) base.editions = { some: { language: sp.lang } };
  if (sp.date && DATES[sp.date]) base.updatedAt = { gte: new Date(Date.now() - DATES[sp.date] * 86_400_000) };
  const place = sp.place?.trim().slice(0, 80);
  if (place) {
    const hit = { contains: place, mode: "insensitive" as const };
    base.location = {
      OR: [
        { name: hit },
        { parent: { name: hit } },
        { parent: { parent: { name: hit } } },
        { parent: { parent: { parent: { name: hit } } } },
      ],
    };
  }
  if (sp.q) {
    base.editions = {
      some: {
        ...(sp.lang ? { language: sp.lang } : {}),
        OR: [{ headline: { contains: sp.q, mode: "insensitive" } }, { body: { contains: sp.q, mode: "insensitive" } }],
      },
    };
  }
  const where: Prisma.StoryWhereInput = { ...base, ...(tab.status ? { status: tab.status as never } : {}) };

  const [rows, total, counts, categories] = await Promise.all([
    prisma.story.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: {
        editions: true,
        category: true,
        location: true,
        author: true,
        sourceFeed: { select: { language: true } },
      },
    }),
    prisma.story.count({ where }),
    prisma.story.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
    prisma.category.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);
  const by = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));
  const all = counts.reduce((n, c) => n + c._count._all, 0);
  const pages = Math.max(1, Math.ceil(total / PAGE));

  const keep = (over: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    Object.entries({ ...sp, ...over }).forEach(([k, v]) => v && u.set(k, v));
    const s = u.toString();
    return s ? `?${s}` : "";
  };

  const tableRows = rows.map((s, i) => {
    const e = bestEdition(s, s.sourceFeed?.language);
    const tint = TINTS[(s.category?.nameEn?.length ?? i) % TINTS.length];
    return {
      id: s.id,
      status: s.status,
      headline: e?.headline ?? "(untitled)",
      category: s.category?.nameEn ?? "Uncategorised",
      author: s.author?.name ?? "—",
      langs: s.editions.map((x) => x.language.toUpperCase()).join(" · ") || "—",
      location: s.location?.name ?? "—",
      heroUrl: publicMediaUrl(s.heroUrl),
      tint,
      breaking: s.breaking,
      legalHold: s.legalHold,
      live: s.status === "PUBLISHED",
      viewCount: s.viewCount,
      likeCount: s.likeCount,
      dislikeCount: s.dislikeCount,
      commentCount: s.commentCount,
      shareCount: s.shareCount,
      subLine:
        s.status === "SCHEDULED" && s.scheduledAt
          ? `Scheduled ${s.scheduledAt.toLocaleString("en-IN", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
              timeZone: "Asia/Kolkata",
            })}`
          : timeAgo(s.publishedAt ?? s.createdAt),
    };
  });

  return (
    <>
      <PageHeader title="News articles">
        {canEdit && (
          <Link href="/admin/posts/new" className="btn primary">
            + New article
          </Link>
        )}
      </PageHeader>

      <TabsNav
        tabs={TABS.map((t) => ({
          label: t.label,
          href: `/admin/posts${keep({ tab: t.status ? t.label : undefined, page: undefined })}`,
          count: t.status ? by[t.status] ?? 0 : all,
          active: t.label === tab.label,
        }))}
      />

      <div className="card">
        <form className="toolbar" method="get">
          {tab.status && <input type="hidden" name="tab" value={tab.label} />}
          <label className="dash-search" style={{ minWidth: 240, flex: "1 1 240px", maxWidth: 360 }}>
            <Icon name="search" />
            <input aria-label="Search headlines" name="q" defaultValue={sp.q} placeholder="Search headlines" />
          </label>
          <select className="select" name="lang" aria-label="Language" defaultValue={sp.lang ?? ""}>
            <option value="">All languages</option>
            <option value="te">Telugu</option>
            <option value="ta">Tamil</option>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
          </select>
          <select className="select" name="category" aria-label="Category" defaultValue={sp.category ?? ""}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameEn}
              </option>
            ))}
          </select>
          <input
            className="input"
            name="place"
            aria-label="Place"
            defaultValue={sp.place}
            placeholder="Place (state, district, town/village…)"
            style={{ minWidth: 200, maxWidth: 240 }}
          />
          <select className="select" name="date" aria-label="Date" defaultValue={sp.date ?? ""}>
            <option value="">Any time</option>
            <option value="today">Today</option>
            <option value="week">Last 7 days</option>
            <option value="month">Last 30 days</option>
          </select>
          <button className="btn sm">Filter</button>
          {(sp.q || sp.lang || sp.category || sp.date || sp.place) && (
            <Link href={`/admin/posts${tab.status ? `?tab=${encodeURIComponent(tab.label)}` : ""}`} className="btn sm">
              Reset
            </Link>
          )}
        </form>

        <NewsArticlesTable rows={tableRows} canEdit={canEdit} />

        <div className="pager">
          <span>
            Showing {total === 0 ? 0 : (page - 1) * PAGE + 1}–{Math.min(page * PAGE, total)} of {fmtNum(total)}
          </span>
          <div className="actions">
            {page > 1 ? (
              <Link className="btn sm" href={keep({ page: String(page - 1) })}>
                Previous
              </Link>
            ) : (
              <button className="btn sm" disabled>
                Previous
              </button>
            )}
            {page < pages ? (
              <Link className="btn sm" href={keep({ page: String(page + 1) })}>
                Next
              </Link>
            ) : (
              <button className="btn sm" disabled>
                Next
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
