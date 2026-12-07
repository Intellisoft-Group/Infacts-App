"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { creativeLiveBlockReason, flattenCampaignForEdit, type LeadFieldDef } from "@/lib/ad-creative";
import { adminApi, call, csrfHeaders, useToast } from "./client";
import { FORMAT_LABEL } from "./CampaignForm";
import { PageHeader } from "./ui";
import AdFeedPreview from "./AdFeedPreview";
import DeskPhonePreview from "./DeskPhonePreview";
import LeadFieldsEditor, { parseLeadFieldsState } from "./LeadFieldsEditor";
import PlaceTargetPicker from "./PlaceTargetPicker";

type TileDraft = { title: string; price: string; imageUrl: string; url: string };

const FORMAT_OPTIONS = Object.entries(FORMAT_LABEL).map(([value, label]) => ({ value, label }));
const STATUS_OPTIONS = ["DRAFT", "IN_REVIEW", "SCHEDULED", "LIVE", "PAUSED", "ENDED"];

const toIso = (v: string) => (v ? new Date(v).toISOString() : "");
const toLocal = (v: unknown) => {
  if (!v) return "";
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** Full-page edit for an existing campaign (parity with New campaign layout). */
export default function CampaignEditForm({
  row,
  every = 4,
}: {
  row: Record<string, unknown>;
  every?: number;
}) {
  const router = useRouter();
  const flat = flattenCampaignForEdit(row);
  const { notify, toastNode } = useToast();
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [f, setF] = useState({
    format: String(flat.format ?? "SPONSORED_CARD"),
    status: String(flat.status ?? "DRAFT"),
    name: String(flat.name ?? ""),
    headline: String(flat.headline ?? ""),
    body: String(flat.body ?? ""),
    ctaLabel: String(flat.ctaLabel ?? ""),
    ctaUrl: String(flat.ctaUrl ?? ""),
    imageUrl: String(flat.imageUrl ?? ""),
    targetReach: String(flat.targetReach ?? ""),
    targetDistrict: String(flat.targetDistrict ?? ""),
    startAt: toLocal(flat.startAt),
    endAt: toLocal(flat.endAt),
    budgetInr: flat.budgetInr != null && flat.budgetInr !== "" ? String(flat.budgetInr) : "",
    videoUrl: String(flat.videoUrl ?? ""),
    durationSec: String(flat.durationSec ?? ""),
    phone: String(flat.phone ?? ""),
    whatsapp: String(flat.whatsapp ?? ""),
    mapsUrl: String(flat.mapsUrl ?? ""),
    hours: String(flat.hours ?? ""),
    consentText: String(flat.consentText ?? ""),
    thankYou: String(flat.thankYou ?? ""),
  });
  const [leadFields, setLeadFields] = useState<LeadFieldDef[]>(() => parseLeadFieldsState(flat.leadFields));
  const [tiles, setTiles] = useState<TileDraft[]>(() => {
    const raw = Array.isArray(flat.tiles) ? flat.tiles : [];
    const mapped = raw.map((t: { title?: string; name?: string; price?: string; imageUrl?: string; url?: string }) => ({
      title: String(t.title || t.name || ""),
      price: String(t.price || ""),
      imageUrl: String(t.imageUrl || ""),
      url: String(t.url || ""),
    }));
    while (mapped.length < 2) mapped.push({ title: "", price: "", imageUrl: "", url: "" });
    return mapped.slice(0, 6);
  });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  const liveBlock = useMemo(
    () =>
      creativeLiveBlockReason(
        f.format,
        {
          videoUrl: f.videoUrl,
          durationSec: f.durationSec ? Number(f.durationSec) : undefined,
          tiles: tiles.map((t) => ({
            title: t.title,
            price: t.price || undefined,
            imageUrl: t.imageUrl || undefined,
            url: t.url || undefined,
          })),
          phone: f.phone,
          whatsapp: f.whatsapp,
          mapsUrl: f.mapsUrl,
          hours: f.hours,
          fields: leadFields,
          consentText: f.consentText,
          thankYou: f.thankYou,
        },
        {
          headline: f.headline,
          imageUrl: f.imageUrl,
          ctaUrl: f.ctaUrl,
        },
      ),
    [f, tiles, leadFields],
  );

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

  async function save() {
    if (!f.name.trim()) return notify("Campaign name required", true);
    if (f.headline.length > 80) return notify("Headline is over 80 characters", true);
    if (f.status === "LIVE" && liveBlock) return notify(liveBlock, true);
    setBusy(true);
    try {
      await call("PATCH", `${adminApi("r/campaigns")}/${row.id}`, {
        name: f.name.trim(),
        format: f.format,
        status: f.status,
        headline: f.headline,
        body: f.body,
        imageUrl: f.imageUrl,
        ctaUrl: f.ctaUrl,
        ctaLabel: f.ctaLabel,
        targetReach: f.targetReach || null,
        targetDistrict: f.targetDistrict,
        startAt: toIso(f.startAt) || null,
        endAt: toIso(f.endAt) || null,
        budgetInr: f.budgetInr === "" ? null : f.budgetInr,
        videoUrl: f.videoUrl,
        durationSec: f.durationSec,
        phone: f.phone,
        whatsapp: f.whatsapp,
        mapsUrl: f.mapsUrl,
        hours: f.hours,
        leadFields,
        consentText: f.consentText,
        thankYou: f.thankYou,
        tiles: tiles
          .map((t) => ({
            title: t.title.trim(),
            price: t.price.trim() || undefined,
            imageUrl: t.imageUrl.trim() || undefined,
            url: t.url.trim() || undefined,
          }))
          .filter((t) => t.title),
      });
      notify("Campaign saved");
      router.push("/desk/ads");
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
      setBusy(false);
    }
  }

  const tintByFormat: Record<string, string> = {
    SPONSORED_CARD: "#EFE6D8",
    VIDEO: "#D7E3F4",
    CAROUSEL: "#FCEFC7",
    LOCAL_BUSINESS: "#FCEFC7",
    LEAD_FORM: "#E4F3F1",
  };
  const title = f.name.trim() || "Edit campaign";
  const preview = {
    format: f.format,
    sponsor: (row.advertiser as { name?: string } | undefined)?.name ?? "Advertiser",
    headline: f.headline,
    body: f.body,
    imageUrl: f.imageUrl || null,
    tint: tintByFormat[f.format] ?? "#EFE6D8",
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
  };

  return (
    <>
      <PageHeader
        title={title}
        crumb={[
          { label: "Ads & sponsored", href: "/desk/ads" },
          { label: title },
        ]}
      >
        <button type="button" className="btn" disabled={busy} onClick={() => router.push("/desk/ads")}>
          Cancel
        </button>
        <button type="button" className="btn primary" disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save changes"}
        </button>
      </PageHeader>

      {(f.status === "LIVE" || f.status === "SCHEDULED" || f.status === "DRAFT" || f.status === "PAUSED") && liveBlock ? (
        <div className="alert warn" role="alert" style={{ marginBottom: 16 }}>
          Cannot go LIVE: {liveBlock}
        </div>
      ) : null}

      <div className="editor-grid campaign-editor">
        <aside className="editor-side" aria-label="Live feed preview">
          <span className="eyebrow" style={{ alignSelf: "stretch" }}>
            LIVE FEED PREVIEW
          </span>
          <DeskPhonePreview mode="ad">
            <AdFeedPreview {...preview} />
          </DeskPhonePreview>
          <span style={{ fontSize: 12.5, color: "var(--grey-600)", textAlign: "center", maxWidth: 300 }}>
            Same card readers see · {FORMAT_LABEL[f.format] ?? f.format} · after every {every}th news card
          </span>
        </aside>

        <section className="editor-main">
          <div className="card acct-card" style={{ padding: 18 }}>
            <h2>1 · Campaign &amp; status</h2>
            <div className="form-grid">
              <label className="field">
                <span className="label">Campaign name</span>
                <input className="input" value={f.name} maxLength={120} onChange={(e) => set("name", e.target.value)} />
              </label>
              <label className="field">
                <span className="label">Format</span>
                <select className="select" value={f.format} onChange={(e) => set("format", e.target.value)}>
                  {FORMAT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="label">Status</span>
                <select className="select" value={f.status} onChange={(e) => set("status", e.target.value)}>
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s.replace("_", " ")}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="card acct-card" style={{ padding: 18 }}>
            <h2>2 · Creative</h2>
            <div className="form-grid">
              <label className="field full">
                <span className="label">Headline (max 80)</span>
                <input className="input" value={f.headline} maxLength={80} onChange={(e) => set("headline", e.target.value)} />
                <span className={`count${f.headline.length > 80 ? " over" : ""}`}>{f.headline.length}/80</span>
              </label>
              <label className="field full">
                <span className="label">Body</span>
                <textarea className="textarea" value={f.body} maxLength={400} onChange={(e) => set("body", e.target.value)} />
              </label>
              <label className="field">
                <span className="label">CTA label</span>
                <input className="input" value={f.ctaLabel} maxLength={40} onChange={(e) => set("ctaLabel", e.target.value)} />
              </label>
              <label className="field">
                <span className="label">CTA link</span>
                <input className="input" type="url" value={f.ctaUrl} onChange={(e) => set("ctaUrl", e.target.value)} />
              </label>
              <label className="field full">
                <span className="label">Image / poster URL</span>
                <input className="input" type="url" value={f.imageUrl} onChange={(e) => set("imageUrl", e.target.value)} />
                <span className="help">
                  <label>
                    Upload{" "}
                    <input
                      type="file"
                      accept="image/*,video/*"
                      hidden
                      disabled={uploading}
                      onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
                    />
                  </label>
                  {uploading ? " · uploading…" : ""}
                </span>
              </label>

              {f.format === "VIDEO" && (
                <>
                  <label className="field full">
                    <span className="label">Video URL</span>
                    <input className="input" type="url" value={f.videoUrl} onChange={(e) => set("videoUrl", e.target.value)} />
                  </label>
                  <label className="field">
                    <span className="label">Duration (sec)</span>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={120}
                      value={f.durationSec}
                      onChange={(e) => set("durationSec", e.target.value)}
                    />
                  </label>
                </>
              )}

              {f.format === "CAROUSEL" && (
                <div className="field full" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <span className="label">Carousel tiles (2–6)</span>
                  {tiles.map((t, i) => (
                    <div key={i} className="form-grid" style={{ border: "1px solid var(--line)", borderRadius: 8, padding: 8 }}>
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
                    <input className="input" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
                  </label>
                  <label className="field">
                    <span className="label">WhatsApp</span>
                    <input className="input" value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} />
                  </label>
                  <label className="field full">
                    <span className="label">Maps URL</span>
                    <input className="input" type="url" value={f.mapsUrl} onChange={(e) => set("mapsUrl", e.target.value)} />
                  </label>
                  <label className="field">
                    <span className="label">Hours</span>
                    <input className="input" value={f.hours} onChange={(e) => set("hours", e.target.value)} />
                  </label>
                </>
              )}

              {f.format === "LEAD_FORM" && (
                <>
                  <LeadFieldsEditor value={leadFields} onChange={setLeadFields} />
                  <label className="field full">
                    <span className="label">Consent text</span>
                    <input
                      className="input"
                      value={f.consentText}
                      onChange={(e) => set("consentText", e.target.value)}
                      placeholder="Share my details with the advertiser for this offer only"
                    />
                  </label>
                  <label className="field full">
                    <span className="label">Thank-you</span>
                    <input className="input" value={f.thankYou} onChange={(e) => set("thankYou", e.target.value)} />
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
                  {["LOCAL", "DISTRICT", "STATE", "NATIONAL"].map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="label">Place (optional)</span>
                <PlaceTargetPicker
                  value={f.targetDistrict}
                  onChange={(v) => set("targetDistrict", v)}
                  disabled={busy}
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
                <input
                  className="input"
                  type="number"
                  min={0}
                  step="any"
                  value={f.budgetInr}
                  onChange={(e) => set("budgetInr", e.target.value)}
                />
              </label>
            </div>
          </div>
        </section>
      </div>
      {toastNode}
    </>
  );
}
