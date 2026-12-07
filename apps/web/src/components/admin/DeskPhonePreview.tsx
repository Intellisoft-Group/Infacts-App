import type { ReactNode } from "react";
import FeedPreviewTopBar from "@/components/admin/FeedPreviewChrome";

export type DeskPhoneMode = "news" | "ad" | "push";

/**
 * Shared Desk LIVE phone shell — matches reader feed chrome:
 * news + ad = Infacts top bar + inset card; push = lock screen in same bezel.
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
  const feedChrome = mode === "news" || mode === "ad";
  return (
    <div className={["phone", className].filter(Boolean).join(" ")} data-preview-mode={mode}>
      <div className="phone-bezel">
        <div className="phone-notch" aria-hidden="true" />
        <div className="phone-screen">
          <div className="phone-scale">
            {feedChrome ? (
              <div className="feed-preview-root">
                <FeedPreviewTopBar unread={mode === "news" ? 2 : 0} />
                <div className="feed-preview-inset">{children}</div>
              </div>
            ) : (
              <div className="push-preview-root">{children}</div>
            )}
          </div>
        </div>
        <div className="phone-home" aria-hidden="true" />
      </div>
    </div>
  );
}
