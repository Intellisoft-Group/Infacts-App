"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { call, usePrompt, useToast } from "./client";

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
  const { ask, confirm: askConfirm, promptNode } = usePrompt();
  return (
    <>
      <button
        className={`btn ${small ? "sm" : ""} ${tone ?? ""}`}
        disabled={busy}
        onClick={async () => {
          if (confirm) {
            const ok = await askConfirm({
              title: label,
              message: confirm,
              tone: tone === "danger" ? "danger" : "primary",
              confirmLabel: label,
            });
            if (!ok) return;
          }
          let extra: Record<string, unknown> = {};
          if (promptReason) {
            const r = await ask({
              title: label,
              message: promptReason,
              placeholder: "Add a short note for the record…",
              multiline: true,
              tone: tone === "danger" ? "danger" : "primary",
              confirmLabel: label,
            });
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
      {promptNode}
      {toastNode}
    </>
  );
}
