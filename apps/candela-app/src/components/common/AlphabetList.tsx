'use client';

import { nameLetter } from '@candela/shared';
import { useRef, type PointerEvent, type ReactNode } from 'react';

/** A shorter list fits on about one screen, so its letters would only take space. */
export const LETTERS_FROM = 10;

/** Put this on each row, so the letters can find it. */
export const letterRow = (name: string) => ({ 'data-letter': nameLetter(name) });

/**
 * A list sorted by name, with its letters down the side like a phone's contacts.
 * Press a letter, or slide over the letters, to go to the names under it.
 */
export function AlphabetList({
  names,
  /** False when the list is in another order. */
  enabled = true,
  children,
}: {
  names: string[];
  enabled?: boolean;
  children: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const lastLetter = useRef('');
  const marks = useRef<Animation[]>([]);
  const letters = Array.from(new Set(names.map(nameLetter)));

  function goTo(letter: string) {
    const rows = list.current?.querySelectorAll<HTMLElement>(`[data-letter="${letter}"]`);
    if (!rows?.length) return;
    // Leaves room for the header at the top of the page.
    rows[0].style.scrollMarginTop = '84px';
    rows[0].scrollIntoView({ block: 'start', behavior: 'instant' });
    // Near the end the page cannot scroll further, so the names are also marked for a moment.
    marks.current.forEach((mark) => mark.cancel());
    marks.current = Array.from(rows, (row) => {
      // A link fills its row, so the mark goes on the link.
      const target = row.firstElementChild instanceof HTMLAnchorElement ? row.firstElementChild : row;
      return target.animate(
        [
          { boxShadow: 'inset 0 0 0 999px rgba(224, 169, 58, 0.28)' },
          { boxShadow: 'inset 0 0 0 999px rgba(224, 169, 58, 0)' },
        ],
        { duration: 1600, easing: 'ease-in' },
      );
    });
  }

  function slide(event: PointerEvent<HTMLElement>) {
    if (event.buttons === 0) return;
    const letter = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-go-to]')?.dataset.goTo;
    if (!letter || letter === lastLetter.current) return;
    lastLetter.current = letter;
    goTo(letter);
  }

  return (
    <div className="flex items-start sm:gap-2.5">
      <div ref={list} className="min-w-0 flex-1">
        {children}
      </div>
      {enabled && letters.length > 1 ? (
      // On phones only the letters show, in the empty space beside the list, so the list keeps its full width.
      <nav
        aria-label="Go to a letter"
        onPointerDown={(event) => {
          lastLetter.current = '';
          // A finger must be able to leave the first letter while it slides.
          if (event.target instanceof Element && event.target.hasPointerCapture(event.pointerId)) {
            event.target.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerMove={slide}
        className="sticky top-[84px] z-10 flex max-h-[calc(100dvh-232px)] w-7 shrink-0 touch-none select-none flex-col rounded-full border border-shell-border bg-white py-1.5 max-sm:-mr-4 max-sm:top-[72px] max-sm:w-4 max-sm:border-0 max-sm:bg-transparent max-sm:py-0"
      >
        {letters.map((letter) => (
          <button
            key={letter}
            type="button"
            data-go-to={letter}
            aria-label={letter === '#' ? 'Other names' : `Names with ${letter}`}
            onClick={() => goTo(letter)}
            className="flex min-h-0 flex-[0_1_24px] max-sm:flex-[0_1_17px] max-sm:text-[10px] max-sm:text-brand cursor-pointer items-center justify-center rounded-full text-[11px] font-semibold leading-none text-shell-muted hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
          >
            {letter}
          </button>
        ))}
      </nav>
      ) : null}
    </div>
  );
}
