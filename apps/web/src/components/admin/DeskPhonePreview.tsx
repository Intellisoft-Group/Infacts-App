import type { ReactNode } from "react";
import FeedPreviewTopBar from "@/components/admin/FeedPreviewChrome";

export type DeskPhoneMode = "news" | "ad" | "push";

/**
 * Shared Desk LIVE phone shell — matches reader feed chrome:
 * news = Infacts top bar overlay + inset card; ad = full-bleed; push = lock screen in same bezel.
 */
export default function DeskPhonePreview({
  mode,
  children,
  className,
}: {
  mode: DeskPhoneMode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={["phone", className].filter(Boolean).join(" ")} data-preview-mode={mode}>
      <div className="phone-screen">
        <div className="phone-scale">
          {mode === "news" ? (
            <div className="feed-preview-root">
              <FeedPreviewTopBar />
              <div className="feed-preview-inset">{children}</div>
            </div>
          ) : mode === "push" ? (
            <div className="push-preview-root">{children}</div>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
}
