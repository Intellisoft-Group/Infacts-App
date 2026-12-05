import { BrandLockup } from "@/components/Logo";

/** Desk mock of reader FeedTopBar — used only inside news phone previews. */
export default function FeedPreviewTopBar() {
  return (
    <header className="feed-preview-topbar" aria-hidden="true">
      <BrandLockup size={28} tone="light" />
      <span className="feed-preview-topbar-actions">
        <span className="feed-preview-ico" title="Archive">
          ▤
        </span>
        <span className="feed-preview-ico" title="Search">
          ⌕
        </span>
        <span className="feed-preview-ico" title="Alerts">
          ⦿
        </span>
      </span>
    </header>
  );
}
