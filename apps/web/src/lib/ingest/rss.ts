import { createHash } from "crypto";

export type ParsedFeedItem = {
  guid: string;
  url: string;
  title: string;
  body: string;
  summary: string;
  publishedAt: Date | null;
  imageUrl: string | null;
  payload: Record<string, unknown>;
};

export type FeedParseKind =
  | "rss_atom"
  | "news_sitemap"
  | "sitemap"
  | "sitemap_index"
  | "json_feed"
  | "unknown";

const FEED_UA =
  "Mozilla/5.0 (compatible; InfactsBot/1.0; +https://desk.infacts.net) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const FEED_ACCEPT =
  "application/rss+xml, application/atom+xml, application/feed+json, application/json, application/xml, text/xml, */*;q=0.8";

/** Max child sitemaps to follow from a sitemap index in one poll. */
const SITEMAP_INDEX_CHILD_CAP = 5;
/** Soft cap on items returned from a single fetch (newest-first when dated). */
export const FEED_ITEM_SOFT_CAP = 500;

function decodeXml(text: string) {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&zwnj;/gi, "")
    .replace(/&zwj;/gi, "")
    .replace(/&lrm;/gi, "")
    .replace(/&rlm;/gi, "")
    .replace(/&shy;/gi, "")
    .replace(/&#(?:8203|8204|8205|65279);/g, "")
    .replace(/&#x0*200[b-dB-D];/gi, "")
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripTags(text: string) {
  return decodeXml(text).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function tag(block: string, names: string[]) {
  for (const name of names) {
    const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
    if (m?.[1]) return stripTags(m[1]);
  }
  return "";
}

function attr(block: string, tagName: string, attrName: string) {
  const m = block.match(new RegExp(`<${tagName}[^>]*${attrName}=["']([^"']+)["'][^>]*>`, "i"));
  return m?.[1]?.trim() ?? "";
}

function parseDate(raw: string | null | undefined): Date | null {
  if (!raw?.trim()) return null;
  const d = new Date(raw.trim());
  return Number.isNaN(d.getTime()) ? null : d;
}

function titleFromUrl(url: string): string {
  try {
    const path = new URL(url).pathname.replace(/\/+$/, "");
    const slug = path.split("/").filter(Boolean).pop() || "";
    return slug
      .replace(/-\d{5,}\.html?$/i, "")
      .replace(/\.html?$/i, "")
      .replace(/[-_]+/g, " ")
      .trim();
  } catch {
    return "";
  }
}

export function canonicalUrl(input: string) {
  try {
    const u = new URL(input.trim());
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"].forEach((k) =>
      u.searchParams.delete(k)
    );
    u.hash = "";
    return u.toString();
  } catch {
    return input.trim();
  }
}

export function fingerprint(domain: string, title: string, publishedAt: Date | null) {
  const bucket = publishedAt ? publishedAt.toISOString().slice(0, 10) : "nodate";
  const key = (title || "").toLowerCase().trim() || "notitle";
  return createHash("sha1")
    .update(`${domain}|${key}|${bucket}`)
    .digest("hex");
}

/** Near-dupe key: same title + domain (ignore calendar day) for 24h guards. */
export function nearDupeFingerprint(domain: string, title: string) {
  return createHash("sha1")
    .update(`${domain}|${title.toLowerCase().trim()}|near`)
    .digest("hex");
}

function pickImage(block: string) {
  return (
    attr(block, "media:content", "url") ||
    attr(block, "media:thumbnail", "url") ||
    attr(block, "enclosure", "url") ||
    tag(block, ["image:loc"]) ||
    attr(block, "img", "src") ||
    null
  );
}

function pickLink(block: string) {
  const atom = attr(block, "link", "href");
  if (atom) return atom;
  return tag(block, ["link", "loc"]);
}

function sortNewestFirst(items: ParsedFeedItem[]): ParsedFeedItem[] {
  return [...items].sort((a, b) => {
    const ta = a.publishedAt?.getTime() ?? 0;
    const tb = b.publishedAt?.getTime() ?? 0;
    if (tb !== ta) return tb - ta;
    return a.url < b.url ? 1 : a.url > b.url ? -1 : 0;
  });
}

function capItems(items: ParsedFeedItem[], cap = FEED_ITEM_SOFT_CAP): ParsedFeedItem[] {
  if (items.length <= cap) return items;
  return sortNewestFirst(items).slice(0, cap);
}

/** Detect syndication format from response body. */
export function detectFeedKind(body: string): FeedParseKind {
  const head = body.slice(0, 4000);
  const trimmed = body.trimStart();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const j = JSON.parse(body) as { version?: string; items?: unknown };
      if (
        typeof j?.version === "string" &&
        j.version.includes("jsonfeed.org") &&
        Array.isArray(j.items)
      ) {
        return "json_feed";
      }
    } catch {
      /* fall through */
    }
  }
  if (/<sitemapindex[\s>]/i.test(head)) return "sitemap_index";
  if (/<urlset[\s>]/i.test(head)) {
    if (/news:news|xmlns:news=/i.test(body.slice(0, 50_000))) return "news_sitemap";
    return "sitemap";
  }
  if (/<(rss|rdf:RDF|feed)[\s>]/i.test(head) || /<(item|entry)[\s>]/i.test(head)) {
    return "rss_atom";
  }
  return "unknown";
}

