"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { adminApi, call, csrfHeaders, useToast } from "./client";
import type { Fld } from "./ResourceManager";
import { PageHeader } from "./ui";
import AdFeedPreview from "./AdFeedPreview";
import DeskPhonePreview from "./DeskPhonePreview";
import LeadFieldsEditor, { defaultLeadFields } from "./LeadFieldsEditor";
import PlaceTargetPicker from "./PlaceTargetPicker";
import { creativeLiveBlockReason, type LeadFieldDef } from "@/lib/ad-creative";

export const FORMAT_LABEL: Record<string, string> = {
  SPONSORED_CARD: "Sponsored card",
  VIDEO: "Video ad",
  CAROUSEL: "Carousel",
  LOCAL_BUSINESS: "Local business",
  LEAD_FORM: "Lead form",
};

const FORMAT_OPTIONS = Object.entries(FORMAT_LABEL).map(([value, label]) => ({ value, label }));

/** Fields for the edit modal in the campaign table */
export const CAMPAIGN_FIELDS: Fld[] = [
  { key: "advertiserId", label: "Advertiser", required: true, optionsFrom: { resource: "advertisers", labelKey: "name" } },
  { key: "name", label: "Campaign name", required: true },
  {
    key: "format",
    label: "Format",
    type: "select",
    required: true,
    default: "SPONSORED_CARD",
    options: FORMAT_OPTIONS,
  },
  {
    key: "status",
    label: "Status",
    type: "select",
    required: true,
    default: "DRAFT",
    options: ["DRAFT", "IN_REVIEW", "SCHEDULED", "LIVE", "PAUSED", "ENDED"].map((v) => ({ value: v, label: v.replace("_", " ") })),
  },
  { key: "headline", label: "Headline", full: true },
  { key: "body", label: "Body (keep it short)", type: "textarea" },
  { key: "imageUrl", label: "Image / poster URL", type: "url", full: true },
  { key: "ctaUrl", label: "CTA link", type: "url" },
  { key: "ctaLabel", label: "CTA label", placeholder: "Learn more" },
  {
    key: "videoUrl",
    label: "Video URL",
    type: "url",
    full: true,
    showWhen: { key: "format", in: ["VIDEO"] },
    help: "Required for LIVE video ads",
  },
  {
    key: "durationSec",
    label: "Duration (seconds)",
    type: "number",
    showWhen: { key: "format", in: ["VIDEO"] },
  },
  {
    key: "tiles",
    label: "Carousel tiles JSON",
    type: "json",
    full: true,
    showWhen: { key: "format", in: ["CAROUSEL"] },
    help: 'At least 2 tiles: [{"title":"A","price":"₹99"},{"title":"B"}]',
  },
  {
    key: "phone",
    label: "Phone",
    showWhen: { key: "format", in: ["LOCAL_BUSINESS"] },
  },
  {
    key: "whatsapp",
    label: "WhatsApp",
    showWhen: { key: "format", in: ["LOCAL_BUSINESS"] },
  },
  {
    key: "mapsUrl",
    label: "Maps URL",
    type: "url",
    full: true,
    showWhen: { key: "format", in: ["LOCAL_BUSINESS"] },
  },
  {
    key: "hours",
    label: "Hours",
    showWhen: { key: "format", in: ["LOCAL_BUSINESS"] },
  },
  {
    key: "leadFields",
    label: "Lead fields JSON",
    type: "json",
    full: true,
    showWhen: { key: "format", in: ["LEAD_FORM"] },
    default: [
      { key: "name", label: "Full name", required: true },
      { key: "phone", label: "Mobile number", required: true },
    ],
    help: '[{"key":"name","label":"Full name","required":true},{"key":"phone","label":"Mobile number"}]',
  },
  {
    key: "consentText",
    label: "Consent text",
    full: true,
    showWhen: { key: "format", in: ["LEAD_FORM"] },
  },
  {
    key: "thankYou",
    label: "Thank-you message",
    full: true,
    showWhen: { key: "format", in: ["LEAD_FORM"] },
  },
  {
    key: "targetReach",
    label: "Target reach",
    type: "select",
    options: ["LOCAL", "DISTRICT", "STATE", "NATIONAL"].map((v) => ({ value: v, label: v })),
    emptyLabel: "Everywhere",
  },
  { key: "targetDistrict", label: "Target place (loc:id or legacy name)" },
  { key: "startAt", label: "Starts", type: "datetime" },
  { key: "endAt", label: "Ends", type: "datetime" },
  { key: "budgetInr", label: "Budget (₹)", type: "number" },
];

