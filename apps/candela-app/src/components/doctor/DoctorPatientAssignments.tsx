'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CATALOG_TO_UI_MODULE,
  GAME_CATALOG,
  assignmentLevelNames,
  buildPrescriptionTimeline,
  calendarDayKey,
  groupByGameFamily,
  hasEveryLevel,
  isTherapyModuleId,
  type PatientAssignmentItem,
  type PatientAssignmentsHistory,
  type PrescriptionGameChange,
  type PrescriptionTimelineEntry,
} from '@candela/shared';
import { ApiError, getPatientAssignmentsHistory } from '@/lib/api';
import { MODULE_CARDS } from '@/lib/shell';
import { ChevronDownIcon } from '@/components/icons/VectorIcons';

const FIRST_SHOWN = 8;

const CHANGE_STYLE: Record<PrescriptionGameChange['kind'], { symbol: string; label: string; className: string }> = {
  added: { symbol: '+', label: 'Added', className: 'bg-emerald-50 text-emerald-800' },
  changed: { symbol: '~', label: 'Changed', className: 'bg-brand-soft text-brand' },
  removed: { symbol: '−', label: 'Removed', className: 'bg-rose-50 text-rose-800' },
};

/** The same names as the Prescribe tab. */
export function moduleName(moduleId: string): string {
  if (!isTherapyModuleId(moduleId)) return moduleId;
  const card = MODULE_CARDS.find((item) => item.uiId === CATALOG_TO_UI_MODULE[moduleId]);
  return card?.title || GAME_CATALOG[moduleId].name;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function formatDay(iso: string, timeZone: string, withYear = false): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: withYear ? 'numeric' : undefined,
    timeZone,
  });
}

function formatTime(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', { timeStyle: 'short', timeZone });
}

function formatMonth(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone });
}

function daysInUse(entry: PrescriptionTimelineEntry, timeZone: string): number {
  const day = (iso: string) => Date.parse(calendarDayKey(iso, timeZone));
  return Math.round((day(entry.to ?? new Date().toISOString()) - day(entry.from)) / 86_400_000);
}

function levelSummary(moduleId: string, names: string[]): string {
  if (names.length === 0) return 'No specific levels';
  if (hasEveryLevel(moduleId, names)) return `All ${names.length} levels`;
  return names.join(', ');
}

