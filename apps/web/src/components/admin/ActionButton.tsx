"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { call, useToast } from "./client";

export default function ActionButton({
  label,
  method = "PATCH",
  url,
  body,
  confirm,
  tone,
  promptReason,
  small = true,
}: {
  label: string;
  method?: string;
  url: string;
  body?: Record<string, unknown>;
  confirm?: string;
  tone?: "danger" | "primary" | "success";
  /** ask for a reason and send it as body.reason */
  promptReason?: string;
  small?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { notify, toastNode } = useToast();
  return (
    <>
      <button
        className={`btn ${small ? "sm" : ""} ${tone ?? ""}`}
        disabled={busy}
        onClick={async () => {
          if (confirm && !window.confirm(confirm)) return;
          let extra: Record<string, unknown> = {};
          if (promptReason) {
            const r = window.prompt(promptReason);
            if (!r) return;
            extra = { reason: r };
          }
          setBusy(true);
          try {
            await call(method, url, { ...(body ?? {}), ...extra });
            notify(`${label} ✓`);
            router.refresh();
          } catch (e) {
            notify((e as Error).message, true);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "…" : label}
      </button>
      {toastNode}
    </>
  );
}
