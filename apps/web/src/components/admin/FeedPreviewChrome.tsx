import { BrandLockup } from "@/components/Logo";
import { Icon } from "@/components/admin/ui";

/** Desk mock of reader FeedTopBar — used only inside news phone previews. */
export default function FeedPreviewTopBar() {
  return (
    <header className="feed-preview-topbar" aria-hidden="true">
      <BrandLockup size={28} tone="light" />
      <span className="feed-preview-topbar-actions">
        <span className="feed-preview-ico" title="Archive">
          <Icon name="bookmark" size={18} />
        </span>
        <span className="feed-preview-ico" title="Search">
          <Icon name="search" size={18} />
        </span>
        <span className="feed-preview-ico" title="Alerts">
          <Icon name="bell" size={18} />
        </span>
      </span>
    </header>
  );
}