function changeSummary(change: PrescriptionGameChange): string {
  if (change.kind === 'added') return levelSummary(change.moduleId, change.levelsAdded);
  if (change.kind === 'removed') return `Previously: ${levelSummary(change.moduleId, change.levelsRemoved)}`;
  return [
    change.levelsAdded.length ? `Added ${change.levelsAdded.join(', ')}` : '',
    change.levelsRemoved.length ? `Removed ${change.levelsRemoved.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function levelCount(assignments: PatientAssignmentItem[]): number {
  return assignments.reduce((sum, item) => sum + assignmentLevelNames(item.moduleId, item.levels).length, 0);
}

/** The whole prescription, with games of one family next to each other. */
function PrescriptionSheet({ assignments }: { assignments: PatientAssignmentItem[] }) {
  const items = groupByGameFamily(assignments).flatMap((family) => family.items);
  return (
    <ul className="grid gap-x-[34px] gap-y-[21px] max-sm:gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <li key={item.moduleId} className="min-w-0">
          <p className="text-[13px] font-semibold leading-[21px] text-shell-text">{moduleName(item.moduleId)}</p>
          <p className="text-[13px] leading-[21px] text-shell-muted">
            {levelSummary(item.moduleId, assignmentLevelNames(item.moduleId, item.levels))}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Fact({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="min-w-0 max-sm:flex max-sm:items-start max-sm:justify-between max-sm:gap-4 max-sm:py-2.5">
      <dt className="text-[13px] leading-[21px] text-shell-muted">{label}</dt>
      <dd className="max-sm:text-right">
        <span className="block text-[16px] font-semibold leading-[26px] tabular-nums text-shell-text max-sm:text-[14px] max-sm:leading-[21px]">{value}</span>
        <span className="block text-[13px] leading-[21px] text-shell-muted max-sm:text-[12px] max-sm:leading-[18px]">{hint}</span>
      </dd>
    </div>
  );
}

function CurrentPrescription({ entry, timeZone }: { entry: PrescriptionTimelineEntry; timeZone: string }) {
  const days = daysInUse(entry, timeZone);
  return (
    <section aria-labelledby="current-prescription" className="rounded-[13px] border border-shell-border max-sm:bg-white">
      <div className="p-[21px] max-sm:p-4 max-sm:pb-1.5">
        <h2 id="current-prescription" className="text-[16px] font-semibold text-shell-text">
          Current prescription
        </h2>
        <dl className="mt-[13px] grid gap-[21px] max-sm:mt-1 max-sm:gap-0 max-sm:divide-y max-sm:divide-shell-border sm:grid-cols-3">
          <Fact
            label="Last changed"
            value={formatDay(entry.from, timeZone, true)}
            hint={`${days === 0 ? 'Today' : `${plural(days, 'day')} ago`} by ${entry.actorLabel}`}
          />
          <Fact
            label="Prescribed"
            value={plural(entry.assignments.length, 'game')}
            hint={plural(levelCount(entry.assignments), 'level')}
          />
          <Fact
            label="Practice since then"
            value={entry.sessionCount ? plural(entry.sessionCount, 'session') : 'None yet'}
            hint={entry.lastSessionAt ? `Last on ${formatDay(entry.lastSessionAt, timeZone)}` : 'No session saved'}
          />
        </dl>
      </div>
      {entry.assignments.length > 0 ? (
        <div className="border-t border-shell-border p-[21px] max-sm:p-4">
          <PrescriptionSheet assignments={entry.assignments} />
        </div>
      ) : (
        <p className="border-t border-shell-border p-[21px] text-[13px] max-sm:p-4 text-shell-muted">No games are prescribed now.</p>
      )}
    </section>
  );
}

export function ChangeRow({ change }: { change: PrescriptionGameChange }) {
  const style = CHANGE_STYLE[change.kind];
  return (
    <li className="grid grid-cols-[89px_1fr] gap-[13px] max-sm:grid-cols-[minmax(0,1fr)_auto]">
      <span
        className={`inline-flex h-[24px] items-center gap-[5px] self-start justify-self-start rounded-[5px] px-[8px] text-[12px] font-semibold max-sm:order-last ${style.className}`}
      >
        <span aria-hidden>{style.symbol}</span>
        {style.label}
      </span>
      <p className="min-w-0 text-[13px] leading-[24px] text-shell-muted">
        <span className="font-semibold text-shell-text">{moduleName(change.moduleId)}</span>
        <span className="block leading-[21px]">{changeSummary(change)}</span>
      </p>
    </li>
  );
}

function TimelineEntry({
  entry,
  changes,
  timeZone,
  filtered,
  isLast,
}: {
  entry: PrescriptionTimelineEntry;
  changes: PrescriptionGameChange[];
  timeZone: string;
  filtered: boolean;
  isLast: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = entry.to == null;
  const days = daysInUse(entry, timeZone);
  const inUse = current
    ? 'In use now'
    : days === 0
      ? 'In use for less than a day'
      : `In use for ${plural(days, 'day')}`;

  return (
    <li className="relative grid grid-cols-[13px_1fr] gap-x-[13px] sm:grid-cols-[89px_13px_1fr] sm:gap-x-[21px]">
      {/* A second copy of the date sits above the changes on narrow screens. */}
      <div className="hidden text-right sm:block">
        <p className="text-[13px] font-semibold leading-[21px] tabular-nums text-shell-text">
          {formatDay(entry.from, timeZone)}
        </p>
        <p className="text-[13px] leading-[21px] tabular-nums text-shell-muted">{formatTime(entry.from, timeZone)}</p>
      </div>
      <div aria-hidden className="relative">
        {isLast ? null : <span className="absolute bottom-[-5px] left-[6px] top-[16px] w-px bg-shell-hover" />}
        <span
          className={`absolute left-[1px] top-[5px] size-[11px] rounded-full border-2 ${
            current ? 'border-brand bg-brand' : 'border-shell-strong bg-white'
          }`}
        />
      </div>
      <div className={`min-w-0 pb-[34px] ${isLast ? 'max-sm:pb-5' : 'max-sm:pb-6'}`}>
        <p className="text-[13px] leading-[21px] text-shell-muted">
          <span className="font-semibold text-shell-text sm:hidden">
            {formatDay(entry.from, timeZone)}, {formatTime(entry.from, timeZone)} ·{' '}
          </span>
          {entry.isFirst ? 'First recorded prescription by ' : 'Changed by '}
          <span className="font-semibold text-shell-text">{entry.actorLabel}</span>
        </p>
        <ul className="mt-[13px] space-y-[13px]">
          {changes.map((change) => (
            <ChangeRow key={change.moduleId} change={change} />
          ))}
        </ul>
        <div className="mt-[13px] flex flex-wrap items-center gap-x-[13px] gap-y-[5px] text-[13px] leading-[21px]">
          {filtered ? null : (
            <span className="text-shell-muted">
              {inUse} ·{' '}
              {entry.sessionCount ? (
                plural(entry.sessionCount, 'session')
              ) : (
                <span className={days > 0 ? 'font-semibold text-amber-800' : ''}>no practice saved</span>
              )}
            </span>
          )}
          {current || entry.isFirst || entry.assignments.length === 0 ? null : (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
              className="inline-flex cursor-pointer items-center gap-[5px] rounded-[5px] font-semibold text-brand hover:underline"
            >
              {open ? 'Hide' : 'View'} full prescription
              <ChevronDownIcon className={`size-[13px] transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
        {open ? (
          <div className="mt-[13px] rounded-[13px] bg-shell-subtle p-[21px] max-sm:p-3.5">
            <PrescriptionSheet assignments={entry.assignments} />
          </div>
        ) : null}
      </div>
    </li>
  );
}

