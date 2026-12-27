'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import logoPng from '@candela/shared/assets/updated_Web logo.png';
import type { AnnouncementItem, SessionUser } from '@candela/shared';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import {
  AlertCircleIcon,
  BellIcon,
  CheckCheckIcon,
  ChevronDownIcon,
  LogOutIcon,
  MegaphoneIcon,
  PencilIcon,
  UserIcon,
  XIcon,
} from '@/components/icons/VectorIcons';

const logoSrc = typeof logoPng === 'string' ? logoPng : (logoPng as { src: string }).src;

const BANNER_TONES = {
  critical: { icon: AlertCircleIcon, bar: 'bg-red-600', tile: 'bg-red-50 text-red-700' },
  warning: { icon: MegaphoneIcon, bar: 'bg-[#e0a93a]', tile: 'bg-amber-50 text-amber-800' },
};

export function AnnouncementBanners({
  banners,
  onDismiss,
}: {
  banners: AnnouncementItem[];
  onDismiss: (id: string) => void;
}) {
  if (banners.length === 0) return null;
  return (
    <div className="mx-auto w-full max-w-[1184px] space-y-2 px-4 pt-[13px] lg:px-6">
      {banners.map((banner) => (
        <AnnouncementBanner key={banner.id} banner={banner} onDismiss={() => onDismiss(banner.id)} />
      ))}
    </div>
  );
}

function AnnouncementBanner({ banner, onDismiss }: { banner: AnnouncementItem; onDismiss: () => void }) {
  const [open, setOpen] = useState(false);
  const critical = banner.priority === 'critical';
  const { icon: Icon, bar, tile } = BANNER_TONES[critical ? 'critical' : 'warning'];
  const text = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);

  // Messages start folded to two lines. "Read more" is only offered when that hides something.
  useEffect(() => {
    const element = text.current;
    if (!element || open) return;
    const measure = () => setCut(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open, banner.content]);

  return (
    <div
      role={critical ? 'alert' : 'status'}
      className="relative flex items-start gap-3 overflow-hidden rounded-[13px] border border-shell-border bg-white py-3 pl-[18px] pr-3 text-shell-text shadow-[0_8px_24px_-16px_rgba(15,23,42,0.35)]"
    >
      <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${bar}`} />
      <span aria-hidden className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] ${tile}`}>
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1 self-center">
        <p className="break-words text-[14px] font-semibold leading-5">
          {critical ? <span className="text-red-700">Urgent: </span> : null}
          {banner.title}
        </p>
        <p
          ref={text}
          className={`mt-0.5 whitespace-pre-line break-words text-pretty text-[13px] leading-5 text-shell-muted ${
            open ? '' : 'line-clamp-2'
          }`}
        >
          {banner.content}
        </p>
        {cut ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="mt-1 cursor-pointer text-[13px] font-semibold text-brand hover:underline"
          >
            {open ? 'Show less' : 'Read more'}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-shell-muted transition-colors hover:bg-shell-hover hover:text-shell-text focus-visible:outline-2 focus-visible:outline-brand"
        title="Close"
        aria-label={`Close announcement: ${banner.title}`}
      >
        <XIcon className="size-4" />
      </button>
    </div>
  );
}

