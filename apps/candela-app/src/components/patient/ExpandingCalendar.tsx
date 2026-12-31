'use client';

import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import type { StoredGameSessionRecord } from '@/lib/api';
import { CalendarMonth } from './PracticeCalendar';

/** Opens in a slow flow: a gentle start and a long, soft landing. */
const OPEN = { duration: 800, easing: 'cubic-bezier(0.45, 0, 0.15, 1)' };
/** Closes quickly, moving at once. The curve is written backwards, because closing plays the opening in reverse. */
const CLOSE = { duration: 300, easing: 'cubic-bezier(0.9, 0, 0.7, 1)' };
/** For a device that asks for less motion: a soft fade, and nothing moves. */
const FADE = { duration: 250, easing: 'ease-in-out' };
/** The same width as the `sm:` styles. */
const PHONE = '(max-width: 639px)';

/**
 * The streak card on the phone Home, grown into the calendar. It opens from the card and closes back into it, between
 * the header and the bottom menu. When it is already open as the page loads, it shows without movement.
 */
export function ExpandingCalendar({
  open,
  homeRef,
  cardRef,
  today,
  heading,
  week,
  sessions,
  onClose,
  onOpenDay,
}: {
  open: boolean;
  /** The Home page behind the card. */
  homeRef: RefObject<HTMLElement>;
  /** The card, which marks its own parts with `data-streak-heading`, `data-streak-week` and `data-calendar-button`. */
  cardRef: RefObject<HTMLElement>;
  today: string;
  heading: ReactNode;
  week: ReactNode;
  sessions: StoredGameSessionRecord[];
  onClose: () => void;
  onOpenDay: (day: string) => void;
}) {
  const [shown, setShown] = useState(open);
  const [settled, setSettled] = useState(open);
  const panelRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const weekRef = useRef<HTMLDivElement>(null);
  const monthRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  const running = useRef<Animation[]>([]);
  if (open && !shown) setShown(true);

  // Starts under the header, wherever an announcement above it has moved it.
  useLayoutEffect(() => {
    const header = homeRef.current?.previousElementSibling;
    if (shown && header && panelRef.current) panelRef.current.style.top = `${header.getBoundingClientRect().bottom}px`;
  }, [shown, homeRef]);

  useLayoutEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;

    const finish = () => {
      flushSync(() => (open ? setSettled(true) : setShown(false)));
      running.current.forEach((animation) => animation.cancel());
      running.current = [];
      if (open) closeRef.current?.focus({ preventScroll: true });
      else cardRef.current?.querySelector<HTMLElement>('[data-calendar-button]')?.focus({ preventScroll: true });
    };

    if (!open) setSettled(false);
    // Changed its mind half way: go back from here, at the speed of the new direction.
    if (running.current.length > 0) {
      const speed = open ? CLOSE.duration / OPEN.duration : OPEN.duration / CLOSE.duration;
      running.current.forEach((animation) => {
        animation.playbackRate *= -speed;
      });
      running.current[0].onfinish = finish;
      return;
    }

    const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frames = !window.matchMedia(PHONE).matches ? null : lessMotion ? fade() : measure();
    if (!frames) {
      queueMicrotask(finish);
      return;
    }
    running.current = frames.map(([element, keyframes]) =>
      element.animate(keyframes, {
        ...(lessMotion ? FADE : open ? OPEN : CLOSE),
        fill: 'both',
        direction: open ? 'normal' : 'reverse',
      }),
    );
    running.current[0].onfinish = finish;

    function fade(): Array<[HTMLElement, Keyframe[]]> | null {
      if (!panelRef.current || !weekRef.current) return null;
      return [
        [panelRef.current, [{ opacity: 0 }, { opacity: 1 }]],
        [weekRef.current, [{ opacity: 0 }, { opacity: 0 }]],
      ];
    }

    /** Every moving part, from closed to open. */
    function measure(): Array<[HTMLElement, Keyframe[]]> | null {
      const card = cardRef.current;
      const cardHeading = card?.querySelector('[data-streak-heading]');
      const cardWeek = card?.querySelector('[data-streak-week]');
      const [home, panel, title, close, weekRow, month] = [homeRef, panelRef, headingRef, closeRef, weekRef, monthRef].map(
        (ref) => ref.current,
      );
      if (!card || !cardHeading || !cardWeek || !home || !panel || !title || !close || !weekRow || !month) return null;

      const from = card.getBoundingClientRect();
      const to = panel.getBoundingClientRect();
      const weekBox = cardWeek.getBoundingClientRect();
      const headingFrom = cardHeading.getBoundingClientRect();
      const headingTo = title.getBoundingClientRect();
      const todayCell = month.querySelector(`[data-day="${today}"]`)?.getBoundingClientRect();
      // How far this week travels to its row in the month. Another month has no such row, so it only moves a little.
      const travel = todayCell ? todayCell.top + todayCell.height / 2 - (weekBox.top + weekBox.height / 2) : 40;

      weekRow.style.left = `${weekBox.left - to.left}px`;
      weekRow.style.top = `${weekBox.top - to.top + panel.scrollTop}px`;
      weekRow.style.width = `${weekBox.width}px`;

      const closedClip = `inset(${from.top - to.top}px ${to.right - from.right}px ${to.bottom - from.bottom}px ${from.left - to.left}px round 13px)`;
      return [
        [panel, [{ clipPath: closedClip }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }]],
        [home, [{ opacity: 1 }, { opacity: 0 }]],
        [
          title,
          [
            { transform: `translate(${headingFrom.left - headingTo.left}px, ${headingFrom.top - headingTo.top}px)` },
            { transform: 'none' },
          ],
        ],
        [close, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }]],
        [
          weekRow,
          [
            { opacity: 1, transform: 'none' },
            { opacity: 0, offset: 0.6 },
            { opacity: 0, transform: `translateY(${travel}px)` },
          ],
        ],
        [
          month,
          [
            { opacity: 0, transform: `translateY(${-travel}px)` },
            { opacity: 0, offset: 0.25 },
            { opacity: 1, transform: 'none' },
          ],
        ],
      ];
    }
  }, [open, homeRef, cardRef, today]);

  useEffect(() => () => running.current.forEach((animation) => animation.cancel()), []);

  // Home stays where it was, but cannot be reached or scrolled behind the calendar. Only at phone widths.
  useLayoutEffect(() => {
    const home = homeRef.current;
    if (!home || !settled) return;
    home.classList.add('max-sm:invisible');
    return () => home.classList.remove('max-sm:invisible');
  }, [settled, homeRef]);
  useLayoutEffect(() => {
    const scroller = homeRef.current?.parentElement;
    if (!scroller || !shown) return;
    scroller.classList.add('max-sm:!overflow-hidden');
    return () => scroller.classList.remove('max-sm:!overflow-hidden');
  }, [shown, homeRef]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!shown) return null;
  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Calendar"
      className="fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-20 overflow-y-auto overscroll-contain bg-white [scrollbar-width:none] sm:hidden"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-white px-4 pb-1 pt-2">
        <div ref={headingRef}>{heading}</div>
        <button
          ref={closeRef}
          type="button"
          aria-label="Close calendar"
          onClick={onClose}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[var(--doc-primary)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
        >
          <X className="size-5" />
        </button>
      </div>
      {/* This week as it looks on the card. Seen only while the card opens or closes. */}
      <div ref={weekRef} aria-hidden className={`pointer-events-none absolute z-20 ${settled ? 'hidden' : ''}`}>
        {week}
      </div>
      {/* The space at the end keeps clear of an address bar drawn over the page. */}
      <div ref={monthRef} className="px-4 pb-10 pt-2">
        <CalendarMonth flat sessions={sessions} onOpenDay={onOpenDay} />
      </div>
    </div>
  );
}
