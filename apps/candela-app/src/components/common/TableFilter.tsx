'use client';

import {
  columnOptions,
  filterRows,
  sortRows,
  type ColumnOption,
  type PickedValues,
  type TableColumn,
} from '@candela/shared';
import { ArrowDown, ArrowUp, ChevronDown, ListFilter } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type Sort = { key: string; descending: boolean } | null;

const SORT_LABELS = {
  text: ['Sort A to Z', 'Sort Z to A'],
  number: ['Low to high', 'High to low'],
  date: ['Oldest first', 'Newest first'],
} as const;
const MOST_SHOWN = 200;
const MENU_WIDTH = 264;
const MENU_HEIGHT = 400;

/**
 * Sorting and filtering from the column headings. Show `rows`, a `ColumnHead` for each column,
 * and `FilterNote` above the table. A change of `order` puts the rows back in the order they came in.
 */
export function useTable<T>(all: T[], columns: TableColumn<T>[], order?: string) {
  const [picked, setPicked] = useState<PickedValues>({});
  const [sort, setSort] = useState<Sort>(null);
  useEffect(() => setSort(null), [order]);

  const filtered = filterRows(all, columns, picked);
  const sorted = sort ? columns.find(({ key }) => key === sort.key) : undefined;
  return {
    all,
    columns,
    picked,
    sort,
    setSort,
    rows: sort && sorted ? sortRows(filtered, sorted, sort.descending) : filtered,
    isFiltered: Object.values(picked).some(Boolean),
    /** Null shows every value again. */
    pick: (key: string, values: string[] | null) => setPicked((now) => ({ ...now, [key]: values ?? undefined })),
    clear: () => setPicked({}),
  };
}

export type Table<T> = ReturnType<typeof useTable<T>>;

export function FilterNote<T>({ table }: { table: Table<T> }) {
  if (!table.isFiltered) return null;
  return (
    <p role="status" className="mb-2.5 text-[13px] text-shell-muted">
      Showing {table.rows.length} of {table.all.length}.{' '}
      <button type="button" onClick={table.clear} className="cursor-pointer font-semibold text-brand hover:underline">
        Clear column filters
      </button>
    </p>
  );
}

/** Keeps the headings on screen when the filters leave nothing. */
export function NoRows<T>({ table }: { table: Table<T> }) {
  if (table.rows.length > 0) return null;
  return (
    <tr>
      <td colSpan={table.columns.length + 1} className="px-5 py-10 text-center text-shell-muted">
        Nothing matches the column filters.
      </td>
    </tr>
  );
}

