import { BrandLockup } from "@/components/Logo";
import { Icon } from "@/components/admin/ui";

/** Desk mock of reader FeedTopBar — used inside news + ad phone previews. */
export default function FeedPreviewTopBar({ unread = 0 }: { unread?: number }) {
  return (
    <header className="feed-preview-topbar" aria-hidden="true">
      <BrandLockup size={28} tone="light" />
      <span className="feed-preview-topbar-actions">
        <span className="feed-preview-ico" title="Calendar">
          <Icon name="calendar" size={18} />
        </span>
        <span className="feed-preview-ico" title="Search">
          <Icon name="search" size={18} />
        </span>
        <span className="feed-preview-ico" title="Alerts">
          <Icon name="bell" size={18} />
          {unread > 0 ? <span className="feed-preview-badge">{unread > 9 ? "9+" : unread}</span> : null}
        </span>
      </span>
    </header>
  );
}