const PICKS: { id: string; name: string; price: string; upload: string; tint: string }[] = [
  { id: "SPONSORED_CARD", name: "Sponsored card", price: "CPM · per 1,000 views", upload: "Full-bleed image 1080×1920", tint: "#EFE6D8" },
  { id: "VIDEO", name: "Video ad", price: "Per completed view", upload: "Poster + video URL (plays in feed)", tint: "#D7E3F4" },
  { id: "CAROUSEL", name: "Carousel", price: "CPC · per click", upload: "Cover + 2–6 shoppable tiles", tint: "#FCEFC7" },
  { id: "LOCAL_BUSINESS", name: "Local business", price: "Per day per district", upload: "Shop photo + Call / WhatsApp / Maps", tint: "#FCEFC7" },
  { id: "LEAD_FORM", name: "Lead form", price: "CPL · per lead", upload: "Image + customise fields to collect", tint: "#E4F3F1" },
];

type Adv = { id: string; name: string };
const toIso = (v: string) => (v ? new Date(v).toISOString() : "");

type TileDraft = { title: string; price: string; imageUrl: string; url: string };

export default function CampaignForm({ every = 4 }: { every?: number }) {
  const router = useRouter();
  const { notify, toastNode } = useToast();
  const [advs, setAdvs] = useState<Adv[]>([]);
  const [busy, setBusy] = useState<"" | "draft" | "review">("");
  const [uploading, setUploading] = useState(false);
  const [f, setF] = useState({
    format: "SPONSORED_CARD",
    advertiserId: "",
    name: "",
    headline: "",
    body: "",
    ctaLabel: "",
    ctaUrl: "",
    imageUrl: "",
    targetReach: "",
    targetDistrict: "",
    startAt: "",
    endAt: "",
    budgetInr: "",
    videoUrl: "",
    durationSec: "",
    phone: "",
    whatsapp: "",
    mapsUrl: "",
    hours: "",
    consentText: "",
    thankYou: "",
  });
  const [leadFields, setLeadFields] = useState<LeadFieldDef[]>(() => defaultLeadFields());
  const [tiles, setTiles] = useState<TileDraft[]>([
    { title: "", price: "", imageUrl: "", url: "" },
    { title: "", price: "", imageUrl: "", url: "" },
  ]);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    call<{ items: Adv[] }>("GET", `${adminApi("r/advertisers")}?limit=300`)
      .then((r) => setAdvs(r.items))
      .catch(() => setAdvs([]));
  }, []);

  const pick = PICKS.find((p) => p.id === f.format) ?? PICKS[0];
  const adv = advs.find((a) => a.id === f.advertiserId);
  const tooLong = f.headline.length > 80;

  function buildCreative(): Record<string, unknown> | null {
    switch (f.format) {
      case "VIDEO":
        return {
          videoUrl: f.videoUrl.trim() || undefined,
          durationSec: f.durationSec ? Number(f.durationSec) : undefined,
          posterUrl: f.imageUrl.trim() || undefined,
        };
      case "CAROUSEL":
        return {
          tiles: tiles
            .map((t) => ({
              title: t.title.trim(),
              price: t.price.trim() || undefined,
              imageUrl: t.imageUrl.trim() || undefined,
              url: t.url.trim() || undefined,
            }))
            .filter((t) => t.title),
        };
      case "LOCAL_BUSINESS":
        return {
          phone: f.phone.trim() || undefined,
          whatsapp: f.whatsapp.trim() || undefined,
          mapsUrl: f.mapsUrl.trim() || undefined,
          hours: f.hours.trim() || undefined,
        };
      case "LEAD_FORM":
        return {
          fields: leadFields,
          consentText: f.consentText.trim() || undefined,
          thankYou: f.thankYou.trim() || undefined,
        };
      default:
        return null;
    }
  }

  async function upload(file: File) {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/v1/admin/media", {
        method: "POST",
        body: fd,
        credentials: "same-origin",
        headers: csrfHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      const url = String(data.item.url || "");
      const isVideo = file.type.startsWith("video/") || /\.(mp4|webm|mov)(\?|$)/i.test(url);
      if (isVideo) {
        if (f.format !== "VIDEO") {
          notify("Switch format to Video before uploading a video file", true);
        } else {
          set("videoUrl", url);
          notify("Video uploaded");
        }
      } else {
        set("imageUrl", url);
        notify("Creative uploaded");
      }
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setUploading(false);
    }
  }

  async function submit(status: "DRAFT" | "IN_REVIEW") {
    if (!f.advertiserId) return notify("Choose an advertiser", true);
    if (!f.name.trim()) return notify("Give the campaign a name", true);
    if (tooLong) return notify("Headline is over 80 characters", true);
    const creative = buildCreative();
    if (status === "IN_REVIEW") {
      const block = creativeLiveBlockReason(f.format, creative, {
        headline: f.headline,
        imageUrl: f.imageUrl,
        ctaUrl: f.ctaUrl,
      });
      if (block) return notify(block, true);
    }
    setBusy(status === "DRAFT" ? "draft" : "review");
    try {
      await call("POST", adminApi("r/campaigns"), {
        advertiserId: f.advertiserId,
        name: f.name.trim(),
        format: f.format,
        status,
        headline: f.headline,
        body: f.body,
        imageUrl: f.imageUrl,
        ctaUrl: f.ctaUrl,
        ctaLabel: f.ctaLabel,
        creative,
        targetReach: f.targetReach,
        targetDistrict: f.targetDistrict,
        startAt: toIso(f.startAt),
        endAt: toIso(f.endAt),
        budgetInr: f.budgetInr,
      });
      router.push(status === "IN_REVIEW" ? "/desk/ads?view=review" : "/desk/ads");
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
      setBusy("");
    }
  }

  const preview = useMemo(
    () => ({
      format: f.format,
      sponsor: adv?.name ?? "Your advertiser",
      headline: f.headline,
      body: f.body,
      imageUrl: f.imageUrl || null,
      tint: pick.tint,
      ctaLabel: f.ctaLabel,
      videoUrl: f.videoUrl,
      durationSec: f.durationSec,
      tiles,
      phone: f.phone,
      whatsapp: f.whatsapp,
      mapsUrl: f.mapsUrl,
      hours: f.hours,
      leadFields,
      consentText: f.consentText,
      thankYou: f.thankYou,
    }),
    [
      adv,
      f.format,
      f.headline,
      f.body,
      f.imageUrl,
      f.ctaLabel,
      f.videoUrl,
      f.durationSec,
      f.phone,
      f.whatsapp,
      f.mapsUrl,
      f.hours,
      f.consentText,
      f.thankYou,
      pick.tint,
      tiles,
      leadFields,
    ],
  );

  return (
    <>
      <PageHeader title="New campaign" crumb={[{ label: "Ads & sponsored", href: "/desk/ads" }, { label: "New campaign" }]}>
        <button className="btn" disabled={!!busy} onClick={() => submit("DRAFT")}>
          {busy === "draft" ? "Saving…" : "Save draft"}
        </button>
        <button className="btn primary" disabled={!!busy} onClick={() => submit("IN_REVIEW")}>
          {busy === "review" ? "Sending…" : "Send for ad review"}
        </button>
      </PageHeader>

      <div className="editor-grid campaign-editor">
        <aside className="editor-side" aria-label="Live feed preview">
          <span className="eyebrow" style={{ alignSelf: "stretch" }}>
            LIVE FEED PREVIEW
          </span>
          <DeskPhonePreview mode="ad">
            <AdFeedPreview {...preview} />
          </DeskPhonePreview>
          <span style={{ fontSize: 12.5, color: "var(--grey-600)", textAlign: "center", maxWidth: 300 }}>
            Full-bleed in-feed card · {FORMAT_LABEL[f.format] ?? "Ad"} · after every {every}th news card
          </span>
        </aside>

        <section className="editor-main">
          <div className="card acct-card" style={{ padding: 18 }}>
            <h2>1 · Format</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
              {PICKS.map((p) => {
                const on = p.id === f.format;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("format", p.id)}
                    style={{
                      textAlign: "left",
                      border: `2px solid ${on ? "var(--brand)" : "var(--line)"}`,
                      background: on ? "#FDF6F4" : "#fff",
                      borderRadius: 12,
                      padding: 12,
                      display: "flex",
                      flexDirection: "column",
                      gap: 3,
                      color: "var(--ink)",
                      cursor: "pointer",
                      font: "inherit",
                    }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 700 }}>{p.name}</span>
                    <span style={{ fontSize: 12, color: "var(--grey-600)" }}>{p.price}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="card acct-card" style={{ padding: 18 }}>
            <h2>2 · Advertiser &amp; creative</h2>
            <div className="form-grid">
              <label className="field">
                <span className="label">Advertiser</span>
                <select className="select" value={f.advertiserId} onChange={(e) => set("advertiserId", e.target.value)}>
                  <option value="">{advs.length ? "Select…" : "No advertisers yet"}</option>
                  {advs.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="label">Campaign name</span>
                <input className="input" value={f.name} maxLength={120} onChange={(e) => set("name", e.target.value)} placeholder="Festive sale" />
              </label>
              <label className="field">
                <span className="label">Headline (max 80)</span>
                <input className="input" value={f.headline} onChange={(e) => set("headline", e.target.value)} placeholder="Festive sale: up to 40% off silk sarees" aria-invalid={tooLong} />
                <span className={`count${tooLong ? " over" : ""}`}>{f.headline.length}/80</span>
              </label>
              <label className="field">
                <span className="label">Button text</span>
                <input className="input" value={f.ctaLabel} maxLength={40} onChange={(e) => set("ctaLabel", e.target.value)} placeholder="Shop the sale" />
              </label>
              <label className="field full">
                <span className="label">Button link</span>
                <input className="input" type="url" value={f.ctaUrl} onChange={(e) => set("ctaUrl", e.target.value)} placeholder="https://" />
              </label>
              <label className="field full">
                <span className="label">Short description</span>
                <textarea className="textarea" value={f.body} maxLength={400} onChange={(e) => set("body", e.target.value)} />
              </label>
              <div className="field full">
                <div className="dropzone" style={{ minHeight: 84 }}>
                  <b>{uploading ? "Uploading…" : f.imageUrl ? "Creative added ✓" : pick.upload}</b>
                  <span>
                    Checked by the ad desk before going live ·{" "}
                    <label>
                      choose file
                      <input type="file" accept="image/*,video/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                    </label>
                  </span>
                </div>
              </div>

              {f.format === "VIDEO" && (
                <>
                  <label className="field full">
                    <span className="label">Video URL</span>
                    <input className="input" type="url" value={f.videoUrl} onChange={(e) => set("videoUrl", e.target.value)} placeholder="https://…/ad.mp4" />
                  </label>
                  <label className="field">
                    <span className="label">Duration (seconds)</span>
                    <input className="input" type="number" min={1} max={120} value={f.durationSec} onChange={(e) => set("durationSec", e.target.value)} />
                  </label>
                </>
              )}

              {f.format === "CAROUSEL" && (
                <div className="field full" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <span className="label">Carousel tiles (2–6)</span>
                  {tiles.map((t, i) => (
                    <div key={i} className="form-grid" style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 10 }}>
                      <label className="field">
                        <span className="label">Title</span>
                        <input
                          className="input"
                          value={t.title}
                          onChange={(e) => setTiles((prev) => prev.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                        />
                      </label>
                      <label className="field">
                        <span className="label">Price</span>
                        <input
                          className="input"
                          value={t.price}
                          onChange={(e) => setTiles((prev) => prev.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
                        />
                      </label>
                      <label className="field full">
                        <span className="label">Image URL</span>
                        <input
                          className="input"
                          value={t.imageUrl}
                          onChange={(e) => setTiles((prev) => prev.map((x, j) => (j === i ? { ...x, imageUrl: e.target.value } : x)))}
                        />
                      </label>
                      <label className="field full">
                        <span className="label">Tile link</span>
                        <input
                          className="input"
                          value={t.url}
                          onChange={(e) => setTiles((prev) => prev.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
                        />
                      </label>
                    </div>
                  ))}
                  <div className="actions">
                    <button
                      type="button"
                      className="btn sm"
                      disabled={tiles.length >= 6}
                      onClick={() => setTiles((p) => [...p, { title: "", price: "", imageUrl: "", url: "" }])}
                    >
                      Add tile
                    </button>
                    <button type="button" className="btn sm" disabled={tiles.length <= 2} onClick={() => setTiles((p) => p.slice(0, -1))}>
                      Remove last
                    </button>
                  </div>
                </div>
              )}

              {f.format === "LOCAL_BUSINESS" && (
                <>
                  <label className="field">
                    <span className="label">Phone</span>
                    <input className="input" value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+91…" />
                  </label>
                  <label className="field">
                    <span className="label">WhatsApp</span>
                    <input className="input" value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="91XXXXXXXXXX" />
                  </label>
                  <label className="field full">
                    <span className="label">Maps URL</span>
                    <input className="input" type="url" value={f.mapsUrl} onChange={(e) => set("mapsUrl", e.target.value)} placeholder="https://maps.google.com/…" />
                  </label>
                  <label className="field">
                    <span className="label">Hours</span>
                    <input className="input" value={f.hours} onChange={(e) => set("hours", e.target.value)} placeholder="9am–9pm" />
                  </label>
                </>
              )}

              {f.format === "LEAD_FORM" && (
                <>
                  <LeadFieldsEditor value={leadFields} onChange={setLeadFields} />
                  <label className="field full">
                    <span className="label">Consent text (optional)</span>
                    <input
                      className="input"
                      value={f.consentText}
                      onChange={(e) => set("consentText", e.target.value)}
                      placeholder="Share my details with the advertiser for this offer only"
                    />
                  </label>
                  <label className="field full">
                    <span className="label">Thank-you message</span>
                    <input className="input" value={f.thankYou} onChange={(e) => set("thankYou", e.target.value)} placeholder="Thanks — we will call you back." />
                  </label>
                </>
              )}
            </div>
          </div>

          <div className="card acct-card" style={{ padding: 18 }}>
            <h2>3 · Targeting, schedule &amp; budget</h2>
            <div className="form-grid">
              <label className="field">
                <span className="label">Reach</span>
                <select className="select" value={f.targetReach} onChange={(e) => set("targetReach", e.target.value)}>
                  <option value="">Everywhere</option>
                  <option value="LOCAL">Local</option>
                  <option value="DISTRICT">District</option>
                  <option value="STATE">State</option>
                  <option value="NATIONAL">National</option>
                </select>
              </label>
              <label className="field">
                <span className="label">Place (optional)</span>
                <PlaceTargetPicker
                  value={f.targetDistrict}
                  onChange={(v) => set("targetDistrict", v)}
                  disabled={!!busy}
                  placeholder="Search district or town"
                />
              </label>
              <label className="field">
                <span className="label">Start</span>
                <input className="input" type="datetime-local" value={f.startAt} onChange={(e) => set("startAt", e.target.value)} />
              </label>
              <label className="field">
                <span className="label">End</span>
                <input className="input" type="datetime-local" value={f.endAt} onChange={(e) => set("endAt", e.target.value)} />
              </label>
              <label className="field">
                <span className="label">Budget (₹)</span>
                <input className="input" type="number" min={0} step="any" value={f.budgetInr} onChange={(e) => set("budgetInr", e.target.value)} />
              </label>
            </div>
            <span style={{ fontSize: 13, color: "var(--grey-700)" }}>
              Pricing: <b>{pick.price}</b>
            </span>
          </div>
        </section>
      </div>
      {toastNode}
    </>
  );
}
