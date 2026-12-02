"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/admin/ui";
import { sanitizeAdminNext } from "@/lib/staff-paths";

/** Staff sign-in card — design/source/AdminLogin.dc.html (8-01). */
export default function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const nextPath = sanitizeAdminNext(search.get("next"));
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [needsTotp, setNeedsTotp] = useState(false);
  const [captchaQuestion, setCaptchaQuestion] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  const loadCaptcha = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/auth/captcha", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not load security check");
      setCaptchaQuestion(data.question || "");
      setCaptchaToken(data.captchaToken || "");
      setCaptchaAnswer("");
    } catch (e) {
      setCaptchaQuestion("");
      setCaptchaToken("");
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadCaptcha();
  }, [loadCaptcha]);

  useEffect(() => {
    if (needsTotp) codeRef.current?.focus();
  }, [needsTotp]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          password,
          captchaToken,
          captchaAnswer,
          ...(needsTotp && code ? { code } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.captchaInvalid || data.error?.includes?.("security answer")) {
          await loadCaptcha();
        }
        if (data.needsTotp) {
          setNeedsTotp(true);
          setCode("");
          if (data.error && data.error !== "Authenticator code required") setErr(data.error);
          else setErr("");
          // Fresh captcha — 2FA step can outlast the 5‑min captcha TTL.
          await loadCaptcha();
          return;
        }
        throw new Error(data.error || "Sign-in failed");
      }
      router.push(sanitizeAdminNext(nextPath));
      router.refresh();
    } catch (e2) {
      setErr((e2 as Error).message);
      await loadCaptcha();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-card" onSubmit={submit}>
      <h2>Sign in</h2>
      {err && <div className="alert">{err}</div>}
      <label>
        Work email
        <input
          type="text"
          autoFocus={!needsTotp}
          autoComplete="username"
          value={identifier}
          onChange={(e) => {
            setIdentifier(e.target.value);
            if (needsTotp) {
              setNeedsTotp(false);
              setCode("");
            }
          }}
          placeholder="name@infacts.net"
          required
          disabled={busy}
        />
      </label>
      <label>
        <span style={{ display: "flex", justifyContent: "space-between" }}>
          Password
          <a href="mailto:hello@infacts.net?subject=Reset%20admin%20password" className="link" style={{ fontWeight: 600 }}>
            Forgot?
          </a>
        </span>
        <span className="auth-pass">
          <input
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (needsTotp) {
                setNeedsTotp(false);
                setCode("");
              }
            }}
            required
            disabled={busy}
          />
          <button
            type="button"
            className="auth-pass-toggle"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            disabled={busy}
            onClick={() => setShowPassword((v) => !v)}
          >
            <Icon name={showPassword ? "eyeOff" : "eye"} size={18} />
          </button>
        </span>
      </label>
      <div className="auth-captcha">
        <span className="auth-captcha-label">Security check</span>
        <div className="auth-captcha-row">
          <span className="auth-captcha-sum" aria-live="polite">
            {captchaQuestion || "…"}
          </span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={captchaAnswer}
            onChange={(e) => setCaptchaAnswer(e.target.value.replace(/[^\d-]/g, ""))}
            placeholder="Answer"
            required
            disabled={busy || !captchaToken}
            aria-label="Security check answer"
          />
          <button
            type="button"
            className="auth-captcha-refresh"
            aria-label="Refresh security check"
            title="Refresh"
            disabled={busy}
            onClick={() => void loadCaptcha()}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M20 12a8 8 0 1 1-2.2-5.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path d="M20 4v5h-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
      {needsTotp && (
        <label>
          Authenticator code
          <input
            ref={codeRef}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="6 digits"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            style={{ letterSpacing: "0.2em" }}
            required
            disabled={busy}
          />
        </label>
      )}
      <button className="submit" disabled={busy || !captchaToken || captchaAnswer === "" || (needsTotp && code.length < 6)}>
        {busy ? "Signing in…" : needsTotp ? "Verify and sign in" : "Sign in"}
      </button>
    </form>
  );
}
