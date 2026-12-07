"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { areaLabel } from "@/lib/admin-areas";
import { call, csrfHeaders, useToast } from "./client";
import TotpQr from "./TotpQr";

function levelClass(level: string) {
  if (level === "FULL") return "success";
  if (level === "EDIT") return "info";
  if (level === "VIEW") return "";
  return "";
}

function formatArea(area: string) {
  return areaLabel(area);
}

/** Profile summary with photo + click-to-expand display name editor. */
export function AccountProfileCard({
  name,
  initials,
  avatarUrl,
  subtitle,
  rows,
}: {
  name: string;
  initials: string;
  avatarUrl: string | null;
  subtitle: string;
  rows: { label: string; value: string }[];
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const { notify, toastNode } = useToast();
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(name);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(avatarUrl);

  async function uploadPhoto(file: File) {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/v1/admin/me/avatar", {
        method: "POST",
        body: fd,
        credentials: "same-origin",
        headers: csrfHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setPreview(data.avatarUrl);
      notify("Photo updated");
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setUploading(false);
    }
  }

  async function clearPhoto() {
    setUploading(true);
    try {
      const res = await fetch("/api/v1/admin/me/avatar", {
        method: "DELETE",
        credentials: "same-origin",
        headers: csrfHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not remove photo");
      setPreview(null);
      notify("Photo removed");
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="card acct-card">
      <div className="acct-card-head">
        <h2>Profile</h2>
        {!open && (
          <button type="button" className="btn xs" onClick={() => setOpen(true)}>
            Edit name
          </button>
        )}
      </div>

      <div className="acct-identity">
        <div className="acct-avatar-wrap">
          {preview ? <img className="acct-avatar" src={preview} alt="" /> : <span className="acct-avatar">{initials}</span>}
          <button
            type="button"
            className="acct-avatar-btn"
            disabled={uploading}
            aria-label="Change photo"
            onClick={() => fileRef.current?.click()}
          >
            {uploading ? "…" : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M4 8h3l1.5-2h7L17 8h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="14" r="3.2" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            )}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void uploadPhoto(f);
            }}
          />
        </div>
        <span className="acct-identity-text">
          <b>{name || "Staff member"}</b>
          <span>{subtitle}</span>
          <span className="acct-photo-actions">
            <button type="button" className="btn xs" disabled={uploading} onClick={() => fileRef.current?.click()}>
              {preview ? "Change photo" : "Add photo"}
            </button>
            {preview && (
              <button type="button" className="btn xs" disabled={uploading} onClick={() => void clearPhoto()}>
                Remove
              </button>
            )}
          </span>
        </span>
      </div>

      {rows.map((r) => (
        <div className="acct-row" key={r.label}>
          <span className="k">{r.label}</span>
          <b>{r.value}</b>
        </div>
      ))}

      {open && (
        <form
          className="acct-expand"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await call("POST", "/api/v1/admin/me/password", { name: n });
              notify("Profile updated");
              setOpen(false);
              router.refresh();
            } catch (e2) {
              notify((e2 as Error).message, true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="field">
            <label className="label">Display name</label>
            <input className="input" value={n} onChange={(e) => setN(e.target.value)} required disabled={busy} />
          </div>
          <div className="actions">
            <button
              type="button"
              className="btn sm"
              disabled={busy}
              onClick={() => {
                setN(name);
                setOpen(false);
              }}
            >
              Cancel
            </button>
            <button className="btn primary sm" disabled={busy}>
              Save
            </button>
          </div>
        </form>
      )}
      {toastNode}
    </section>
  );
}

/** Sign-in security with password change + authenticator (TOTP). */
export function AccountSecurityCard({ totpEnabled: totpEnabledProp = false }: { totpEnabled?: boolean }) {
  const { notify, toastNode } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [totpOn, setTotpOn] = useState(totpEnabledProp);
  const [totpMode, setTotpMode] = useState<"idle" | "setup" | "disable">("idle");
  const [setupUri, setSetupUri] = useState("");
  const [setupSecret, setSetupSecret] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");

  function reset() {
    setCur("");
    setNext("");
    setConfirm("");
    setOpen(false);
  }

  function resetTotp() {
    setTotpMode("idle");
    setSetupUri("");
    setSetupSecret("");
    setTotpCode("");
    setDisablePassword("");
  }

  return (
    <section className="card acct-card">
      <h2>Sign-in security</h2>

      <div className="acct-row">
        <span>Password</span>
        <span className="acct-row-end">
          <span className="badge success">Set</span>
          {!open && (
            <button type="button" className="btn xs" onClick={() => setOpen(true)}>
              Change
            </button>
          )}
        </span>
      </div>

      {open && (
        <form
          className="acct-expand"
          onSubmit={async (e) => {
            e.preventDefault();
            if (next !== confirm) return notify("Passwords do not match", true);
            setBusy(true);
            try {
              await call("POST", "/api/v1/admin/me/password", { current: cur, next });
              notify("Password changed");
              reset();
            } catch (e2) {
              notify((e2 as Error).message, true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="field">
            <label className="label">Current password</label>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={cur}
              onChange={(e) => setCur(e.target.value)}
              required
              disabled={busy}
            />
          </div>
          <div className="field">
            <label className="label">New password (min 8)</label>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              required
              disabled={busy}
            />
          </div>
          <div className="field">
            <label className="label">Confirm new password</label>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              disabled={busy}
            />
          </div>
          <div className="actions">
            <button type="button" className="btn sm" disabled={busy} onClick={reset}>
              Cancel
            </button>
            <button className="btn primary sm" disabled={busy}>
              Update password
            </button>
          </div>
        </form>
      )}

      <div className="acct-row">
        <span>Authenticator</span>
        <span className="acct-row-end">
          <span className={`badge ${totpOn ? "success" : ""}`}>{totpOn ? "On" : "Off"}</span>
          {totpMode === "idle" && (
            <button
              type="button"
              className="btn xs"
              disabled={busy}
              onClick={async () => {
                if (totpOn) {
                  setTotpMode("disable");
                  return;
                }
                setBusy(true);
                try {
                  const r = await call<{ secret: string; uri: string }>("POST", "/api/v1/admin/me/totp", { action: "start" });
                  setSetupSecret(r.secret);
                  setSetupUri(r.uri);
                  setTotpMode("setup");
                } catch (e2) {
                  notify((e2 as Error).message, true);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {totpOn ? "Turn off" : "Turn on"}
            </button>
          )}
        </span>
      </div>

      {totpMode === "setup" && (
        <form
          className="acct-expand"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await call("POST", "/api/v1/admin/me/totp", { action: "confirm", code: totpCode });
              setTotpOn(true);
              notify("Authenticator turned on");
              resetTotp();
              router.refresh();
            } catch (e2) {
              notify((e2 as Error).message, true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="acct-hint" style={{ margin: 0 }}>
            Scan this QR in Google Authenticator or Authy, then enter the 6-digit code.
          </p>
          {setupUri && <TotpQr uri={setupUri} />}
          <div className="field">
            <label className="label">Manual key</label>
            <code className="strong" style={{ fontSize: 12.5, wordBreak: "break-all" }}>
              {setupSecret}
            </code>
          </div>
          <div className="field">
            <label className="label">Authenticator code</label>
            <input
              className="input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
              placeholder="6 digits"
              required
              disabled={busy}
              style={{ letterSpacing: "0.2em" }}
            />
          </div>
          <div className="actions">
            <button type="button" className="btn sm" disabled={busy} onClick={resetTotp}>
              Cancel
            </button>
            <button className="btn primary sm" disabled={busy || totpCode.length < 6}>
              Confirm
            </button>
          </div>
        </form>
      )}

      {totpMode === "disable" && (
        <form
          className="acct-expand"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await call("POST", "/api/v1/admin/me/totp", {
                action: "disable",
                password: disablePassword,
                code: totpCode,
              });
              setTotpOn(false);
              notify("Authenticator turned off");
              resetTotp();
              router.refresh();
            } catch (e2) {
              notify((e2 as Error).message, true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="field">
            <label className="label">Current password</label>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={disablePassword}
              onChange={(e) => setDisablePassword(e.target.value)}
              required
              disabled={busy}
            />
          </div>
          <div className="field">
            <label className="label">Authenticator code</label>
            <input
              className="input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
              placeholder="6 digits"
              required
              disabled={busy}
              style={{ letterSpacing: "0.2em" }}
            />
          </div>
          <div className="actions">
            <button type="button" className="btn sm" disabled={busy} onClick={resetTotp}>
              Cancel
            </button>
            <button className="btn primary sm" disabled={busy || totpCode.length < 6}>
              Turn off
            </button>
          </div>
        </form>
      )}
      {toastNode}
    </section>
  );
}

/** Permission list — area rows with level, not a badge cloud. */
export function AccountAccessCard({
  permissions,
}: {
  permissions: { area: string; level: string }[];
}) {
  const full = permissions.filter((p) => p.level === "FULL").length;
  const edit = permissions.filter((p) => p.level === "EDIT").length;
  const view = permissions.filter((p) => p.level === "VIEW").length;

  return (
    <section className="card acct-card acct-card-span">
      <div className="acct-card-head">
        <h2>My access</h2>
        <span className="acct-hint">
          {permissions.length === 0
            ? "No areas"
            : `${permissions.length} area${permissions.length === 1 ? "" : "s"}`}
        </span>
      </div>

      {permissions.length === 0 ? (
        <p className="acct-hint" style={{ margin: 0 }}>
          No console areas are assigned to your role.
        </p>
      ) : (
        <>
          <div className="acct-access-summary">
            {full > 0 && (
              <span className="acct-access-stat">
                <b>{full}</b> full
              </span>
            )}
            {edit > 0 && (
              <span className="acct-access-stat">
                <b>{edit}</b> edit
              </span>
            )}
            {view > 0 && (
              <span className="acct-access-stat">
                <b>{view}</b> view
              </span>
            )}
          </div>
          <ul className="acct-access-list">
            {permissions.map((p) => (
              <li key={p.area} className="acct-access-item">
                <span className="acct-access-name">{formatArea(p.area)}</span>
                <span className={`badge ${levelClass(p.level)}`}>{p.level.toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
