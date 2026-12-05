"use client";

import { useMemo, useState } from "react";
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
  thankYou?: string;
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

/** Match reader AdCard — empty CTA always "Learn more". */
function defaultCta() {
  return "Learn more";
}

function resolveLeadFields(raw: string | LeadFieldDef[] | undefined): LeadFieldDef[] {
  if (raw == null) return normalizeLeadFields(["name", "phone"]);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      const fields = normalizeLeadFields(parsed);
      return fields.length ? fields : normalizeLeadFields(["name", "phone"]);
    } catch {
      return normalizeLeadFields(["name", "phone"]);
    }
  }
  const fields = normalizeLeadFields(raw);
  return fields.length ? fields : normalizeLeadFields(["name", "phone"]);
}

export default function AdFeedPreview(p: AdFeedPreviewProps) {
  const [leadOpen, setLeadOpen] = useState(false);
  const [consentOn, setConsentOn] = useState(false);
  const [leadDone, setLeadDone] = useState(false);
  const headline = p.headline.trim() || "Your headline appears here";
  const body = p.body.trim();
  const cta = p.ctaLabel.trim() || defaultCta();
  const sponsor =
    (p.sponsor || "Advertiser").replace(/^Sponsored\s*·\s*/i, "").trim() || "Advertiser";
  const initial = sponsor.charAt(0).toUpperCase() || "A";
  const tiles = (p.tiles || []).filter((t) => t.title.trim()).slice(0, 6);
  const showBody = p.format !== "CAROUSEL" && body.length > 0;
  const showCta = p.format !== "LOCAL_BUSINESS" && p.format !== "LEAD_FORM";
  const isVideo = p.format === "VIDEO";
  const learnMore = cta === "Submit" ? "Learn more" : cta;
  const hasMedia = !!(p.imageUrl && p.imageUrl.trim());
  const hasVideo = !!(p.videoUrl && p.videoUrl.trim());
  const sub = p.hours?.trim() ? `Sponsored · ${p.hours.trim()}` : "Sponsored";
  const leadFields = useMemo(() => resolveLeadFields(p.leadFields), [p.leadFields]);
  const consent =
    (p.consentText || "").trim() ||
    `Share my details with ${sponsor} for this offer only`;
  const thankYou =
    (p.thankYou || "").trim() || "Thanks — we will call you back.";

  function openLead() {
    setConsentOn(false);
    setLeadDone(false);
    setLeadOpen(true);
  }

  function closeLead() {
    setLeadOpen(false);
    setConsentOn(false);
    setLeadDone(false);
  }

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
            <span className="ad-preview-video-hint">
              {hasVideo ? "Static preview — video plays in the reader" : "Add a video URL"}
            </span>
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
        {isVideo && p.durationSec ? <span className="ad-preview-duration">{p.durationSec}s</span> : null}

        {p.format === "LEAD_FORM" ? (
          <div className="ad-preview-lead-actions">
            <button type="button" className="ad-preview-cta lead-enquire" onClick={openLead}>
              Enquire ›
            </button>
            <span className="ad-preview-cta lead-more">{learnMore} ›</span>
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

      {p.format === "LEAD_FORM" && leadOpen ? (
        <div className="ad-preview-lead-sheet" role="dialog" aria-label="Enquiry form preview">
          <button
            type="button"
            className="ad-preview-lead-sheet-scrim"
            aria-label="Close enquiry"
            onClick={closeLead}
          />
          <div className="ad-preview-lead-sheet-panel">
            <div className="ad-preview-lead-sheet-handle" aria-hidden="true" />
            <div className="ad-preview-lead-sheet-head">
              <strong>Enquire with {sponsor}</strong>
              <button type="button" onClick={closeLead} aria-label="Close">
                ×
              </button>
            </div>
            {leadDone ? (
              <p className="ad-preview-lead-thanks">{thankYou}</p>
            ) : (
              <>
                <p className="ad-preview-lead-sheet-sponsor">{sponsor}</p>
                <div className="ad-preview-lead-sheet-fields">
                  {leadFields.map((f) => (
                    <label key={f.key} className="ad-preview-lead-field">
                      <span>
                        {f.label}
                        {f.required ? " *" : ""}
                      </span>
                      <input type="text" disabled placeholder={f.label} readOnly />
                    </label>
                  ))}
                </div>
                <label className="ad-preview-lead-consent">
                  <input type="checkbox" checked={consentOn} onChange={(e) => setConsentOn(e.target.checked)} />
                  <span>{consent}</span>
                </label>
                <button
                  type="button"
                  className="ad-preview-lead-submit"
                  disabled={!consentOn}
                  onClick={() => setLeadDone(true)}
                >
                  Submit enquiry
                </button>
                <p className="ad-preview-lead-hint">Preview only — form submits in the reader app.</p>
              </>
            )}
          </div>
        </div>
      ) : null}
    </article>
  );
}