function Timeline({ entries, timeZone }: { entries: PrescriptionTimelineEntry[]; timeZone: string }) {
  const [game, setGame] = useState('');
  const [showAll, setShowAll] = useState(false);
  const games = useMemo(
    () =>
      Array.from(new Set(entries.flatMap((entry) => entry.changes.map((change) => change.moduleId)))).sort((a, b) =>
        moduleName(a).localeCompare(moduleName(b)),
      ),
    [entries],
  );
  const matching = entries
    .map((entry) => ({ entry, changes: entry.changes.filter((change) => !game || change.moduleId === game) }))
    .filter(({ changes }) => changes.length > 0);
  const shown = showAll ? matching : matching.slice(0, FIRST_SHOWN);

  return (
    <section
      aria-labelledby="prescription-changes"
      className="max-sm:rounded-[13px] max-sm:border max-sm:border-shell-border max-sm:bg-white max-sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-[13px]">
        <h2 id="prescription-changes" className="text-[16px] font-semibold text-shell-text">
          Changes
        </h2>
        {games.length > 1 && entries.length > 1 ? (
          <select
            aria-label="Show changes for"
            value={game}
            onChange={(event) => setGame(event.target.value)}
            className="min-h-[40px] cursor-pointer rounded-[8px] border border-shell-border bg-white px-[13px] text-[13px] font-semibold text-shell-text outline-none focus:border-brand focus:ring-2 focus:ring-brand-border"
          >
            <option value="">All games</option>
            {games.map((id) => (
              <option key={id} value={id}>
                {moduleName(id)}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      <ol className="mt-[13px]">
        {shown.map(({ entry, changes }, index) => {
          const month = formatMonth(entry.from, timeZone);
          const newMonth = index === 0 || month !== formatMonth(shown[index - 1].entry.from, timeZone);
          const lastOfMonth =
            index === shown.length - 1 || month !== formatMonth(shown[index + 1].entry.from, timeZone);
          return (
            <li key={entry.id}>
              {newMonth ? (
                <h3 className="mb-[21px] border-b border-shell-border pb-[8px] text-[13px] max-sm:mb-4 font-semibold text-shell-muted">
                  {month}
                </h3>
              ) : null}
              <ol>
                <TimelineEntry
                  entry={entry}
                  changes={changes}
                  timeZone={timeZone}
                  filtered={Boolean(game)}
                  isLast={lastOfMonth}
                />
              </ol>
            </li>
          );
        })}
      </ol>
      {shown.length < matching.length ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="cursor-pointer rounded-[8px] border border-shell-border px-[21px] py-[10px] text-[13px] font-semibold text-shell-text hover:bg-shell-subtle"
        >
          Show {plural(matching.length - shown.length, 'older change')}
        </button>
      ) : null}
    </section>
  );
}

export function DoctorPatientAssignments({
  patientId,
  timeZone,
  open,
}: {
  patientId: string;
  timeZone: string;
  open: boolean;
}) {
  const [data, setData] = useState<PatientAssignmentsHistory | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  // Loads each time the tab opens, so a change just made on the Prescribe tab is included.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError('');
    getPatientAssignmentsHistory(patientId).then(
      (res) => {
        if (!cancelled) setData(res);
      },
      (err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not load the prescription history.');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, patientId, attempt]);

  const entries = useMemo(() => buildPrescriptionTimeline(data?.revisions ?? []), [data]);

  if (!open) return null;

  if (error) {
    return (
      <div role="alert" className="rounded-[13px] border border-red-200 bg-red-50 p-[21px] text-[13px] text-red-800">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
          className="mt-[8px] cursor-pointer font-semibold underline"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="animate-pulse space-y-[21px]" aria-busy="true" aria-label="Loading prescription history">
        <div className="h-[233px] rounded-[13px] bg-shell-hover" />
        <div className="h-[21px] w-[89px] rounded-[5px] bg-shell-hover" />
        <div className="h-[89px] rounded-[13px] bg-shell-hover" />
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="py-[34px] text-center">
        <p className="text-[16px] font-semibold text-shell-text">No prescription yet</p>
        <p className="mt-[5px] text-[13px] leading-[21px] text-shell-muted">
          Choose games on the Prescribe tab. Each change will be listed here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-[34px] max-sm:space-y-4">
      {entries[0].to == null ? <CurrentPrescription entry={entries[0]} timeZone={timeZone} /> : null}
      <Timeline entries={entries} timeZone={timeZone} />
    </div>
  );
}
