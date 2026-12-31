'use client';

import { useEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { LogOut, Menu, PanelLeft, type LucideIcon } from 'lucide-react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { useAuth } from '@/lib/auth-context';
import { loadEarly } from '@/lib/use-load';
import { MenuScroller } from './MenuScroller';
import { initials } from './admin-types';
import { glassShape, usePhoneGlass } from './use-phone-glass';

export interface SidebarItem {
  id: string;
  label: string;
  icon: LucideIcon;
  active?: boolean;
  /** How many things wait here. Nothing is shown for 0. */
  badge?: number;
  /** Give a link or a click handler. */
  href?: string;
  onSelect?: () => void;
  /** The address its page loads first. Asked for early when the mouse rests on the item. */
  loads?: string;
}

export interface SidebarGroup {
  label: string;
  items: SidebarItem[];
}

/** A page in the bar at the bottom of a phone, by the id of its menu item. */
export type PhoneTab = { id: string; label: string };

interface DashboardSidebarProps {
  /** Read out by screen readers, such as "Patient navigation". */
  navLabel?: string;
  name: string;
  subtitle: string;
  /** Shown under the name while the menu is open. */
  extra?: ReactNode;
  groups: SidebarGroup[];
  /** Up to four pages people use most. "More" opens the whole menu. */
  phoneTabs: PhoneTab[];
  onSignOut: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  mobileOpen: boolean;
  onOpenMobile: () => void;
  onCloseMobile: () => void;
}

/** Long enough that moving the mouse across the menu loads nothing. */
const REST_MS = 120;

const NAV_EXPANDED_KEY = 'candela.admin.navExpanded';

/** Remembers on this device whether the side menu is open. */
export function useSidebarExpanded(): [boolean, () => void] {
  const [expanded, setExpanded] = useState(true);
  useEffect(() => {
    try {
      setExpanded(window.localStorage.getItem(NAV_EXPANDED_KEY) !== '0');
    } catch {
      /* storage unavailable: keep the default */
    }
  }, []);
  function toggle() {
    const next = !expanded;
    setExpanded(next);
    try {
      window.localStorage.setItem(NAV_EXPANDED_KEY, next ? '1' : '0');
    } catch {
      /* storage unavailable: the choice lasts for this visit only */
    }
  }
  return [expanded, toggle];
}

/** Side menu shared by the patient, doctor, hospital admin and Super Admin areas. */
export function DashboardSidebar({
  navLabel = 'Admin navigation',
  name,
  subtitle,
  extra,
  groups,
  phoneTabs,
  onSignOut,
  expanded,
  onToggleExpanded,
  mobileOpen,
  onOpenMobile,
  onCloseMobile,
}: DashboardSidebarProps) {
  // Drawn outside the menu, because a menu that scrolls would cut it off.
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null);
  const showTip = (text: string) => (event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setTip({ text, top: box.top + box.height / 2, left: box.right + 10 });
  };
  const tipProps = (collapsed: boolean, text: string) =>
    collapsed
      ? {
          onMouseEnter: showTip(text),
          onMouseLeave: () => setTip(null),
          onFocus: showTip(text),
          onBlur: () => setTip(null),
        }
      : {};

  const userId = useAuth().session?.user.id;
  const resting = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(resting.current), []);

  useEffect(() => {
    if (!mobileOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onCloseMobile();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const itemClass = (collapsed: boolean, active = false) =>
    `${styles.navItem} ${collapsed ? styles.navItemCollapsed : ''} ${
      active ? styles.navItemActive : ''
    }`;

  const renderItem = ({ id, label, icon: Icon, active = false, badge = 0, href, onSelect, loads }: SidebarItem, collapsed: boolean) => {
    const shared = {
      'aria-current': active ? ('page' as const) : undefined,
      'aria-label': badge > 0 ? `${label}, ${badge} waiting` : label,
      className: itemClass(collapsed, active),
      onPointerEnter: (event: PointerEvent<HTMLElement>) => {
        if (!loads || !userId || active || event.pointerType !== 'mouse') return;
        clearTimeout(resting.current);
        resting.current = setTimeout(() => loadEarly(userId, loads), REST_MS);
      },
      onPointerLeave: () => clearTimeout(resting.current),
      ...tipProps(collapsed, badge > 0 ? `${label} (${badge})` : label),
    };
    const content = (
      <>
        <span className="flex min-w-0 items-center gap-2.5">
          <Icon className="size-[17px] shrink-0" strokeWidth={1.9} />
          {!collapsed && <span className="truncate">{label}</span>}
        </span>
        {badge === 0 ? null : collapsed ? (
          <span aria-hidden className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-amber-500 ring-2 ring-white" />
        ) : (
          <span
            className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
              active ? 'bg-[var(--doc-highlight)] text-[var(--doc-primary)]' : 'bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]'
            }`}
          >
            {badge}
          </span>
        )}
      </>
    );
    return href ? (
      <Link
        key={id}
        href={href}
        onClick={onCloseMobile}
        {...shared}
      >
        {content}
      </Link>
    ) : (
      <button
        key={id}
        type="button"
        onClick={() => {
          onSelect?.();
          onCloseMobile();
        }}
        {...shared}
      >
        {content}
      </button>
    );
  };

  const groupLabel = (text: string) => (
    <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--doc-muted-soft)]">
      {text}
    </p>
  );

  const renderBody = (collapsed: boolean, mobile: boolean) => (
    <div className="flex h-full flex-col justify-between gap-4">
      <MenuScroller onScroll={() => setTip(null)} className="space-y-4">
        <div className={`flex ${collapsed ? 'justify-center' : 'justify-start'}`}>
          <button
            type="button"
            onClick={() => {
              setTip(null);
              (mobile ? onCloseMobile : onToggleExpanded)();
            }}
            aria-label={mobile ? 'Close sidebar' : expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-expanded={mobile ? undefined : expanded}
            {...tipProps(collapsed, 'Expand sidebar')}
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-[var(--doc-muted)] transition hover:bg-[var(--doc-primary-soft)] hover:text-[var(--doc-primary)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
          >
            <PanelLeft className="size-[19px]" strokeWidth={1.75} />
          </button>
        </div>

        {collapsed ? (
          <div
            {...tipProps(true, `${name} · ${subtitle}`)}
            className="mx-auto flex size-[40px] items-center justify-center rounded-[10px] bg-[var(--doc-primary-soft)] text-[12px] font-bold text-[var(--doc-primary)]"
          >
            {initials(name)}
          </div>
        ) : (
          <div className="rounded-[13px] bg-[var(--doc-primary-soft)] p-3">
            <div className="flex items-center gap-2.5">
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-[var(--doc-highlight)] text-[11px] font-bold text-[var(--doc-primary)]"
            >
              {initials(name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold leading-tight">{name}</p>
              <p className="mt-0.5 truncate text-[11px] text-[var(--doc-muted)]" title={subtitle}>
                {subtitle}
              </p>
            </div>
            </div>
            {extra}
          </div>
        )}

        {groups.map((group, index) => (
          <div key={group.label} className={`space-y-1 ${index > 0 ? 'border-t border-[var(--doc-border)] pt-3' : ''}`}>
            {!collapsed && groupLabel(group.label)}
            {group.items.map((item) => renderItem(item, collapsed))}
          </div>
        ))}
      </MenuScroller>

      <div className="border-t border-[var(--doc-border)] pt-3">
        <button
          type="button"
          onClick={onSignOut}
          aria-label="Sign out"
          {...tipProps(collapsed, 'Sign out')}
          className={`flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] text-[13px] font-semibold text-[var(--doc-error-text)] transition hover:bg-[var(--doc-error-bg)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] ${
            collapsed ? styles.navItemCollapsed : 'px-3 py-2.5'
          }`}
        >
          <LogOut className="size-[17px] shrink-0" strokeWidth={1.9} />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {tip && !mobileOpen ? (
        <span
          role="presentation"
          className="pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#1c2738] px-2.5 py-1.5 text-[12px] font-semibold leading-tight text-white shadow-lg"
          style={{ top: tip.top, left: tip.left }}
        >
          {tip.text}
        </span>
      ) : null}
      <aside
        className={`${styles.sidebar} ${styles.sidebarDesktop} ${
          expanded ? `${styles.sidebarExpanded} p-[13px]` : `${styles.sidebarCollapsed} px-[10px] py-[13px]`
        } hidden lg:sticky lg:top-[13px] lg:my-[13px] lg:ml-[13px] lg:flex lg:h-[calc(100dvh-26px)]`}
      >
        <nav aria-label={navLabel} className="h-full">
          {renderBody(!expanded, false)}
        </nav>
      </aside>

      <PhoneBar label={navLabel} tabs={phoneTabs} groups={groups} menuOpen={mobileOpen} onMore={onOpenMobile} />

      {mobileOpen && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
            aria-label="Close menu"
            onClick={onCloseMobile}
          />
          <aside
            className={`${styles.sidebar} fixed inset-y-0 left-0 z-50 flex h-dvh w-[244px] max-w-[82vw] p-[13px] max-sm:left-auto max-sm:right-0 max-sm:w-[280px] max-sm:pb-[calc(13px+env(safe-area-inset-bottom))] lg:hidden`}
          >
            <nav aria-label={navLabel} className="h-full">
              {renderBody(false, true)}
            </nav>
          </aside>
        </>
      )}
    </>
  );
}

/** How long the glass waits on a tapped page before it goes back. */
const TAP_MS = 8000;

/** The most used pages at the bottom of a phone, within reach of a thumb. */
function PhoneBar({
  label,
  tabs,
  groups,
  menuOpen,
  onMore,
}: {
  label: string;
  tabs: PhoneTab[];
  groups: SidebarGroup[];
  menuOpen: boolean;
  onMore: () => void;
}) {
  const items = groups.flatMap((group) => group.items);
  const shown = tabs.flatMap((tab) => {
    const item = items.find(({ id }) => id === tab.id);
    return item ? [{ ...item, short: tab.label }] : [];
  });
  const rest = items.filter(({ id }) => !shown.some((item) => item.id === id));
  const waiting = rest.reduce((sum, { badge = 0 }) => sum + badge, 0);
  const inRest = rest.some(({ active }) => active);
  const activeIndex = inRest ? shown.length : shown.findIndex(({ active }) => active);

  // A tapped page counts as open at once, so the glass does not wait for the page to load.
  const [tapped, setTapped] = useState<number | null>(null);
  useEffect(() => {
    if (tapped === null) return;
    // The page never opened: go back to the one that is open.
    const timer = setTimeout(() => setTapped(null), TAP_MS);
    return () => clearTimeout(timer);
  }, [tapped]);
  useEffect(() => setTapped(null), [activeIndex]);
  const glassIndex = tapped ?? activeIndex;
  const count = shown.length + 1;

  const { nav, track, edge, handlers } = usePhoneGlass(glassIndex, count);
  const shape = glassShape({ left: glassIndex, right: glassIndex + 1 }, count);

  const tabClass =
    'relative flex min-h-[56px] min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[var(--doc-muted)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--doc-primary)]';
  const content = (Icon: LucideIcon, text: string, badge = 0, inside = false) => (
    <>
      <span className="relative flex h-6 w-12 items-center justify-center">
        <Icon aria-hidden className="size-[20px]" strokeWidth={inside ? 2.4 : 1.8} />
        {badge > 0 ? <span aria-hidden className="absolute right-2 -top-0.5 size-2.5 rounded-full bg-amber-500 ring-2 ring-white" /> : null}
      </span>
      <span className="max-w-full truncate px-1">{text}</span>
    </>
  );
  // What is seen through the glass: the whole bar again in the colour of the open page. It moves
  // against the glass, so each icon stays in its place and only the glass travels.
  const inGlass = (
    <span
      data-glass-row
      className={styles.phoneGlassRow}
      style={{ width: `calc((100% + 8px) * ${count})`, transform: shape.row }}
    >
      {[...shown, { id: 'more', short: 'More', icon: Menu, badge: waiting }].map(({ id, short, icon, badge = 0 }) => (
        <span key={id} className="flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5">
          {content(icon, short, badge, true)}
        </span>
      ))}
    </span>
  );

  return (
    <nav ref={nav} aria-label={`${label}, main pages`} {...handlers} className={`${styles.phoneBar} sm:hidden`}>
      {shown.map(({ id, label: name, short, icon, active = false, badge = 0, href, onSelect }, index) => {
        const shared = {
          'aria-current': active ? ('page' as const) : undefined,
          'aria-label': badge > 0 ? `${name}, ${badge} waiting` : name,
          className: tabClass,
        };
        return href ? (
          <Link
            key={id}
            href={href}
            onClick={(event) => {
              // Opening it in a new tab leaves this page as it is.
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey) setTapped(index);
            }}
            {...shared}
          >
            {content(icon, short, badge)}
          </Link>
        ) : (
          <button key={id} type="button" onClick={onSelect} {...shared}>
            {content(icon, short, badge)}
          </button>
        );
      })}
      <button
        type="button"
        aria-label={waiting > 0 ? `More pages, ${waiting} waiting` : 'More pages'}
        aria-expanded={menuOpen}
        onClick={onMore}
        aria-current={inRest ? 'true' : undefined}
        className={tabClass}
      >
        {content(Menu, 'More', waiting)}
      </button>
      {glassIndex >= 0 ? (
        <span ref={track} aria-hidden className={styles.phoneGlassTrack} style={{ width: `${100 / count}%`, transform: shape.glass }}>
          <span className={styles.phoneGlass}>
            {inGlass}
            {/* The edge shows the same icons smaller, as thick glass bends what is behind it. */}
            <span ref={edge} className={styles.phoneGlassEdge}>
              <span className={styles.phoneGlassBend}>{inGlass}</span>
            </span>
          </span>
        </span>
      ) : null}
    </nav>
  );
}