export function NotificationBellControl({
  announcements,
  unreadCount,
  onMarkRead,
  onMarkAllRead,
  buttonClassName,
}: {
  announcements: AnnouncementItem[];
  unreadCount: number;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  buttonClassName?: string;
}) {
  const [showNotifications, setShowNotifications] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setShowNotifications(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <div className="relative" ref={notifRef}>
      <button
        type="button"
        onClick={() => setShowNotifications((prev) => !prev)}
        className={
          buttonClassName ||
          'relative p-2 rounded-xl border border-shell-border hover:border-shell-strong bg-white hover:bg-shell-subtle transition-all shadow-xs cursor-pointer text-shell-muted'
        }
        aria-expanded={showNotifications}
        aria-label="Notifications"
        title="Announcements & Notifications"
      >
        <BellIcon className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white shadow-xs animate-pulse">
            {unreadCount}
          </span>
        )}
      </button>

      {showNotifications && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-shell-border shadow-2xl py-2 z-50 animate-in fade-in zoom-in-95 divide-y divide-shell-border">
          <div className="px-4 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MegaphoneIcon className="w-4 h-4 text-brand" />
              <span className="text-sm font-bold text-shell-text">Announcements</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-brand-soft text-brand">
                  {unreadCount} New
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="text-[11px] font-bold text-brand hover:text-brand-hover flex items-center gap-1 cursor-pointer"
              >
                <CheckCheckIcon className="w-3.5 h-3.5" />
                Mark all as read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-shell-border">
            {announcements.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-gray-400">
                No active announcements.
              </div>
            ) : (
              announcements.map((item) => (
                <div
                  key={item.id}
                  onClick={() => onMarkRead(item.id)}
                  className={`p-3.5 hover:bg-shell-subtle transition-colors cursor-pointer flex gap-3 ${
                    !item.isRead ? 'bg-brand-soft' : ''
                  }`}
                >
                  <div className="flex-shrink-0 mt-0.5">
                    {item.priority === 'critical' ? (
                      <span className="w-6 h-6 rounded-lg bg-red-100 text-red-600 flex items-center justify-center">
                        <AlertCircleIcon className="w-3.5 h-3.5" />
                      </span>
                    ) : item.priority === 'warning' ? (
                      <span className="w-6 h-6 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                        <AlertCircleIcon className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <span className="w-6 h-6 rounded-lg bg-brand-soft text-brand flex items-center justify-center">
                        <MegaphoneIcon className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-bold text-shell-text truncate">{item.title}</p>
                      {!item.isRead && (
                        <span className="w-2 h-2 rounded-full bg-brand flex-shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-shell-muted line-clamp-3 mt-1 whitespace-pre-line">
                      {item.content}
                    </p>
                    <span className="text-[10px] text-gray-400 block mt-1.5">
                      {new Date(item.createdAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function AccountAvatarControl({
  session,
  onEditPatientName,
  profileHref,
  buttonClassName,
  avatarClassName,
  showName = false,
}: {
  session: SessionUser;
  onEditPatientName?: () => void;
  profileHref?: string;
  buttonClassName?: string;
  avatarClassName?: string;
  showName?: boolean;
}) {
  const { logout } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const initialLetter = session?.user?.name ? session.user.name.trim().charAt(0).toUpperCase() : '';

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setShowDropdown((prev) => !prev)}
        className={
          buttonClassName ||
          'flex items-center gap-1.5 p-1 sm:px-2 sm:py-1 rounded-xl border border-shell-border hover:border-shell-strong bg-white hover:bg-shell-subtle transition-all shadow-xs cursor-pointer active:scale-95'
        }
        aria-expanded={showDropdown}
        aria-label="Account menu"
      >
        <div
          className={
            avatarClassName ||
            'w-7 h-7 rounded-lg bg-brand text-white font-bold text-xs flex items-center justify-center uppercase select-none'
          }
        >
          {initialLetter || <UserIcon className="w-3.5 h-3.5" />}
        </div>
        {showName && (
          <span className="hidden md:inline max-w-[130px] truncate text-xs font-semibold text-current">
            {session.user.name}
          </span>
        )}
        <ChevronDownIcon
          className={`w-3.5 h-3.5 text-shell-muted transition-transform ${
            showDropdown ? 'rotate-180' : ''
          }`}
        />
      </button>

      {showDropdown && (
        <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl border border-shell-border shadow-xl py-2 z-50 animate-fade-in divide-y divide-shell-border">
          <div className="px-4 py-3">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span
                className="text-sm font-bold text-shell-text truncate max-w-[170px]"
                title={session.user.name}
              >
                {session.user.name}
              </span>
              {session.user.role === 'patient' && onEditPatientName && (
                <button
                  type="button"
                  onClick={() => {
                    setShowDropdown(false);
                    onEditPatientName();
                  }}
                  className="p-1 rounded-lg text-slate-400 hover:text-brand hover:bg-brand-soft transition-colors cursor-pointer flex-shrink-0"
                  title="Change Spark name"
                  aria-label="Change Spark name"
                >
                  <PencilIcon className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-xs text-shell-muted truncate" title={session.user.email}>
              {session.user.email}
            </p>
            <span className="inline-block mt-2 px-2 py-0.5 rounded-md bg-shell-hover text-[10px] font-bold uppercase tracking-wider text-shell-muted">
              {session.user.role}
            </span>
          </div>

          {profileHref && (
            <div className="py-1">
              <Link
                href={profileHref}
                onClick={() => setShowDropdown(false)}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-shell-muted hover:bg-shell-subtle transition-colors text-left"
              >
                <UserIcon className="w-4 h-4 text-shell-muted" />
                My Profile
              </Link>
            </div>
          )}

          <div className="py-1">
            <button
              type="button"
              onClick={async () => {
                setShowDropdown(false);
                await logout();
                toast.info('Signed out successfully.');
                router.replace('/');
              }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors text-left cursor-pointer"
            >
              <LogOutIcon className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Stands where the menu button is on wider screens. On phones the menu is in the bar at the bottom. */
export function PhoneLogo() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={logoSrc} alt="Kandela" className="pointer-events-auto h-[26px] w-auto sm:hidden" />;
}
