import type { ReactNode } from "react";

/**
 * Desk LIVE FEED PREVIEW for in-feed full-screen ads (same phone shell as news).
 * Format-specific UI — not a news StoryCard.
 */
export type AdPreviewTile = { title: string; price: string; imageUrl: string; url: string };

export type AdFeedPreviewProps = {
  format: string;
  sponsor: string;
  headline: string;
  body: string;
  imageUrl: string | null;
  tint: string;
  ctaLabel: string;
  videoUrl?: string;
  durationSec?: string;
  tiles?: AdPreviewTile[];
  phone?: string;
  whatsapp?: string;
  mapsUrl?: string;
  hours?: string;
  leadFields?: string;
  consentText?: string;
};

function Hero({
  imageUrl,
  tint,
  children,
}: {
  imageUrl: string | null;
  tint: string;
  children?: ReactNode;
}) {
  return (
    <div className="ad-preview-hero" style={{ background: tint }}>
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="ad-preview-hero-img" src={imageUrl} alt="" />
      ) : null}
      <div className="ad-preview-hero-scrim" aria-hidden="true" />
      <span className="ad-preview-chip">Sponsored</span>
      {children}
    </div>
  );
}

export default function AdFeedPreview(p: AdFeedPreviewProps) {
  const headline = p.headline.trim() || "Your headline appears here";
  const body =
    p.body.trim() ||
    (p.format === "VIDEO"
      ? "Video plays full-screen in the feed when the reader taps Watch."
      : p.format === "CAROUSEL"
        ? "Swipe product tiles in the feed."
        : p.format === "LOCAL_BUSINESS"
          ? "Call, WhatsApp, or get directions from the feed card."
          : p.format === "LEAD_FORM"
            ? "Readers submit a lead without leaving the feed."
            : "Add a short description for the feed card.");
  const cta = p.ctaLabel.trim() || defaultCta(p.format);
  const tiles = (p.tiles || []).filter((t) => t.title.trim()).slice(0, 6);
  const fields = (p.leadFields || "name,phone")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);

  return (
    <article className="ad-preview" data-format={p.format}>
      {p.format === "VIDEO" ? (
        <>
          <Hero imageUrl={p.imageUrl} tint={p.tint}>
            <div className="ad-preview-play" aria-hidden="true">
              <span className="ad-preview-play-btn" />
            </div>
            {p.durationSec ? <span className="ad-preview-duration">{p.durationSec}s</span> : null}
          </Hero>
          <div className="ad-preview-body">
            <p className="ad-preview-sponsor">{p.sponsor}</p>
            <h2>{headline}</h2>
            <p>{body}</p>
            <span className="ad-preview-cta">{cta}</span>
          </div>
        </>
      ) : p.format === "CAROUSEL" ? (
        <>
          <Hero imageUrl={p.imageUrl || tiles[0]?.imageUrl || null} tint={p.tint} />
          <div className="ad-preview-body">
            <p className="ad-preview-sponsor">{p.sponsor}</p>
            <h2>{headline}</h2>
            <p>{body}</p>
            <div className="ad-preview-tiles">
              {(tiles.length ? tiles : [{ title: "Tile 1", price: "₹…", imageUrl: "", url: "" }, { title: "Tile 2", price: "", imageUrl: "", url: "" }]).map(
                (t, i) => (
                  <div key={i} className="ad-preview-tile">
                    <div className="ad-preview-tile-img" style={{ background: t.imageUrl ? undefined : p.tint }}>
                      {t.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={t.imageUrl} alt="" />
                      ) : null}
                    </div>
                    <span className="ad-preview-tile-title">{t.title || `Tile ${i + 1}`}</span>
                    {t.price ? <span className="ad-preview-tile-price">{t.price}</span> : null}
                  </div>
                ),
              )}
            </div>
            <span className="ad-preview-cta">{cta}</span>
          </div>
        </>
      ) : p.format === "LOCAL_BUSINESS" ? (
        <>
          <Hero imageUrl={p.imageUrl} tint={p.tint} />
          <div className="ad-preview-body">
            <p className="ad-preview-sponsor">{p.sponsor}</p>
            <h2>{headline}</h2>
            <p>{body}</p>
            {p.hours ? <p className="ad-preview-hours">{p.hours}</p> : null}
            <div className="ad-preview-actions">
              <span className={p.phone ? "on" : ""}>Call</span>
              <span className={p.whatsapp ? "on" : ""}>WhatsApp</span>
              <span className={p.mapsUrl ? "on" : ""}>Directions</span>
            </div>
          </div>
        </>
      ) : p.format === "LEAD_FORM" ? (
        <>
          <Hero imageUrl={p.imageUrl} tint={p.tint} />
          <div className="ad-preview-body">
            <p className="ad-preview-sponsor">{p.sponsor}</p>
            <h2>{headline}</h2>
            <p>{body}</p>
            <div className="ad-preview-lead">
              {fields.map((field) => (
                <span key={field} className="ad-preview-lead-field">
                  {field}
                </span>
              ))}
            </div>
            {p.consentText ? <p className="ad-preview-consent">{p.consentText}</p> : null}
            <span className="ad-preview-cta">{cta}</span>
          </div>
        </>
      ) : (
        <>
          <Hero imageUrl={p.imageUrl} tint={p.tint} />
          <div className="ad-preview-body">
            <p className="ad-preview-sponsor">{p.sponsor}</p>
            <h2>{headline}</h2>
            <p>{body}</p>
            <span className="ad-preview-cta">{cta}</span>
          </div>
        </>
      )}
    </article>
  );
}

function defaultCta(format: string) {
  if (format === "LEAD_FORM") return "Submit";
  if (format === "LOCAL_BUSINESS") return "Call now";
  if (format === "VIDEO") return "Watch";
  return "Learn more";
}