/** RSS 2 / Atom / RDF — existing Indic-safe rules. */
export function parseFeedXml(xml: string): ParsedFeedItem[] {
  const raw = decodeXml(xml);
  const blocks = [...raw.matchAll(/<(item|entry)\b[\s\S]*?>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]);
  const out: ParsedFeedItem[] = [];
  for (const block of blocks) {
    const title = tag(block, ["title"]);
    const url = canonicalUrl(pickLink(block));
    if (!url) continue;
    if (!title && !url) continue;
    const guid = tag(block, ["guid", "id"]) || url;
    const taglineRaw = tag(block, ["media:title", "subtitle", "itunes:subtitle", "media:description"]);
    const description = tag(block, ["description", "summary"]);
    const encoded = tag(block, ["content:encoded", "content"]);
    const resolvedTitle = title || titleFromUrl(url);
    if (!resolvedTitle) continue;
    const tagline = taglineRaw && taglineRaw !== resolvedTitle ? taglineRaw : "";
    const summary = tagline;
    const body = encoded || tagline || "";
    const publishedRaw = tag(block, ["pubDate", "published", "updated", "dc:date"]);
    const publishedAt = parseDate(publishedRaw);
    out.push({
      guid,
      url,
      title: resolvedTitle,
      body,
      summary,
      publishedAt,
      imageUrl: pickImage(block) || null,
      payload: { title: resolvedTitle, url, guid, tagline, description, summary, publishedRaw, kind: "rss_atom" },
    });
  }
  return out;
}

/** Google News sitemap: urlset + news:news. */
export function parseNewsSitemap(xml: string): ParsedFeedItem[] {
  const blocks = [...xml.matchAll(/<url\b[\s\S]*?<\/url>/gi)].map((m) => m[0]);
  const out: ParsedFeedItem[] = [];
  for (const block of blocks) {
    const loc = tag(block, ["loc"]);
    const url = canonicalUrl(loc);
    if (!url) continue;
    const title = tag(block, ["news:title"]) || titleFromUrl(url);
    const publishedAt = parseDate(tag(block, ["news:publication_date"])) || parseDate(tag(block, ["lastmod"]));
    const imageUrl = tag(block, ["image:loc"]) || null;
    const pubName = tag(block, ["news:name"]);
    const lang = tag(block, ["news:language"]);
    out.push({
      guid: url,
      url,
      title: title || url,
      body: "",
      summary: "",
      publishedAt,
      imageUrl,
      payload: {
        kind: "news_sitemap",
        title,
        url,
        pubName,
        language: lang,
        publishedRaw: tag(block, ["news:publication_date"]),
      },
    });
  }
  return out;
}

/** Plain XML sitemap urlset (loc + optional lastmod). */
export function parseUrlsetSitemap(xml: string): ParsedFeedItem[] {
  const blocks = [...xml.matchAll(/<url\b[\s\S]*?<\/url>/gi)].map((m) => m[0]);
  const out: ParsedFeedItem[] = [];
  for (const block of blocks) {
    const loc = tag(block, ["loc"]);
    const url = canonicalUrl(loc);
    if (!url) continue;
    // Skip non-article assets often listed in full sitemaps
    if (/\.(jpg|jpeg|png|gif|webp|pdf|css|js|xml)(\?|$)/i.test(url)) continue;
    const title = titleFromUrl(url);
    const publishedAt = parseDate(tag(block, ["lastmod"]));
    const imageUrl = tag(block, ["image:loc"]) || null;
    out.push({
      guid: url,
      url,
      title: title || url,
      body: "",
      summary: "",
      publishedAt,
      imageUrl,
      payload: { kind: "sitemap", url, lastmod: tag(block, ["lastmod"]) },
    });
  }
  return out;
}

