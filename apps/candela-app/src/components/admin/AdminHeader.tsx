'use client';

import { ArrowLeft, PanelLeft } from 'lucide-react';
import { useAnnouncements } from '@/lib/use-announcements';
import { AnnouncementBanners, NotificationBellControl, PhoneLogo } from '@/components/layout/HeaderControls';

const HEADER_BTN =
  'pointer-events-auto flex size-9 cursor-pointer items-center justify-center rounded-xl border border-shell-border bg-white text-shell-muted shadow-xs hover:bg-shell-subtle';

interface HeaderProps {
  navOpen: boolean;
  onOpenNav: () => void;
  onBack?: () => void;
}

/** Give `announcements` when the page also uses them, so both stay the same. */
export function AdminHeader({
  announcements,
  ...props
}: HeaderProps & { announcements?: ReturnType<typeof useAnnouncements> }) {
  return announcements ? <Header {...props} feed={announcements} /> : <HeaderWithOwnFeed {...props} />;
}

function HeaderWithOwnFeed(props: HeaderProps) {
  return <Header {...props} feed={useAnnouncements()} />;
}

function Header({
  navOpen,
  onOpenNav,
  onBack,
  feed: { announcements, unreadCount, topBanners, dismissBanner, markRead, markAllRead },
}: HeaderProps & { feed: ReturnType<typeof useAnnouncements> }) {
  return (
    <>
      <AnnouncementBanners banners={topBanners} onDismiss={dismissBanner} />
      <div className="pointer-events-none sticky top-0 z-30 px-[13px] pb-[8px] pt-[13px] max-sm:pointer-events-auto max-sm:border-b max-sm:border-[var(--doc-border)] max-sm:bg-[var(--doc-bg)] max-sm:py-2">
        <div className="mx-auto flex max-w-[1184px] items-center justify-between">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onOpenNav}
              aria-label="Open sidebar"
              aria-expanded={navOpen}
              className={`${HEADER_BTN} max-sm:hidden lg:hidden`}
            >
              <PanelLeft className="size-[20px]" strokeWidth={1.75} />
            </button>
            {onBack ? (
              <button type="button" onClick={onBack} aria-label="Back" title="Back" className={`${HEADER_BTN} lg:ml-[11px]`}>
                <ArrowLeft className="size-[18px]" strokeWidth={1.9} />
              </button>
            ) : (
              <PhoneLogo />
            )}
          </div>
          <div className="pointer-events-auto">
            <NotificationBellControl
              announcements={announcements}
              unreadCount={unreadCount}
              onMarkRead={markRead}
              onMarkAllRead={markAllRead}
            />
          </div>
        </div>
      </div>
    </>
  );
}
