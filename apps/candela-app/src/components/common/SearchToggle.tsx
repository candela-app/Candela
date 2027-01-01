'use client';

import { Search, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { FIELD, ICON_BUTTON } from '@/components/admin/AdminUi';
import styles from './SearchToggle.module.css';

/**
 * A search that is only an icon until someone needs it. It stays open while there is text in it.
 * On a phone the open bar covers the row it is in, so that row must be `relative`.
 */
export function SearchToggle({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  /** What is searched, for example "Search Sparks". */
  label: string;
  placeholder: string;
}) {
  const [opened, setOpened] = useState(false);
  const icon = useRef<HTMLButtonElement>(null);
  const open = opened || value !== '';

  function close() {
    onChange('');
    setOpened(false);
    // The icon is back after this render. The keyboard continues from there.
    requestAnimationFrame(() => icon.current?.focus({ preventScroll: true }));
  }

  if (!open) {
    return (
      <button ref={icon} type="button" aria-label={label} title={label} aria-expanded={false} onClick={() => setOpened(true)} className={ICON_BUTTON}>
        <Search aria-hidden className="size-[18px]" />
      </button>
    );
  }
  return (
    <>
      {/* Keeps the place of the icon, so nothing moves under the bar on a phone. */}
      <span aria-hidden className="size-10 shrink-0 sm:hidden" />
      <div role="search" className={styles.bar}>
        <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-[var(--doc-muted)]" />
        <input
          type="search"
          autoFocus
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close();
          }}
          onBlur={() => {
            // Left empty, it is an icon again.
            if (!value) setOpened(false);
          }}
          placeholder={placeholder}
          aria-label={label}
          // 16px text on phones: an iPhone zooms the page in on a smaller field.
          className={`${FIELD} h-full w-full !pl-10 !pr-11 max-sm:!text-[16px] [&::-webkit-search-cancel-button]:hidden`}
        />
        <button
          type="button"
          aria-label="Close search"
          // The field keeps the focus until the click, so the bar does not close twice.
          onPointerDown={(event) => event.preventDefault()}
          onClick={close}
          className="absolute right-0.5 top-1/2 flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[var(--doc-muted)] hover:text-[var(--doc-text)] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--doc-primary)]"
        >
          <X aria-hidden className="size-[18px]" />
        </button>
      </div>
    </>
  );
}
