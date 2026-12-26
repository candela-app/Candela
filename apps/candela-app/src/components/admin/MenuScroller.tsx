'use client';

import { ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';

/** Keeps the open page clear of the fade and the arrow. */
const EDGE = 56;

/** Scrolls without a scrollbar. A fade shows that there is more, and an arrow leads to it. */
export function MenuScroller({
  className,
  onScroll,
  children,
}: {
  className: string;
  onScroll: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const shownItem = useRef<Element | null>(null);
  const [more, setMore] = useState({ above: false, below: false });

  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const above = el.scrollTop > 4;
    const below = el.scrollHeight - el.clientHeight - el.scrollTop > 4;
    setMore((now) => (now.above === above && now.below === below ? now : { above, below }));
  }, []);

  // The menu changes height with the window, and when it opens or closes.
  useEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(box.current!);
    observer.observe(content.current!);
    return () => observer.disconnect();
  }, [measure]);

  // The open page may be low in the menu. Runs after every render, and moves only when the open page changed.
  useEffect(() => {
    const el = box.current!;
    const item = el.querySelector('[aria-current="page"]');
    if (!item || item === shownItem.current) return;
    shownItem.current = item;
    const view = el.getBoundingClientRect();
    const place = item.getBoundingClientRect();
    if (place.bottom > view.bottom - EDGE) el.scrollTop += place.bottom - view.bottom + EDGE;
    else if (place.top < view.top) el.scrollTop += place.top - view.top - EDGE;
  });

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={box}
        onScroll={() => {
          measure();
          onScroll();
        }}
        className={`${styles.navScroll} min-h-0 flex-1`}
      >
        <div ref={content} className={className}>
          {children}
        </div>
      </div>
      <span aria-hidden className={`${styles.navFade} ${styles.navFadeTop} ${more.above ? styles.navFadeOn : ''}`} />
      <span aria-hidden className={`${styles.navFade} ${styles.navFadeBottom} ${more.below ? styles.navFadeOn : ''}`} />
      {/* Only for the mouse: moving through the menu with the keyboard scrolls it already. */}
      {more.below ? (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          title="More menu items"
          onClick={() => box.current?.scrollBy({ top: box.current.clientHeight * 0.7, behavior: 'smooth' })}
          className={styles.navMore}
        >
          <ChevronDown className="size-4" strokeWidth={2.2} />
        </button>
      ) : null}
    </div>
  );
}
