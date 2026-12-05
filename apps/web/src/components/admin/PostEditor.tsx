"use client";
import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CARD_TARGET_GRAPHEMES_MIN,
  combinedGraphemeLength,
  graphemeLength,
  MAX_CARD_GRAPHEMES,
  MAX_CARD_WORDS,
  MAX_HEAD_GRAPHEMES,
} from "@/lib/card-budget";
import { levelLabel } from "@/lib/location-labels";
import { timeAgo } from "@/lib/time-ago";
import StoryCard from "@/components/StoryCard";
import FeedPreviewTopBar from "@/components/admin/FeedPreviewChrome";
import { call, csrfHeaders, useToast } from "./client";
import { LocationLevelSearch } from "./LocationLevelSearch";
import { useLocationCascade } from "./useLocationCascade";
import { Badge, Icon, Kpi, PageHeader, fmtCompact } from "./ui";

function formatStoryDate(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export type EditorStory = {
  id?: string;
  status?: string;
  kind: string;
  reach: string;
  categoryId: string;
  locationId: string;
  heroUrl: string;
  videoUrl: string;
  sourceUrl: string;
  breaking: boolean;
  pushOnPublish: boolean;
  legalHold?: boolean;
  scheduledAt: string;
  publishedAt?: string;
  createdAt?: string;
  rejectedReason?: string | null;
  editions: { language: string; headline: string; body: string }[];
  viewCount?: number;
  likeCount?: number;
  dislikeCount?: number;
  commentCount?: number;
  saveCount?: number;
  shareCount?: number;
};
export type EditorLocation = { id: string; name: string; level: string; parentId?: string | null; parentName?: string | null };

const LANGS = [
  { code: "en", label: "English", name: "English" },
  { code: "te", label: "తెలుగు", name: "Telugu" },
  { code: "hi", label: "हिन्दी", name: "Hindi" },
];
/** Soft word ceiling; hard fit is combined graphemes (matches server). */
const MAX_WORDS = MAX_CARD_WORDS;
const MAX_HEAD = MAX_HEAD_GRAPHEMES;
const MAX_CHARS = MAX_CARD_GRAPHEMES;
const AIM_CHARS_MIN = CARD_TARGET_GRAPHEMES_MIN;
const KINDS = ["NEWS", "BREAKING", "VIDEO", "POLL", "SPONSORED"];
const REACH: { value: string; label: string }[] = [
  { value: "LOCAL", label: "Local" },
  { value: "DISTRICT", label: "District" },
  { value: "STATE", label: "State" },
  { value: "NATIONAL", label: "National" },
];

const wc = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
const gc = (h: string, b: string) => combinedGraphemeLength(h, b);

/** Open editor on feed language / filled edition (Telugu story → te, not en). */
function defaultEditorLang(
  editions: { language: string; headline: string; body: string }[],
  preferred?: string | null
) {
  if (preferred) {
    const hit = editions.find((e) => e.language === preferred && (e.headline.trim() || e.body.trim()));
    if (hit) return hit.language;
  }
  const filled = editions.find((e) => e.headline.trim() || e.body.trim());
  if (filled) return filled.language;
  return preferred || editions[0]?.language || "en";
}

function toLocalInput(v?: string | null) {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className="switch" onClick={onChange} />;
}

export type SourceOrigin = {
  label: string;
  language?: string | null;
  feedUrl?: string | null;
  articleUrl?: string | null;
};

export default function PostEditor({
  story,
  categories,
  locations,
  canEdit,
  byline,
  designation,
  verified,
  scope,
  userCounts,
  totalReaders,
  preferredLang,
  sourceOrigin,
}: {
  story: EditorStory;
  categories: { id: string; nameEn: string }[];
  /** states + (for an existing story) its selected path and their children; the rest loads lazily */
  locations: EditorLocation[];
  canEdit: boolean;
  byline: string;
  /** Role under byline — story author when editing, else current staff role */
  designation?: string | null;
  verified?: boolean;
  scope: string;
  /** readers per location id (for the "Shows to N readers" estimate) */
  userCounts: Record<string, number>;
  /** all located readers, for National reach */
  totalReaders: number;
  /** Source feed language — editor opens here for RSS articles */
  preferredLang?: string | null;
  /** Read-only automation / desk provenance for edit screen */
  sourceOrigin?: SourceOrigin | null;
}) {
  const router = useRouter();
  const { notify, toastNode } = useToast();
  const [s, setS] = useState<EditorStory>({ ...story, scheduledAt: toLocalInput(story.scheduledAt) });
  const [lang, setLang] = useState(() => defaultEditorLang(story.editions, preferredLang));
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [uploading, setUploading] = useState(false);
  const [scheduling, setScheduling] = useState(false);

  const ed = (code: string) => s.editions.find((e) => e.language === code);
  const cur = ed(lang) ?? { language: lang, headline: "", body: "" };
  const words = wc(cur.headline) + wc(cur.body);
  const chars = gc(cur.headline, cur.body);
  const locked = !canEdit || !!s.legalHold;
  const isNew = !s.id;

  function setEdition(patch: Partial<{ headline: string; body: string }>) {
    setS((p) => {
      const exists = p.editions.some((e) => e.language === lang);
      const editions = exists
        ? p.editions.map((e) => (e.language === lang ? { ...e, ...patch } : e))
        : [...p.editions, { language: lang, headline: "", body: "", ...patch }];
      return { ...p, editions };
    });
  }
  const set = <K extends keyof EditorStory>(k: K, v: EditorStory[K]) => setS((p) => ({ ...p, [k]: v }));

  const overAny = useMemo(
    () =>
      s.editions.some(
        (e) =>
          gc(e.headline, e.body) > MAX_CHARS ||
          wc(e.headline) + wc(e.body) > MAX_WORDS ||
          graphemeLength(e.headline) > MAX_HEAD,
      ),
    [s.editions],
  );

  /* ---------- location tree ---------- */
  const { pool, byId, chain, stateSel, districtSel, mandalSel, townSel, townParentId, states, remember } = useLocationCascade(locations, s.locationId);



  const crumb = chain.map((c) => c.name).join(" › ");

  /** places found in the story text, plus the current main place */
  const places = useMemo(() => {
    const text = s.editions.map((e) => `${e.headline} ${e.body}`).join(" ").toLowerCase();
    const found = pool.filter((l) => l.name.length > 2 && text.includes(l.name.toLowerCase()));
    const cur2 = s.locationId ? byId.get(s.locationId) : undefined;
    const all = cur2 && !found.some((f) => f.id === cur2.id) ? [cur2, ...found] : found;
    return all.slice(0, 6);
  }, [s.editions, s.locationId, pool, byId]);

  /** readers under a location (itself + descendants) — rolled up server-side */
  const readersUnder = useCallback((id: string) => userCounts[id] ?? 0, [userCounts]);

  const reachInfo = useMemo(() => {
    const langs = s.editions.filter((e) => e.headline || e.body).map((e) => LANGS.find((l) => l.code === e.language)?.name ?? e.language);
    const langTxt = langs.length ? langs.join(" + ") : "English";
    const loc =
      s.reach === "LOCAL"
        ? townSel ?? mandalSel ?? districtSel ?? stateSel
        : s.reach === "DISTRICT"
          ? districtSel ?? stateSel
          : s.reach === "STATE"
            ? stateSel
            : null;
    if (s.reach === "NATIONAL") return { n: totalReaders, who: "Every reader · all languages" };
    if (!loc) return { n: 0, who: "Pick a location to see reach" };
    const who =
      s.reach === "STATE"
        ? `All of ${loc.name} · ${langTxt}`
        : `${loc.name} · ${levelLabel(loc.level)} · ${langTxt}`;
    return { n: readersUnder(loc.id), who };
  }, [s.reach, s.editions, townSel, mandalSel, districtSel, stateSel, readersUnder, totalReaders]);
  const reachLabel = REACH.find((r) => r.value === s.reach)?.label ?? "Local";

  /* ---------- actions ---------- */
  async function save(action: "draft" | "review" | "schedule" | "publish" | undefined) {
    setErr("");
    if (action && ["review", "schedule", "publish"].includes(action) && s.reach !== "NATIONAL" && !s.locationId) {
      const msg = "Pick a location for local, district, or state reach";
      setErr(msg);
      notify(msg, true);
      return;
    }
    setBusy(action ?? "save");
    try {
      const payload = {
        kind: s.breaking && s.kind === "NEWS" ? "BREAKING" : s.kind,
        reach: s.reach,
        categoryId: s.categoryId || null,
        locationId: s.locationId || null,
        heroUrl: s.heroUrl || null,
        videoUrl: s.videoUrl || null,
        sourceUrl: s.sourceUrl || null,
        breaking: s.breaking,
        // NEWS/BREAKING always push — desk switch is display-only for those kinds.
        pushOnPublish:
          s.kind === "NEWS" || s.kind === "BREAKING" || s.breaking ? true : s.pushOnPublish,
        scheduledAt: s.scheduledAt ? new Date(s.scheduledAt).toISOString() : null,
        editions: s.editions.filter((e) => e.headline.trim() || e.body.trim()),
        ...(action ? { action } : {}),
      };
      if (s.id) {
        await call("PATCH", `/api/v1/admin/stories/${s.id}`, payload);
        notify(
          action
            ? `Story ${action === "draft" ? "saved as draft" : action === "review" ? "sent to review" : action === "schedule" ? "scheduled" : "published"}`
            : "Saved"
        );
        setScheduling(false);
        router.refresh();
      } else {
        const r = await call<{ id: string }>("POST", "/api/v1/admin/stories", payload);
        notify("Story created");
        router.replace(`/desk/posts/${r.id}`);
      }
    } catch (e) {
      setErr((e as Error).message);
      notify((e as Error).message, true);
    } finally {
      setBusy("");
    }
  }

  async function upload(file: File) {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (s.id) fd.append("storyId", s.id);
      const res = await fetch("/api/v1/admin/media", {
        method: "POST",
        body: fd,
        credentials: "same-origin",
        headers: csrfHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      set("heroUrl", data.item.url);
      notify("Image uploaded");
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setUploading(false);
    }
  }

  async function removeCover() {
    const prev = s.heroUrl;
    set("heroUrl", "");
    if (!s.id || !prev) return;
    // Persist clear so server can purge Bunny; keep UI snappy.
    try {
      await call("PATCH", `/api/v1/admin/stories/${s.id}`, { heroUrl: null });
    } catch {
      /* save later still clears */
    }
  }

  const previewDesignation = (designation ?? "").trim() || null;
  const previewVerified = verified ?? false;
  const previewLang = lang;
  const storyWhen = s.publishedAt || s.scheduledAt || s.createdAt || null;
  const previewDate = formatStoryDate(storyWhen) || formatStoryDate(new Date().toISOString());
  const previewTime = storyWhen ? timeAgo(storyWhen) : "Just now";
  const statusBadge = s.status ? <Badge>{s.status}</Badge> : <Badge tone="">New</Badge>;

  return (
    <>
      <PageHeader
        title={isNew ? "Create post" : "Edit post"}
        crumb={[
          { label: "News articles", href: "/desk/posts" },
          { label: isNew ? "New article" : s.id ? `Article ${s.id.slice(-6)}` : "Article" },
        ]}
      >
        {s.status === "PUBLISHED" && s.id && (
          <a
            href={`${(process.env.NEXT_PUBLIC_SHARE_URL || "https://read.infacts.net").replace(/\/+$/, "")}/s/${s.id}`}
            target="_blank"
            rel="noreferrer"
            className="btn"
          >
            View public page ↗
          </a>
        )}
        {canEdit && !s.legalHold && (
          <>
            <button className="btn" disabled={!!busy || overAny} onClick={() => save("draft")}>
              {busy === "draft" ? "Saving…" : "Save draft"}
            </button>
            {s.status !== "PUBLISHED" && (
              <button className="btn" disabled={!!busy || overAny} onClick={() => save("review")}>
                Send to review
              </button>
            )}
            <button className="btn outline-dark" disabled={!!busy || overAny} onClick={() => (s.scheduledAt && scheduling ? save("schedule") : setScheduling((v) => !v))}>
              {busy === "schedule" ? "Scheduling…" : scheduling && s.scheduledAt ? "Confirm schedule" : "Schedule"}
            </button>
            <button className="btn primary" disabled={!!busy || overAny} onClick={() => save("publish")}>
              {busy === "publish" ? "Publishing…" : s.status === "PUBLISHED" ? "Update live post" : "Publish now"}
            </button>
          </>
        )}
      </PageHeader>

      {err && <div className="alert">{err}</div>}
      {s.legalHold && <div className="alert warn">This story is under legal hold and cannot be edited.</div>}
      {!canEdit && !s.legalHold && <div className="alert info">View only for your role — fields are locked.</div>}
      {s.status === "REJECTED" && s.rejectedReason && <div className="alert">Rejected: {s.rejectedReason}</div>}
      {!!s.id && (
        <div className="grid-kpi" style={{ marginBottom: 14 }}>
          <Kpi compact label="Views" value={fmtCompact(s.viewCount ?? 0)} />
          <Kpi compact label="Likes" value={fmtCompact(s.likeCount ?? 0)} />
          <Kpi compact label="Dislikes" value={fmtCompact(s.dislikeCount ?? 0)} />
          <Kpi compact label="Comments" value={fmtCompact(s.commentCount ?? 0)} />
          <Kpi compact label="Saves" value={fmtCompact(s.saveCount ?? 0)} />
          <Kpi compact label="Shares" value={fmtCompact(s.shareCount ?? 0)} />
        </div>
      )}
      {scheduling && !locked && (
        <div className="card card-pad" style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
          <div style={{ minWidth: 240 }}>
            <label className="label">Schedule for</label>
            <input className="input" type="datetime-local" value={s.scheduledAt} onChange={(e) => set("scheduledAt", e.target.value)} />
          </div>
          <span className="help" style={{ margin: "0 0 12px" }}>
            Status: {statusBadge} · pick a time, then press “Confirm schedule”.
          </span>
        </div>
      )}

      <div className="editor-grid">
        <section className="editor-main">
          <div className="card card-pad stack">
            <div className="field" style={{ maxWidth: 280 }}>
              <label className="label" htmlFor="edition-lang">
                Language
              </label>
              <select
                id="edition-lang"
                className="select"
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                disabled={locked}
              >
                {LANGS.map((l) => {
                  const has = s.editions.some((e) => e.language === l.code && (e.headline.trim() || e.body.trim()));
                  return (
                    <option key={l.code} value={l.code}>
                      {l.name}
                      {l.label !== l.name ? ` (${l.label})` : ""}
                      {has ? " · has text" : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <label htmlFor="hl" style={{ fontSize: 13, fontWeight: 600 }}>
                  Headline
                </label>
                <span className={`count${graphemeLength(cur.headline) > MAX_HEAD || chars > MAX_CHARS ? " over" : ""}`}>
                  {graphemeLength(cur.headline)} / {MAX_HEAD} · {wc(cur.headline)} words
                </span>
              </div>
              <input
                id="hl"
                className="input"
                style={{ height: 48, fontSize: 16, fontWeight: 600, padding: "0 14px" }}
                disabled={locked}
                value={cur.headline}
                onChange={(e) => setEdition({ headline: e.target.value })}
                placeholder="Clear, factual headline"
                lang={lang}
              />
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <label htmlFor="bd" style={{ fontSize: 13, fontWeight: 600 }}>
                  Story (headline + body ≤ {MAX_CHARS} graphemes)
                </label>
                <span className={`wc${chars > MAX_CHARS || words > MAX_WORDS ? " over" : ""}`}>
                  {chars} / {MAX_CHARS} graphemes · {words} words
                </span>
              </div>
              <textarea
                id="bd"
                className="textarea"
                rows={7}
                style={{ minHeight: 160, fontSize: 15 }}
                disabled={locked}
                value={cur.body}
                onChange={(e) => setEdition({ body: e.target.value })}
                placeholder={`Who, what, where, when — aim ${AIM_CHARS_MIN}–${MAX_CHARS} graphemes (headline + body + spaces).`}
                lang={lang}
              />
              {chars > MAX_CHARS && (
                <div className="help" style={{ color: "var(--brand-deep)" }}>
                  Trim {chars - MAX_CHARS} grapheme(s) (headline + body ≤ {MAX_CHARS}; aim {AIM_CHARS_MIN}–{MAX_CHARS}).
                </div>
              )}
              {chars <= MAX_CHARS && words > MAX_WORDS && (
                <div className="help" style={{ color: "var(--brand-deep)" }}>
                  Trim {words - MAX_WORDS} word(s) (soft ceiling {MAX_WORDS}).
                </div>
              )}
            </div>

            <div>
              <span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Cover image</span>
              <div className="dropzone">
                {s.heroUrl ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={s.heroUrl}
                      alt="Cover"
                      style={{ maxHeight: 90, borderRadius: 8, objectFit: "cover" }}
                      referrerPolicy="no-referrer"
                    />
                    {!locked && (
                      <button type="button" className="btn xs" onClick={() => void removeCover()}>
                        Remove image
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <b>
                      {uploading ? "Uploading…" : "Drop image or "}
                      {!uploading && (
                        <label>
                          browse
                          <input type="file" accept="image/*" hidden disabled={locked || uploading} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                        </label>
                      )}
                    </b>
                    <span>JPG, PNG or video up to 60 s</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div
            className="card card-pad place-cascade-grid"
            style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: 16 }}
          >
            <div>
              <label className="label">Category</label>
              <select className="select" style={{ height: 44 }} disabled={locked} value={s.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
                <option value="">— none —</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">State</label>
              <LocationLevelSearch
                level="STATE"
                seed={states}
                valueId={stateSel?.id}
                valueLabel={stateSel?.name}
                disabled={locked}
                onPick={(hit) => {
                  remember({ id: hit.id, name: hit.name, level: hit.level || "STATE", parentId: hit.parentId ?? null });
                  set("locationId", hit.id);
                }}
                onClear={() => set("locationId", "")}
              />
            </div>
            <div>
              <label className="label">District</label>
              <LocationLevelSearch
                level="DISTRICT"
                parentId={stateSel?.id}
                valueId={districtSel?.id}
                valueLabel={districtSel?.name}
                disabled={locked || !stateSel}
                emptyParentLabel="Pick a state first"
                onPick={(hit) => {
                  remember({
                    id: hit.id,
                    name: hit.name,
                    level: hit.level || "DISTRICT",
                    parentId: hit.parentId ?? stateSel?.id,
                  });
                  set("locationId", hit.id);
                }}
                onClear={() => set("locationId", stateSel?.id || "")}
              />
            </div>
            <div>
              <label className="label">Mandal</label>
              <LocationLevelSearch
                level="MANDAL"
                parentId={districtSel?.id}
                valueId={mandalSel?.id}
                valueLabel={mandalSel?.name}
                disabled={locked || !districtSel}
                emptyParentLabel="Pick a district first"
                onPick={(hit) => {
                  remember({
                    id: hit.id,
                    name: hit.name,
                    level: hit.level || "MANDAL",
                    parentId: hit.parentId ?? districtSel?.id,
                  });
                  set("locationId", hit.id);
                }}
                onClear={() => set("locationId", districtSel?.id || "")}
              />
            </div>
            <div>
              <label className="label">{levelLabel("LOCALITY")}</label>
              <LocationLevelSearch
                level="LOCALITY"
                parentId={townParentId}
                valueId={townSel?.id}
                valueLabel={townSel?.name}
                disabled={locked || !townParentId}
                emptyParentLabel="Pick a mandal first"
                onPick={(hit) => {
                  remember({ id: hit.id, name: hit.name, level: hit.level || "LOCALITY", parentId: hit.parentId ?? townParentId });
                  set("locationId", hit.id);
                }}
                onClear={() => set("locationId", townParentId || districtSel?.id || stateSel?.id || "")}
              />
              <span className="help">
                {townParentId
                  ? "Search within the selected mandal."
                  : `Pick a mandal, then search its towns/villages. Use “${districtSel?.name ?? "District"} area” for unmapped places.`}
              </span>
            </div>
            <div>
              <label className="label">Kind</label>
              <select className="select" style={{ height: 44 }} disabled={locked} value={s.kind} onChange={(e) => set("kind", e.target.value)}>
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k.charAt(0) + k.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Video link (optional)</label>
              <input className="input" style={{ height: 44 }} disabled={locked} value={s.videoUrl} onChange={(e) => set("videoUrl", e.target.value)} placeholder="https://" />
            </div>
            {sourceOrigin && (
              <div
                style={{
                  gridColumn: "1 / -1",
                  padding: "12px 14px",
                  borderRadius: 10,
                  background: "var(--grey-50, #f6f7f8)",
                  border: "1px solid var(--grey-200, #e5e7eb)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "6px 12px", fontSize: 13.5 }}>
                  <span style={{ color: "var(--grey-600)", fontWeight: 600 }}>Source feed</span>
                  <span style={{ fontWeight: 600 }}>{sourceOrigin.label}</span>
                  {sourceOrigin.language ? (
                    <span style={{ color: "var(--grey-600)", textTransform: "uppercase", fontSize: 12 }}>{sourceOrigin.language}</span>
                  ) : null}
                  {sourceOrigin.feedUrl ? (
                    <a href={sourceOrigin.feedUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12.5 }}>
                      Feed URL ↗
                    </a>
                  ) : null}
                </div>
                {sourceOrigin.articleUrl ? (
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "6px 10px", fontSize: 13.5 }}>
                    <span style={{ color: "var(--grey-600)", fontWeight: 600 }}>Original article</span>
                    <a
                      href={sourceOrigin.articleUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{ wordBreak: "break-all", lineHeight: 1.35 }}
                    >
                      {sourceOrigin.articleUrl}
                    </a>
                  </div>
                ) : (
                  <span className="help">No original article URL on this story.</span>
                )}
              </div>
            )}
            <div style={{ gridColumn: "1 / -1" }}>
              <label className="label">Source link (optional — Read full story)</label>
              <input className="input" style={{ height: 44 }} disabled={locked} value={s.sourceUrl} onChange={(e) => set("sourceUrl", e.target.value)} placeholder="https://" />
              <span className="help" style={{ marginTop: 6, display: "block" }}>
                When filled, Reader shows “Read full story” and opens this page. Leave blank for card-only.
              </span>
            </div>
          </div>

          <div className="card card-pad stack" style={{ gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
              <h2 style={{ margin: 0, fontSize: 15 }}>Location &amp; reach</h2>
              <span style={{ fontSize: 12.5, color: "var(--grey-600)" }}>Your scope: {scope}</span>
            </div>
            <div>
              <span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Places found in the story</span>
              {places.length === 0 ? (
                <span className="help">No known place names yet — pick the location above.</span>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {places.map((p) => {
                    const on = p.id === s.locationId;
                    return (
                      <button type="button" key={p.id} disabled={locked} className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => set("locationId", p.id)}>
                        {on ? "✓" : "+"} {p.name} <small>{p.level.toLowerCase()}</small>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="main-place">
              <b>MAIN PLACE</b>
              <span>{crumb || "Not set"}</span>
            </div>
            <div>
              <span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Reach</span>
              <div className="seg" role="radiogroup" aria-label="Reach" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
                {REACH.map((r) => (
                  <button type="button" key={r.value} role="radio" aria-checked={s.reach === r.value} disabled={locked} className={s.reach === r.value ? "on" : ""} onClick={() => set("reach", r.value)}>
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="reach-box">
              <Icon name="users" size={20} />
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span className="t">Shows to {fmtCompact(reachInfo.n)} readers</span>
                <span className="s">{reachInfo.who}</span>
              </span>
            </div>
          </div>

          <div className="card" style={{ padding: "8px 20px" }}>
            <div className="setting-row" style={{ minHeight: 60 }}>
              <span>
                <div className="t">Breaking news</div>
                <div className="h">Pins it to the top with a red tag</div>
              </span>
              <Switch label="Breaking news" on={s.breaking} disabled={locked} onChange={() => set("breaking", !s.breaking)} />
            </div>
            <div className="setting-row" style={{ minHeight: 60 }}>
              <span>
                <div className="t">Push to all readers</div>
                <div className="h">
                  {s.kind === "NEWS" || s.kind === "BREAKING" || s.breaking
                    ? "Every news card sends a headline-only alert on publish"
                    : "Push is only sent for NEWS and BREAKING cards"}
                </div>
              </span>
              <Switch
                label="Push to all readers"
                on={s.kind === "NEWS" || s.kind === "BREAKING" || s.breaking ? true : s.pushOnPublish}
                disabled={locked || s.kind === "NEWS" || s.kind === "BREAKING" || s.breaking}
                onChange={() => set("pushOnPublish", !s.pushOnPublish)}
              />
            </div>
          </div>
        </section>

        <aside className="editor-side">
          <span className="eyebrow" style={{ alignSelf: "stretch" }}>
            LIVE FEED PREVIEW
          </span>
          <div className="phone">
            <div className="phone-screen">
              <div className="phone-scale">
                <div className="feed-preview-root">
                  <FeedPreviewTopBar />
                  <div className="feed-preview-inset">
                    <StoryCard
                      item={{
                        breaking: s.breaking,
                        initial: byline.charAt(0).toUpperCase() || "I",
                        source: byline,
                        designation: previewDesignation,
                        verified: previewVerified,
                        time: previewTime,
                        dateLabel: previewDate,
                        location: townSel?.name
                          ? districtSel?.name && districtSel.name !== townSel.name
                            ? `${townSel.name} · ${districtSel.name}`
                            : townSel.name
                          : districtSel?.name || stateSel?.name || crumb || null,
                        title: cur.headline || "Your headline appears here",
                        body: cur.body || `Your headline + body (≤${MAX_CHARS} chars) appear here.`,
                        heroUrl: s.heroUrl || null,
                        lang: previewLang,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <span style={{ fontSize: 12.5, color: "var(--grey-600)", textAlign: "center" }}>
            Exactly what readers see.
            <br />
            <b style={{ color: "var(--ink)" }}>
              {fmtCompact(reachInfo.n)} readers · {reachLabel}
            </b>
          </span>
          <div className="help">Status: {statusBadge}</div>
        </aside>
      </div>
      {toastNode}
    </>
  );
}
