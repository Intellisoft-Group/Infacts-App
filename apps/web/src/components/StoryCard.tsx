import DelayedHeroImg from "@/components/DelayedHeroImg";
import { Icon } from "@/components/admin/ui";
import { fitCardBodyDisplay } from "@/lib/card-budget";

export type StoryCardItem = {
  chip: string;
  breaking?: boolean;
  initial: string;
  source: string;
  /** Role / designation under author on hero strip */
  designation?: string | null;
  verified?: boolean;
  contributor?: boolean;
  time: string;
  /** Absolute date e.g. 30 November 2026 */
  dateLabel?: string;
  title: string;
  body: string;
  heroUrl?: string | null;
  /** Place name on hero (no PIN) */
  location?: string | null;
  /** hero tint when there is no image */
  tint?: string;
  lang?: string;
  readHref?: string;
  /** sponsored card: footer button label replaces "Read full story" */
  cta?: string;
};

export function VerifiedTick({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label="Verified Infacts staff">
      <path
        fill="#1A73E8"
        d="M12.0 0.8 L14.4 2.9 L17.6 2.3 L18.6 5.4 L21.7 6.4 L21.1 9.6 L23.2 12.0 L21.1 14.4 L21.7 17.6 L18.6 18.6 L17.6 21.7 L14.4 21.1 L12.0 23.2 L9.6 21.1 L6.4 21.7 L5.4 18.6 L2.3 17.6 L2.9 14.4 L0.8 12.0 L2.9 9.6 L2.3 6.4 L5.4 5.4 L6.4 2.3 L9.6 2.9Z"
      />
      <path d="M7.6 12.3l3 3 5.8-6" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function placeOnly(raw?: string | null) {
  let s = (raw || "").trim();
  if (!s) return "";
  s = s.replace(/\s*[-–—,]?\s*\d{6}\s*$/, "").trim();
  if (s.includes("›")) s = s.split("›").pop()!.trim();
  else if (s.includes(">")) s = s.split(">").pop()!.trim();
  return s.replace(/\s*[-–—,]?\s*\d{6}\s*$/, "").trim();
}

/** Soft-wrap long Latin/URL tokens only — never split Telugu/Hindi words. */
function isAsciiSoftBreakToken(token: string) {
  if (!token) return false;
  const lower = token.toLowerCase();
  if (lower.includes("://") || lower.includes("www.") || token.includes("@")) return true;
  let ascii = 0;
  for (const ch of token) {
    const c = ch.codePointAt(0) ?? 0;
    if (c >= 0x20 && c <= 0x7e) ascii += 1;
  }
  return ascii >= Math.ceil([...token].length * 0.85);
}

function softBreakLongTokens(text: string, maxRun = 10, every = 6) {
  const trimmed = text.trim();
  if (!trimmed) return text;
  return trimmed
    .split(/\s+/)
    .map((token) => {
      const chars = [...token];
      if (chars.length <= maxRun || !isAsciiSoftBreakToken(token)) return token;
      let out = "";
      chars.forEach((ch, i) => {
        if (i > 0 && i % every === 0) out += "\u200B";
        out += ch;
      });
      return out;
    })
    .join(" ");
}

/** Desk live preview — matches Flutter FeedCard (Card.dc.html). */
export default function StoryCard({
  item,
  /** News cards use grapheme fit; ads pass false so short sponsored copy is not mangled. */
  fitBody = true,
}: {
  item: StoryCardItem;
  fitBody?: boolean;
}) {
  const placeLabel = item.breaking ? "BREAKING" : placeOnly(item.location);
  const readHref = (item.readHref || "").trim();
  const showRead = Boolean(readHref || item.cta);
  const dateLabel = item.dateLabel || "";
  const title = softBreakLongTokens(item.title, 8, 5);
  const rawBody = fitBody ? fitCardBodyDisplay(item.title, item.body, { language: item.lang }) : item.body;
  const body = softBreakLongTokens(rawBody);

  return (
    <article className="scard" lang={item.lang}>
      <div className="scard-hero">
        <DelayedHeroImg src={item.heroUrl} tint={item.tint} />
        <div className="scard-hero-fade" aria-hidden="true" />
        {item.chip ? (
          <span className={`scard-chip top${item.breaking ? " breaking" : ""}`}>{item.chip}</span>
        ) : null}
        <div className="scard-hero-meta">
          <div className="scard-hero-author">
            <span className="scard-ini light">{item.initial}</span>
            <span className="scard-hero-author-text">
              <span className="scard-src light">
                {item.source}
                {item.verified && <VerifiedTick size={14} />}
              </span>
              {item.designation ? <span className="scard-role">{item.designation}</span> : null}
            </span>
          </div>
          {placeLabel ? (
            <span className="scard-place">
              <Icon name="pin" size={13} />
              {placeLabel}
            </span>
          ) : null}
        </div>
      </div>
      {item.breaking && <div className="scard-bar" />}
      <div className="scard-body">
        <h2>{title}</h2>
        <p>{body}</p>
        {(showRead || dateLabel || item.time) && (
          <div className="scard-date-row">
            {showRead ? (
              readHref ? (
                <a href={readHref} className="scard-read">
                  <Icon name="external" size={16} />
                  <span>{item.cta ?? "Read full story"}</span>
                </a>
              ) : (
                <span className="scard-read">
                  <Icon name="external" size={16} />
                  <span>{item.cta ?? "Read full story"}</span>
                </span>
              )
            ) : (
              <span />
            )}
            {dateLabel ? <span className="scard-date">{dateLabel}</span> : null}
          </div>
        )}
      </div>
      <footer className="scard-foot">
        <div className="ico" role="group" aria-label="Story actions">
          <span title="Like" aria-label="Like">
            <Icon name="like" size={20} />
          </span>
          <span title="Dislike" aria-label="Dislike">
            <Icon name="dislike" size={20} />
          </span>
          <span title="Comments" aria-label="Comments">
            <Icon name="message" size={20} />
          </span>
          <span title="Save" aria-label="Save">
            <Icon name="bookmark" size={20} />
          </span>
          <span title="Share" aria-label="Share">
            <Icon name="share" size={20} />
          </span>
          <span title="More" aria-label="More" style={{ width: 32, flex: "0 0 32px" }}>
            <Icon name="more" size={18} />
          </span>
        </div>
      </footer>
    </article>
  );
}
