"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { STAFF_LOGIN_PATH } from "@/lib/staff-paths";

export const API = "/api/v1";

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

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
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
      <div className="modal">
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}
