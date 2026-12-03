"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { publicMediaUrl } from "@/lib/media-url";
import { timeAgo } from "@/lib/time-ago";
import { fmtNum } from "./ui";
import { Modal, adminApi, call, csrfHeaders, usePrompt, useToast } from "./client";

type MediaItem = {
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
  alt: string | null;
  createdAt: string;
};

type Kind = "all" | "image" | "video" | "audio";

type UploadJob = {
  id: string;
  name: string;
  status: "uploading" | "done" | "error";
  error?: string;
};

const ACCEPT = "image/*,video/mp4,audio/mpeg,audio/mp4";
const LIMIT = 36;

function fileName(u: string) {
  try {
    return decodeURIComponent(u.split("?")[0].split("/").pop() ?? u);
  } catch {
    return u.split("/").pop() ?? u;
  }
}

function fmtBytes(n: number | null | undefined) {
  if (n == null || n <= 0) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10_240 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

function kindOf(mime: string): Kind {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "all";
}

function kindLabel(mime: string) {
  const k = kindOf(mime);
  if (k === "image") return "Image";
  if (k === "video") return "Video";
  if (k === "audio") return "Audio";
  return mime.split("/")[0] || "File";
}

export default function MediaLibrary({ canEdit }: { canEdit: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const { notify, toastNode } = useToast();
  const { confirm: askConfirm, promptNode } = usePrompt();

  const [items, setItems] = useState<MediaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [loading, setLoading] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const [altEdit, setAltEdit] = useState<MediaItem | null>(null);
  const [altDraft, setAltDraft] = useState("");
  const [savingAlt, setSavingAlt] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (q.trim()) qs.set("q", q.trim());
      if (kind !== "all") qs.set("kind", kind);
      const r = await call<{ items: MediaItem[]; total: number }>("GET", `${adminApi("r/media")}?${qs}`);
      setItems(r.items);
      setTotal(r.total);
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setLoading(false);
    }
  }, [page, q, kind, notify]);

  useEffect(() => {
    const t = setTimeout(load, q ? 280 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const pages = Math.max(1, Math.ceil(total / LIMIT));
  const busyUploading = jobs.some((j) => j.status === "uploading");

  async function uploadFiles(files: FileList | File[] | null) {
    if (!canEdit || !files?.length) return;
    const list = Array.from(files);
    const batch: UploadJob[] = list.map((f, i) => ({
      id: `${Date.now()}-${i}-${f.name}`,
      name: f.name,
      status: "uploading" as const,
    }));
    setJobs((prev) => [...batch, ...prev].slice(0, 12));

    let ok = 0;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      const jobId = batch[i].id;
      try {
        const fd = new FormData();
        fd.append("file", f);
        const res = await fetch("/api/v1/admin/media", {
          method: "POST",
          body: fd,
          credentials: "same-origin",
          headers: csrfHeaders(),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Upload failed");
        ok += 1;
        setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, status: "done" } : j)));
      } catch (e) {
        const msg = (e as Error).message;
        setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, status: "error", error: msg } : j)));
        notify(`${f.name}: ${msg}`, true);
      }
    }
    if (ok) {
      notify(ok === 1 ? "1 file uploaded" : `${ok} files uploaded`);
      setPage(1);
      await load();
      router.refresh();
    }
    if (input.current) input.current.value = "";
    window.setTimeout(() => {
      setJobs((prev) => prev.filter((j) => j.status === "uploading"));
    }, 3200);
  }

  async function copyUrl(item: MediaItem) {
    const href = publicMediaUrl(item.url) || item.url;
    try {
      await navigator.clipboard.writeText(href);
      notify("URL copied");
    } catch {
      notify("Could not copy URL", true);
    }
  }

  async function remove(item: MediaItem) {
    if (!canEdit) return;
    const ok = await askConfirm({
      title: "Delete file",
      message: "Delete this file permanently? It will be removed from storage and the media library.",
      tone: "danger",
      confirmLabel: "Delete",
    });
    if (!ok) return;
    try {
      await call("DELETE", `${adminApi("r/media")}/${item.id}`);
      notify("Deleted");
      if (items.length <= 1 && page > 1) setPage((p) => p - 1);
      else await load();
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  function openAlt(item: MediaItem) {
    setAltEdit(item);
    setAltDraft(item.alt || "");
  }

  async function saveAlt() {
    if (!altEdit || !canEdit) return;
    setSavingAlt(true);
    try {
      await call("PATCH", `${adminApi("r/media")}/${altEdit.id}`, { alt: altDraft.trim() || null });
      notify("Alt text saved");
      setAltEdit(null);
      await load();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setSavingAlt(false);
    }
  }

  const kindTabs = useMemo(
    () =>
      [
        { id: "all" as const, label: "All" },
        { id: "image" as const, label: "Images" },
        { id: "video" as const, label: "Video" },
        { id: "audio" as const, label: "Audio" },
      ] as const,
    []
  );

  return (
    <section className="media-lib card">
      {canEdit && (
        <div
          className={`media-drop${dragging ? " is-drag" : ""}${busyUploading ? " is-busy" : ""}`}
          onDragEnter={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            uploadFiles(e.dataTransfer.files);
          }}
        >
          <div className="media-drop-copy">
            <strong>{busyUploading ? "Uploading…" : "Drop files to upload"}</strong>
            <span>JPG, PNG, WebP, GIF, MP4, MP3, M4A · max 100 MB each</span>
          </div>
          <button type="button" className="btn primary" disabled={busyUploading} onClick={() => input.current?.click()}>
            Choose files
          </button>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            accept={ACCEPT}
            onChange={(e) => uploadFiles(e.target.files)}
          />
        </div>
      )}

      {jobs.length > 0 && (
        <ul className="media-jobs" aria-live="polite">
          {jobs.map((j) => (
            <li key={j.id} className={`media-job media-job-${j.status}`}>
              <span className="clip">{j.name}</span>
              <span>
                {j.status === "uploading" ? "Uploading…" : j.status === "done" ? "Done" : j.error || "Failed"}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="media-toolbar">
        <input
          className="input"
          placeholder="Search file name or alt text…"
          value={q}
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
          aria-label="Search media"
        />
        <div className="media-kinds" role="tablist" aria-label="File type">
          {kindTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={kind === t.id}
              className={`media-kind${kind === t.id ? " is-on" : ""}`}
              onClick={() => {
                setPage(1);
                setKind(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="muted small media-toolbar-count">{fmtNum(total)} files</span>
      </div>

      {loading && items.length === 0 ? (
        <div className="media-empty">
          <p className="muted">Loading library…</p>
        </div>
      ) : items.length === 0 ? (
        <div className="media-empty">
          <strong>No media yet</strong>
          <p className="muted">
            {canEdit
              ? "Drop hero images or audio here — then copy the URL into a story."
              : "Nothing has been uploaded yet."}
          </p>
        </div>
      ) : (
        <div className="media-grid">
          {items.map((item) => {
            const href = publicMediaUrl(item.url) || item.url;
            const isImage = item.mimeType.startsWith("image/");
            const name = fileName(href);
            const dims =
              item.width && item.height ? `${item.width}×${item.height}` : null;
            return (
              <article key={item.id} className="media-card">
                <div className="media-card-preview">
                  {isImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={href} alt={item.alt || name} loading="lazy" decoding="async" />
                  ) : (
                    <span className="media-card-type">{kindLabel(item.mimeType)}</span>
                  )}
                  {!isImage && <span className="media-card-badge">{kindLabel(item.mimeType)}</span>}
                  <div className="media-card-actions">
                    <button type="button" className="btn sm" onClick={() => copyUrl(item)} title="Copy URL">
                      Copy URL
                    </button>
                    <a className="btn sm" href={href} target="_blank" rel="noreferrer">
                      Open
                    </a>
                    {canEdit && (
                      <>
                        <button type="button" className="btn sm" onClick={() => openAlt(item)}>
                          Alt
                        </button>
                        <button type="button" className="btn sm danger" onClick={() => remove(item)}>
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="media-card-meta">
                  <div className="media-card-name clip" title={name}>
                    {name}
                  </div>
                  <div className="media-card-sub">
                    {[dims, fmtBytes(item.sizeBytes), timeAgo(item.createdAt)].filter(Boolean).join(" · ")}
                  </div>
                  {item.alt ? <div className="media-card-alt clip" title={item.alt}>{item.alt}</div> : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {pages > 1 && (
        <div className="media-pager">
          <button type="button" className="btn" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span className="muted small">
            Page {page} of {pages}
          </span>
          <button
            type="button"
            className="btn"
            disabled={page >= pages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}

      {altEdit && (
        <Modal title="Edit alt text" onClose={() => setAltEdit(null)}>
          <p className="help" style={{ marginBottom: 12 }}>
            Used for accessibility and desk captions. Keep it short.
          </p>
          <textarea
            className="textarea"
            rows={3}
            maxLength={200}
            value={altDraft}
            onChange={(e) => setAltDraft(e.target.value)}
            placeholder="Describe the image…"
          />
          <div className="actions" style={{ justifyContent: "flex-end", marginTop: 14 }}>
            <button type="button" className="btn" onClick={() => setAltEdit(null)}>
              Cancel
            </button>
            <button type="button" className="btn primary" disabled={savingAlt} onClick={saveAlt}>
              {savingAlt ? "Saving…" : "Save"}
            </button>
          </div>
        </Modal>
      )}

      {promptNode}
      {toastNode}
    </section>
  );
}
