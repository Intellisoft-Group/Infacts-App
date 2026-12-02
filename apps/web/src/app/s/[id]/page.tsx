import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { cardPlacePin } from "@/lib/location-labels";
import { readerHeroUrl } from "@/lib/ingest/images";
import { publicMediaUrl } from "@/lib/media-url";
import { storyInclude } from "@/lib/serializers";
import { timeAgo } from "@/lib/admin-data";
import { BrandLockup } from "@/components/Logo";
import StoryCard from "@/components/StoryCard";
import ShareGetAppPrompt from "./ShareGetAppPrompt";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
};

async function load(id: string, lang?: string) {
  const story = await prisma.story.findUnique({ where: { id }, include: storyInclude });
  if (!story || story.status !== "PUBLISHED" || story.legalHold) return null;
  const edition =
    story.editions.find((e) => e.language === lang) ??
    story.editions.find((e) => e.language === "en") ??
    story.editions[0];
  if (!edition) return null;
  return { story, edition };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const { lang } = await searchParams;
  const data = await load(id, lang);
  if (!data) return { title: "Story not found", robots: { index: false } };
  const { story, edition } = data;
  // Reader-facing share URL — never desk (staff login).
  const base =
    process.env.NEXT_PUBLIC_SHARE_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "https://read.infacts.net";
  const url = `${base.replace(/\/+$/, "")}/s/${story.id}`;
  const description = edition.body.replace(/\s+/g, " ").trim().slice(0, 160);
  const realHero = readerHeroUrl(story.heroUrl, story.imageOrigin);
  const heroAbs = realHero
    ? realHero.startsWith("/")
      ? base + realHero
      : realHero
    : `${base}/brand/infacts-brand-cover.webp`;
  const images = [{ url: heroAbs }];
  return {
    title: edition.headline,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      siteName: "Infacts",
      title: edition.headline,
      description,
      url,
      images,
      publishedTime: story.publishedAt?.toISOString(),
      section: story.category?.nameEn,
    },
    twitter: { card: "summary_large_image", title: edition.headline, description, images: images.map((i) => i.url) },
  };
}

const LANG_NAMES: Record<string, string> = { en: "English", te: "తెలుగు", hi: "हिन्दी", ta: "தமிழ்", kn: "ಕನ್ನಡ" };

/** Shared story web page — design/source/ShareWeb.dc.html (3-11). */
export default async function SharePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { lang } = await searchParams;
  const data = await load(id, lang);
  if (!data) notFound();
  const { story, edition } = data;
  const playUrl =
    process.env.NEXT_PUBLIC_PLAY_STORE_URL ||
    "https://play.google.com/store/apps/details?id=com.infacts.reader";
  const appStoreUrl = process.env.NEXT_PUBLIC_APP_STORE_URL || "";
  const author = story.author?.name ?? "Infacts Desk";
  const chip = (story.category?.nameEn ?? story.location?.name ?? "News").toUpperCase();
  const published = story.publishedAt ?? story.createdAt;
  const dateLabel = published
    ? new Date(published).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : "";

  return (
    <div className="sw">
      <header className="sw-head">
        <Link href="/" className="logo" aria-label="Infacts">
          <BrandLockup size={30} tone="dark" />
        </Link>
        <ShareGetAppPrompt storyId={story.id} playUrl={playUrl} appStoreUrl={appStoreUrl || undefined} />
      </header>

      <main>
        <div className="sw-stage">
          <div className="sw-frame">
            <div className="sw-scale">
              <StoryCard
                item={{
                  chip,
                  breaking: story.breaking,
                  initial: author.charAt(0).toUpperCase(),
                  source: author,
                  designation:
                    story.author?.staff?.role?.name ??
                    (story.author?.kind === "CONTRIBUTOR" ? "Contributor" : story.author?.verifiedStaff ? "Infacts Desk" : null),
                  verified: !!story.author?.verifiedStaff,
                  contributor: story.author?.kind === "CONTRIBUTOR",
                  time: timeAgo(story.publishedAt ?? story.createdAt),
                  dateLabel,
                  location: cardPlacePin(story.location) ?? null,
                  title: edition.headline,
                  body: edition.body,
                  heroUrl: publicMediaUrl(readerHeroUrl(story.heroUrl, story.imageOrigin)),
                  lang: edition.language,
                  readHref: story.sourceUrl?.trim() || undefined,
                }}
              />
            </div>
          </div>
        </div>

        {story.editions.length > 1 && (
          <div className="actions" style={{ justifyContent: "center", paddingBottom: 12 }}>
            {story.editions.map((e) => (
              <a key={e.language} className={`chip${e.language === edition.language ? " on" : ""}`} href={`?lang=${e.language}`}>
                {LANG_NAMES[e.language] ?? e.language.toUpperCase()}
              </a>
            ))}
          </div>
        )}

        <section className="sw-cta">
          <span className="t">News from your area in 60 words</span>
          <div className="sw-store">
            <a href={playUrl} rel="noopener noreferrer">
              Get it on Google Play
            </a>
            {appStoreUrl ? (
              <a href={appStoreUrl} rel="noopener noreferrer">
                App Store
              </a>
            ) : null}
          </div>
          <span style={{ fontSize: 12, color: "var(--grey-600)" }}>Opens straight to this story after installing.</span>
        </section>
      </main>

      <footer className="sw-foot">
        <div>
          © {new Date().getFullYear()} <b>Repute Media Group</b>. All rights reserved.
        </div>
        <div style={{ marginTop: 4 }}>
          Every story fact-checked before it flips. <a href="mailto:grievance@infacts.net">Report a problem</a>
        </div>
      </footer>
    </div>
  );
}