/** Child sitemap URLs from a sitemap index. */
export function parseSitemapIndexLocs(xml: string): string[] {
  const blocks = [...xml.matchAll(/<sitemap\b[\s\S]*?<\/sitemap>/gi)].map((m) => m[0]);
  const locs: string[] = [];
  for (const block of blocks) {
    const loc = tag(block, ["loc"]);
    if (loc) locs.push(loc.trim());
  }
  return locs;
}

/** JSON Feed 1.x */
export function parseJsonFeed(raw: string): ParsedFeedItem[] {
  const j = JSON.parse(raw) as {
    version?: string;
    items?: Array<{
      id?: string;
      url?: string;
      external_url?: string;
      title?: string;
      content_text?: string;
      content_html?: string;
      summary?: string;
      image?: string;
      banner_image?: string;
      date_published?: string;
      date_modified?: string;
      attachments?: Array<{ url?: string; mime_type?: string }>;
    }>;
  };
  const out: ParsedFeedItem[] = [];
  for (const item of j.items || []) {
    const url = canonicalUrl(item.url || item.external_url || "");
    if (!url) continue;
    const title = (item.title || "").trim() || titleFromUrl(url);
    if (!title) continue;
    const summary = (item.summary || "").trim();
    const body = (item.content_html || item.content_text || summary || "").trim();
    const publishedAt = parseDate(item.date_published) || parseDate(item.date_modified);
    const attImg = (item.attachments || []).find((a) => (a.mime_type || "").startsWith("image/"))?.url;
    const imageUrl = item.image || item.banner_image || attImg || null;
    out.push({
      guid: String(item.id || url),
      url,
      title,
      body,
      summary,
      publishedAt,
      imageUrl,
      payload: { kind: "json_feed", id: item.id, title, url },
    });
  }
  return out;
}

async function fetchText(url: string): Promise<string> {
  const { safeFetch } = await import("../safe-fetch");
  const res = await safeFetch(url, {
    headers: {
      accept: FEED_ACCEPT,
      "user-agent": FEED_UA,
      "accept-language": "te,hi,ta,en;q=0.9",
    },
    timeoutMs: 20_000,
  });
  if (!res.ok) throw new Error(`Feed fetch failed (${res.status}) for ${url}`);
  const text = await res.text();
  if (text.length > 8 * 1024 * 1024) throw new Error(`Feed body too large for ${url}`);
  return text;
}

/**
 * Parse a single document body into items (no index follow).
 */
export function parseFeedBody(body: string, kind?: FeedParseKind): ParsedFeedItem[] {
  const detected = kind && kind !== "unknown" ? kind : detectFeedKind(body);
  switch (detected) {
    case "json_feed":
      return parseJsonFeed(body);
    case "news_sitemap":
      return parseNewsSitemap(body);
    case "sitemap":
      return parseUrlsetSitemap(body);
    case "rss_atom":
      return parseFeedXml(body);
    case "sitemap_index":
      return [];
    default: {
      // Last resort: try RSS then news sitemap
      const rss = parseFeedXml(body);
      if (rss.length) return rss;
      const news = parseNewsSitemap(body);
      if (news.length) return news;
      return parseUrlsetSitemap(body);
    }
  }
}

/**
 * Universal fetch: RSS/Atom/RDF, Google News sitemap, plain sitemap,
 * sitemap index (limited children), JSON Feed.
 */
export async function fetchFeedItems(feedUrl: string): Promise<ParsedFeedItem[]> {
  const body = await fetchText(feedUrl);
  const kind = detectFeedKind(body);

  if (kind === "sitemap_index") {
    const children = parseSitemapIndexLocs(body).slice(0, SITEMAP_INDEX_CHILD_CAP);
    const merged: ParsedFeedItem[] = [];
    const seen = new Set<string>();
    for (const child of children) {
      try {
        const childBody = await fetchText(child);
        const childKind = detectFeedKind(childBody);
        const items =
          childKind === "sitemap_index"
            ? [] // do not recurse deeper
            : parseFeedBody(childBody, childKind);
        for (const it of items) {
          if (seen.has(it.url)) continue;
          seen.add(it.url);
          merged.push(it);
        }
      } catch (e) {
        console.warn("[feed] sitemap index child failed", child, e);
      }
    }
    return capItems(merged);
  }

  return capItems(parseFeedBody(body, kind));
}
