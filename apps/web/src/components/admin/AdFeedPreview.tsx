import { normalizeLeadFields, type LeadFieldDef } from "@/lib/ad-creative";

/**
 * Desk LIVE FEED PREVIEW — pixel-faithful to Reader `AdCard`:
 * full-bleed media edge-to-edge in the phone shell; copy/CTA overlaid.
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
  leadFields?: string | LeadFieldDef[];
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
  if (format === "CAROUSEL") return "Shop now";
  return "Learn more";
}

export default function AdFeedPreview(p: AdFeedPreviewProps) {
  const headline = p.headline.trim() || "Your headline appears here";
  const body = p.body.trim();
  const cta = p.ctaLabel.trim() || defaultCta(p.format);
  const sponsor =
    (p.sponsor || "Advertiser").replace(/^Sponsored\s*·\s*/i, "").trim() || "Advertiser";
  const initial = sponsor.charAt(0).toUpperCase() || "A";
  const tiles = (p.tiles || []).filter((t) => t.title.trim()).slice(0, 6);
  const fields = normalizeLeadFields(
    typeof p.leadFields === "string"
      ? p.leadFields.split(",").map((s) => s.trim()).filter(Boolean)
      : p.leadFields,
  ).slice(0, 4);
  const showBody = p.format !== "CAROUSEL" && body.length > 0;
  const showCta = p.format !== "LOCAL_BUSINESS" && p.format !== "LEAD_FORM";
  const isVideo = p.format === "VIDEO";
  const hasMedia = !!(p.imageUrl && p.imageUrl.trim());
  const hasVideo = !!(p.videoUrl && p.videoUrl.trim());
  const sub = p.hours?.trim() ? `Sponsored · ${p.hours.trim()}` : "Sponsored";

  const tileRows =
    tiles.length > 0
      ? tiles
      : [
          { title: "Product 1", price: "₹…", imageUrl: "", url: "" },
          { title: "Product 2", price: "", imageUrl: "", url: "" },
        ];

  return (
    <article className="ad-preview" data-format={p.format} style={{ background: p.tint }}>
      {/* Full-bleed media plane */}
      <div className="ad-preview-media">
        {hasMedia ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="ad-preview-media-img" src={p.imageUrl!} alt="" />
        ) : (
          <div className="ad-preview-art" aria-hidden="true" />
        )}
        {isVideo ? (
          <>
            <div className="ad-preview-play">
              <span className="ad-preview-play-btn" />
            </div>
            {p.durationSec ? <span className="ad-preview-duration">{p.durationSec}s</span> : null}
            {hasVideo && !hasMedia ? <span className="ad-preview-video-hint">Video linked</span> : null}
          </>
        ) : null}
      </div>

      <div className={`ad-preview-scrim-top${isVideo ? " video" : ""}`} aria-hidden="true" />
      <div className={`ad-preview-scrim-bot${isVideo ? " video" : ""}`} aria-hidden="true" />

      <header className="ad-preview-top">
        <span className="ad-preview-avatar">{initial}</span>
        <span className="ad-preview-top-text">
          <span className="ad-preview-sponsor">{sponsor}</span>
          <span className="ad-preview-sub">{sub}</span>
        </span>
        <span className="ad-preview-info" aria-hidden="true">
          i
        </span>
      </header>

      <div className="ad-preview-bottom">
        <span className="ad-preview-chip">{chipLabel(p.format)}</span>

        {p.format === "CAROUSEL" ? (
          <div className="ad-preview-tiles">
            {tileRows.map((t, i) => (
              <div key={i} className="ad-preview-tile">
                <div className="ad-preview-tile-img" style={{ background: t.imageUrl ? undefined : p.tint }}>
                  {t.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.imageUrl} alt="" />
                  ) : null}
                </div>
                <div className="ad-preview-tile-meta">
                  <span className="ad-preview-tile-title">{t.title || `Product ${i + 1}`}</span>
                  {t.price ? <span className="ad-preview-tile-price">{t.price}</span> : null}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <h2>{headline}</h2>
        {showBody ? <p className="ad-preview-copy">{body}</p> : null}

        {p.format === "LEAD_FORM" ? (
          <div className="ad-preview-lead">
            {(fields.length
              ? fields
              : [
                  { key: "name", label: "Full name" },
                  { key: "phone", label: "Mobile number" },
                ]
            ).map((field) => (
              <span key={field.key} className="ad-preview-lead-field">
                {field.label}
                {field.required ? " *" : ""}
              </span>
            ))}
            {p.consentText ? <p className="ad-preview-consent">{p.consentText}</p> : null}
            <span className="ad-preview-cta">{cta} ›</span>
          </div>
        ) : null}

        {showCta ? <span className="ad-preview-cta">{cta} ›</span> : null}

        {p.format === "LOCAL_BUSINESS" ? (
          <div className="ad-preview-actions">
            <span className={p.phone?.trim() ? "call on" : "call"}>Call</span>
            <span className={p.whatsapp?.trim() ? "wa on" : "wa"}>WhatsApp</span>
            <span className={p.mapsUrl?.trim() ? "dir on" : "dir"}>Directions</span>
          </div>
        ) : null}
      </div>
    </article>
  );
}