export function ColumnHead<T>({ table, column: key, className }: { table: Table<T>; column: string; className: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const column = table.columns.find((item) => item.key === key);
  if (!column) return null;

  const isFiltered = Boolean(table.picked[key]);
  const direction = table.sort?.key === key ? (table.sort.descending ? 'descending' : 'ascending') : undefined;
  const Icon = isFiltered ? ListFilter : direction === 'ascending' ? ArrowUp : direction ? ArrowDown : ChevronDown;

  function open() {
    const box = button.current!.getBoundingClientRect();
    setPlace({
      left: Math.max(8, Math.min(box.left - 8, document.documentElement.clientWidth - MENU_WIDTH - 8)),
      top: Math.max(8, Math.min(box.bottom + 6, window.innerHeight - MENU_HEIGHT - 8)),
    });
  }

  return (
    <th scope="col" aria-sort={direction} className={className}>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-label={`${column.label}: sort or filter${isFiltered ? ', filter on' : ''}`}
        onClick={open}
        className={`-mx-1.5 -my-1 inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 font-semibold hover:bg-shell-hover focus-visible:outline-2 focus-visible:outline-brand ${
          isFiltered || direction ? 'text-brand' : ''
        }`}
      >
        {column.label}
        <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={isFiltered || direction ? 2.75 : 2} />
      </button>
      {place ? <ColumnMenu table={table} column={column} place={place} onClose={() => setPlace(null)} /> : null}
    </th>
  );
}

function ColumnMenu<T>({
  table,
  column,
  place,
  onClose,
}: {
  table: Table<T>;
  column: TableColumn<T>;
  place: { top: number; left: number };
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const { key } = column;
  const picked = table.picked[key];
  const isTicked = (value: string) => !picked || picked.includes(value);

  // Like a spreadsheet, a column offers only what the other columns leave.
  const options = columnOptions(filterRows(table.all, table.columns, table.picked, key), column);
  const text = search.trim().toLowerCase();
  const found = text ? options.filter(({ value }) => value.toLowerCase().includes(text)) : options;
  const ticked = options.filter(({ value }) => isTicked(value)).length;

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      element.showModal();
      // On a phone this would open the keyboard over the list.
      if (window.matchMedia('(pointer: fine)').matches) searchBox.current?.focus();
    }
    return () => element?.close();
  }, []);

  function toggle({ value }: ColumnOption) {
    const every = columnOptions(table.all, column).map((option) => option.value);
    const now = picked ?? every;
    const next = now.includes(value) ? now.filter((item) => item !== value) : [...now, value];
    table.pick(key, every.every((item) => next.includes(item)) ? null : next);
  }

  function showOnlyFound() {
    if (found.length === 0) return;
    table.pick(key, found.map(({ value }) => value));
    onClose();
  }

  const row = 'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-shell-hover focus-visible:outline-2 focus-visible:outline-brand';
  return (
    <dialog
      ref={dialog}
      aria-label={`Sort or filter ${column.label}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      style={{ ...place, width: MENU_WIDTH, maxHeight: `min(${MENU_HEIGHT}px, calc(100dvh - 16px))` }}
      className="fixed m-0 overflow-hidden whitespace-normal rounded-xl border border-shell-border bg-white p-0 text-left text-[13px] font-normal text-shell-ink shadow-lg backdrop:bg-transparent"
    >
      <div className="flex flex-col p-2" style={{ maxHeight: `min(${MENU_HEIGHT - 2}px, calc(100dvh - 18px))` }}>
        {SORT_LABELS[column.kind ?? 'text'].map((label, index) => {
          const descending = index === 1;
          const isOn = table.sort?.key === key && table.sort.descending === descending;
          const Arrow = descending ? ArrowDown : ArrowUp;
          return (
            <button
              key={label}
              type="button"
              aria-pressed={isOn}
              onClick={() => {
                table.setSort(isOn ? null : { key, descending });
                onClose();
              }}
              className={`${row} ${isOn ? 'bg-brand-soft font-semibold text-brand' : ''}`}
            >
              <Arrow aria-hidden className="size-4 shrink-0" />
              {label}
            </button>
          );
        })}
        <div className="my-2 border-t border-shell-border" />
        <input
          ref={searchBox}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && text) {
              event.preventDefault();
              showOnlyFound();
            }
          }}
          placeholder="Search values"
          aria-label={`Search ${column.label} values`}
          className="w-full shrink-0 rounded-lg border border-shell-strong px-2.5 py-1.5 text-[13px] outline-none focus:border-brand"
        />
        <div className="mt-1.5 min-h-0 flex-1 overflow-y-auto">
          {text ? (
            found.length > 0 ? (
              <button type="button" onClick={showOnlyFound} className={`${row} font-semibold text-brand`}>
                Show only {found.length === 1 ? 'this' : `these ${found.length}`}
              </button>
            ) : (
              <p className="px-2.5 py-1.5 text-shell-muted">No value matches.</p>
            )
          ) : (
            <label className={`${row} font-semibold`}>
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-brand"
                checked={ticked === options.length}
                ref={(box) => {
                  if (box) box.indeterminate = ticked > 0 && ticked < options.length;
                }}
                onChange={() => table.pick(key, ticked === options.length ? [] : null)}
              />
              Select all
            </label>
          )}
          {found.slice(0, MOST_SHOWN).map((option) => (
            <label key={option.value} className={row}>
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-brand"
                checked={isTicked(option.value)}
                onChange={() => toggle(option)}
              />
              <span className="min-w-0 flex-1 break-words">{option.value}</span>
              <span className="text-[12px] tabular-nums text-shell-muted">{option.count}</span>
            </label>
          ))}
          {found.length > MOST_SHOWN ? (
            <p className="px-2.5 py-1.5 text-shell-muted">Search to find {found.length - MOST_SHOWN} more.</p>
          ) : null}
        </div>
        <div className="mt-2 flex shrink-0 items-center justify-between border-t border-shell-border px-2.5 pt-2">
          <button
            type="button"
            disabled={!picked}
            onClick={() => table.pick(key, null)}
            className="cursor-pointer font-semibold text-shell-muted hover:text-shell-ink disabled:cursor-default disabled:opacity-50"
          >
            Clear filter
          </button>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg bg-brand px-3.5 py-1.5 font-semibold text-white hover:bg-brand-hover"
          >
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
