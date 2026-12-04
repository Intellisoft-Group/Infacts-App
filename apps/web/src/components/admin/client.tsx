"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { STAFF_LOGIN_PATH } from "@/lib/staff-paths";

const API = "/api/v1";

function readCsrfCookie() {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)infacts_csrf=([^;]+)/);
  return m?.[1] ? decodeURIComponent(m[1]) : "";
}

/** CSRF header for FormData / raw fetch mutations (cookie auth). */
export function csrfHeaders(): Record<string, string> {
  const csrf = readCsrfCookie();
  return csrf ? { "x-infacts-csrf": csrf } : {};
}

export async function call<T = any>( // eslint-disable-line @typescript-eslint/no-explicit-any
  method: string,
  path: string,
  body?: unknown,
  init?: { signal?: AbortSignal },
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const csrf = readCsrfCookie();
  if (csrf && method.toUpperCase() !== "GET" && method.toUpperCase() !== "HEAD") {
    headers["x-infacts-csrf"] = csrf;
  }
  const res = await fetch(path.startsWith("/") ? path : `${API}/${path}`, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
    signal: init?.signal,
  });
  let data: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined") {
      window.location.href = STAFF_LOGIN_PATH;
    }
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const adminApi = (p: string) => `${API}/admin/${p}`;

export function useToast() {
  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((msg: string, error = false) => {
    setToast({ msg, error });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 3800);
  }, []);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const node = toast ? <div className={`toast${toast.error ? " error" : ""}`}>{toast.msg}</div> : null;
  return { notify, toastNode: node };
}

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    document.body.classList.add("modal-open");
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", h);
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? " wide" : ""}`}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export type PromptOptions = {
  title: string;
  message?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  multiline?: boolean;
  inputType?: "text" | "password";
  minLength?: number;
};

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
};

export type AlertOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
};

type PromptState =
  | (PromptOptions & { kind: "prompt"; resolve: (value: string | null) => void })
  | (ConfirmOptions & { kind: "confirm"; resolve: (value: boolean) => void })
  | (AlertOptions & { kind: "alert"; resolve: () => void });

function PromptDialog({
  state,
  onClose,
}: {
  state: PromptState;
  onClose: (value: string | null | boolean) => void;
}) {
  const [value, setValue] = useState(
    state.kind === "prompt" ? (state.defaultValue ?? "") : "",
  );
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const min = state.kind === "prompt" ? (state.minLength ?? 1) : 0;
  const trimmed = value.trim();
  const canSubmit = state.kind !== "prompt" || trimmed.length >= min;
  const isAlert = state.kind === "alert";
  const tone = state.kind === "alert" ? "primary" : state.tone;

  useEffect(() => {
    document.body.classList.add("modal-open");
    const t = window.setTimeout(() => {
      if (state.kind === "prompt") fieldRef.current?.focus();
    }, 30);
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(state.kind === "confirm" ? false : null);
      if (e.key === "Enter" && state.kind === "confirm") {
        e.preventDefault();
        onClose(true);
      }
    };
    window.addEventListener("keydown", h);
    return () => {
      window.clearTimeout(t);
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", h);
    };
  }, [onClose, state.kind]);

  function submit() {
    if (state.kind === "prompt") {
      if (!canSubmit) return;
      onClose(trimmed);
      return;
    }
    if (state.kind === "confirm") {
      onClose(true);
      return;
    }
    onClose(null);
  }

  const fieldLabel =
    state.kind === "prompt"
      ? state.multiline
        ? "Reason"
        : state.inputType === "password"
          ? "Password"
          : "Name"
      : null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose(state.kind === "confirm" ? false : null)}
    >
      <div
        className="modal prompt"
        role="dialog"
        aria-modal="true"
        aria-labelledby="desk-prompt-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 id="desk-prompt-title">{state.title}</h2>
        {state.message ? <p className="prompt-message">{state.message}</p> : null}
        {state.kind === "prompt" ? (
          <label className="prompt-field">
            <span className="label">{fieldLabel}</span>
            {state.multiline ? (
              <textarea
                ref={(el) => {
                  fieldRef.current = el;
                }}
                className="textarea"
                rows={3}
                value={value}
                placeholder={state.placeholder}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
            ) : (
              <input
                ref={(el) => {
                  fieldRef.current = el;
                }}
                className="input"
                type={state.inputType ?? "text"}
                value={value}
                placeholder={state.placeholder}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
            )}
            {state.minLength && state.minLength > 1 ? (
              <span className="prompt-hint">At least {state.minLength} characters</span>
            ) : null}
          </label>
        ) : null}
        <div className="prompt-actions">
          {!isAlert ? (
            <button
              type="button"
              className="btn"
              onClick={() => onClose(state.kind === "confirm" ? false : null)}
            >
              {state.cancelLabel ?? "Cancel"}
            </button>
          ) : null}
          <button
            type="button"
            className={`btn ${tone === "danger" ? "danger" : "primary"}`}
            disabled={!canSubmit}
            onClick={submit}
          >
            {state.confirmLabel ?? (isAlert ? "OK" : state.kind === "confirm" ? "Confirm" : "Continue")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Branded Desk replacement for window.prompt / confirm / alert — render `promptNode` once. */
export function usePrompt() {
  const [state, setState] = useState<PromptState | null>(null);

  const ask = useCallback((opts: PromptOptions) => {
    return new Promise<string | null>((resolve) => {
      setState({ ...opts, kind: "prompt", resolve });
    });
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setState({ ...opts, kind: "confirm", resolve });
    });
  }, []);

  const alert = useCallback((opts: AlertOptions) => {
    return new Promise<void>((resolve) => {
      setState({
        ...opts,
        kind: "alert",
        resolve: () => resolve(),
      });
    });
  }, []);

  const close = useCallback((value: string | null | boolean) => {
    setState((cur) => {
      if (!cur) return null;
      if (cur.kind === "prompt") cur.resolve(typeof value === "string" ? value : null);
      else if (cur.kind === "confirm") cur.resolve(value === true);
      else cur.resolve();
      return null;
    });
  }, []);

  const promptNode = state ? <PromptDialog state={state} onClose={close} /> : null;
  return { ask, confirm, alert, promptNode };
}
