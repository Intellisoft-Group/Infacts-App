import type { ReactNode } from "react";

/**
 * Desk LIVE FEED PREVIEW — mirrors Reader AdCard:
 * full-bleed media, overlaid copy, in-feed (not a split marketing card).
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

function chipLabel(format: string) {
  switch (format) {
    case "VIDEO":
      return "SPONSORED · VIDEO";
    case "CAROUSEL":
      return "SPONSORED · SHOP";
    case "LOCAL_BUSINESS":
      return "SPONSORED · NEAR YOU";
    case "LEAD_FORM":
      return "SPONSORED · ENQUIRY";
    default:
      return "SPONSORED";
  }
}

function defaultCta(format: string) {
  if (format === "LEAD_FORM") return "Submit";
  if (format === "VIDEO") return "Watch";
  return "Learn more";
}

export default function AdFeedPreview(p: AdFeedPreviewProps) {
  const headline = p.headline.trim() || "Your headline appears here";
  const body = p.body.trim();
  const cta = p.ctaLabel.trim() || defaultCta(p.format);
  const sponsor = (p.sponsor || "Advertiser").replace(/^Sponsored\s*·\s*/i, "").trim() || "Advertiser";
  const initial = sponsor.charAt(0).toUpperCase() || "A";
  const tiles = (p.tiles || []).filter((t) => t.title.trim()).slice(0, 6);
  const fields = (p.leadFields || "name,phone")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);
  const showBody = p.format !== "CAROUSEL" && body.length > 0;
  const showCta = p.format !== "LOCAL_BUSINESS" && p.format !== "LEAD_FORM";
  const isVideo = p.format === "VIDEO";

  let media: ReactNode = null;
  if (p.imageUrl) {
    media = (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="ad-preview-media-img" src={p.imageUrl} alt="" />
    );
  }

  return (
    <article className="ad-preview" data-format={p.format} style={{ background: p.tint }}>
      <div className="ad-preview-media" aria-hidden={!p.imageUrl}>
        {media}
        {isVideo ? (
          <div className="ad-preview-play">
            <span className="ad-preview-play-btn" />
          </div>
        ) : null}
        {isVideo && p.durationSec ? <span className="ad-preview-duration">{p.durationSec}s</span> : null}
      </div>

      <div className={`ad-preview-scrim-top${isVideo ? " video" : ""}`} aria-hidden="true" />
      <div className={`ad-preview-scrim-bot${isVideo ? " video" : ""}`} aria-hidden="true" />

      <header className="ad-preview-top">
        <span className="ad-preview-avatar">{initial}</span>
        <span className="ad-preview-top-text">
          <span className="ad-preview-sponsor">{sponsor}</span>
          <span className="ad-preview-sub">{p.hours?.trim() ? `Sponsored · ${p.hours}` : "Sponsored"}</span>
        </span>
      </header>

      <div className="ad-preview-bottom">
        <span className="ad-preview-chip">{chipLabel(p.format)}</span>

        {p.format === "CAROUSEL" ? (
          <div className="ad-preview-tiles">
            {(tiles.length
              ? tiles
              : [
                  { title: "Tile 1", price: "₹…", imageUrl: "", url: "" },
                  { title: "Tile 2", price: "", imageUrl: "", url: "" },
                ]
            ).map((t, i) => (
              <div key={i} className="ad-preview-tile">
                <div className="ad-preview-tile-img" style={{ background: t.imageUrl ? undefined : "rgba(255,255,255,0.18)" }}>
                  {t.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.imageUrl} alt="" />
                  ) : null}
                </div>
                <span className="ad-preview-tile-title">{t.title || `Tile ${i + 1}`}</span>
                {t.price ? <span className="ad-preview-tile-price">{t.price}</span> : null}
              </div>
            ))}
          </div>
        ) : null}

        <h2>{headline}</h2>
        {showBody ? <p className="ad-preview-copy">{body}</p> : null}

        {p.format === "LEAD_FORM" ? (
          <div className="ad-preview-lead">
            {fields.map((field) => (
              <span key={field} className="ad-preview-lead-field">
                {field}
              </span>
            ))}
            {p.consentText ? <p className="ad-preview-consent">{p.consentText}</p> : null}
            <span className="ad-preview-cta">{cta} ›</span>
          </div>
        ) : null}

        {showCta ? <span className="ad-preview-cta">{cta} ›</span> : null}

        {p.format === "LOCAL_BUSINESS" ? (
          <div className="ad-preview-actions">
            <span className={p.phone ? "on" : ""}>Call</span>
            <span className={p.whatsapp ? "on" : ""}>WhatsApp</span>
            <span className={p.mapsUrl ? "on" : ""}>Directions</span>
          </div>
        ) : null}
      </div>
    </article>
  );
}
