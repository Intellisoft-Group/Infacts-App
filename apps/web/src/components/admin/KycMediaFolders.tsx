"use client";

import { useCallback, useEffect, useState } from "react";
import { publicMediaUrl } from "@/lib/media-url";
import { timeAgo } from "@/lib/time-ago";
import { Badge, fmtNum } from "./ui";
import { call, useToast } from "./client";
import MediaLibrary from "./MediaLibrary";

type KycFolder = {
  userId: string;
  name: string;
  phone: string | null;
  contributorId: string | null;
  status: string | null;
  city: string | null;
  fileCount: number;
  latestAt: string;
  previewUrl: string | null;
};

function statusTone(status: string | null): string {
  if (status === "APPROVED") return "success";
  if (status === "UNDER_REVIEW") return "warning";
  if (status === "REJECTED") return "error";
  return "";
}

function statusLabel(status: string | null) {
  if (!status) return null;
  return status.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export default function KycMediaFolders({ canEdit }: { canEdit: boolean }) {
  const { notify, toastNode } = useToast();
  const [folders, setFolders] = useState<KycFolder[]>([]);
  const [totalFiles, setTotalFiles] = useState(0);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<KycFolder | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await call<{ folders: KycFolder[]; totalFiles: number }>("GET", "/api/v1/admin/media/kyc-folders");
      setFolders(r.folders);
      setTotalFiles(r.totalFiles);
      setActive((cur) => {
        if (!cur) return null;
        return r.folders.find((f) => f.userId === cur.userId) ?? null;
      });
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  if (active) {
    return (
      <div className="kyc-media">
        <div className="kyc-media-crumb">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setActive(null);
              void load();
            }}
          >
            ← All applicants
          </button>
          <div className="kyc-media-crumb-meta">
            <strong>{active.name}</strong>
            <span className="muted small">
              {[active.phone, active.contributorId, active.city].filter(Boolean).join(" · ")}
            </span>
            {active.status ? <Badge tone={statusTone(active.status)}>{statusLabel(active.status)}</Badge> : null}
          </div>
        </div>
        <MediaLibrary
          canEdit={canEdit}
          scope="kyc"
          userId={active.userId}
          allowUpload={false}
          emptyTitle="No KYC files in this folder"
          emptyHint="This applicant has no remaining KYC uploads."
        />
        {toastNode}
      </div>
    );
  }

  return (
    <div className="kyc-media">
      <div className="kyc-media-summary muted small">
        {loading ? "Loading folders…" : `${fmtNum(folders.length)} applicants · ${fmtNum(totalFiles)} files`}
      </div>

      {loading && folders.length === 0 ? (
        <div className="media-empty card">
          <p className="muted">Loading KYC folders…</p>
        </div>
      ) : folders.length === 0 ? (
        <div className="media-empty card">
          <strong>No KYC media yet</strong>
          <p className="muted">When reporters upload ID photos during apply, folders appear here by applicant.</p>
        </div>
      ) : (
        <div className="kyc-folder-grid">
          {folders.map((f) => {
            const preview = publicMediaUrl(f.previewUrl) || f.previewUrl;
            return (
              <button
                key={f.userId}
                type="button"
                className="kyc-folder card"
                onClick={() => setActive(f)}
              >
                <div className="kyc-folder-preview">
                  {preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={preview} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <span className="kyc-folder-icon" aria-hidden>
                      ID
                    </span>
                  )}
                  <span className="kyc-folder-count">{f.fileCount}</span>
                </div>
                <div className="kyc-folder-body">
                  <div className="kyc-folder-name clip" title={f.name}>
                    {f.name}
                  </div>
                  <div className="kyc-folder-sub clip">
                    {[f.phone, f.city].filter(Boolean).join(" · ") || "No contact on file"}
                  </div>
                  <div className="kyc-folder-foot">
                    {f.status ? <Badge tone={statusTone(f.status)}>{statusLabel(f.status)}</Badge> : <span />}
                    <span className="muted small">{timeAgo(f.latestAt)}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
      {toastNode}
    </div>
  );
}
