'use client';

import { PanelLeft } from 'lucide-react';
import { useAnnouncements } from '@/lib/use-announcements';
import { AnnouncementBanners, NotificationBellControl } from '@/components/layout/HeaderControls';

export function AdminHeader({ navOpen, onOpenNav }: { navOpen: boolean; onOpenNav: () => void }) {
  const { announcements, unreadCount, topBanners, dismissBanner, markRead, markAllRead } = useAnnouncements();

  return (
    <>
      <AnnouncementBanners banners={topBanners} onDismiss={dismissBanner} />
      <div className="pointer-events-none sticky top-0 z-30 px-[13px] pb-[8px] pt-[13px]">
        <div className="mx-auto flex max-w-[1184px] items-center justify-between lg:justify-end">
          <button
            type="button"
            onClick={onOpenNav}
            aria-label="Open sidebar"
            aria-expanded={navOpen}
            className="pointer-events-auto flex size-9 cursor-pointer items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 shadow-xs hover:bg-gray-50 lg:hidden"
          >
            <PanelLeft className="size-[20px]" strokeWidth={1.75} />
          </button>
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
