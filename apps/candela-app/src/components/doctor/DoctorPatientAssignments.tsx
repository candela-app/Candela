'use client';

import { useMemo, useState } from 'react';
import {
  CATALOG_TO_UI_MODULE,
  GAME_CATALOG,
  MODULE_LEVELS,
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
import { assignmentsHistoryPath } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { MODULE_CARDS } from '@/lib/shell';
import { ChevronDown } from 'lucide-react';

const FIRST_SHOWN = 8;
/** Names on a closed row. The rest are inside. */
const NAMES_SHOWN = 3;

const CHANGE_STYLE: Record<PrescriptionGameChange['kind'], { symbol: string; label: string; className: string }> = {
  added: { symbol: '+', label: 'Added', className: 'bg-emerald-50 text-emerald-800' },
  changed: { symbol: '~', label: 'Changed', className: 'bg-brand-soft text-brand' },
  removed: { symbol: '−', label: 'Removed', className: 'bg-rose-50 text-rose-800' },
};

const LINE_COLOR = { added: 'text-emerald-800', changed: 'text-brand', removed: 'text-rose-800' };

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
  // The only level of a game has the name of the game.
  if (isTherapyModuleId(moduleId) && MODULE_LEVELS[moduleId].length === 1) return '1 level';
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

/** The whole prescription, with games of one family next to each other. */
function PrescriptionSheet({ assignments }: { assignments: PatientAssignmentItem[] }) {
  const items = groupByGameFamily(assignments).flatMap((family) => family.items);
  return (
    <ul className="grid gap-x-[34px] gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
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

/** The changes of one kind in one line: "Added Bubble Chase, Direction Sense". */
function ChangeLines({ changes, oneGame }: { changes: PrescriptionGameChange[]; oneGame: boolean }) {
  return (['added', 'changed', 'removed'] as const).map((kind) => {
    const ofKind = changes.filter((change) => change.kind === kind);
    if (ofKind.length === 0) return null;
    const names = ofKind.slice(0, NAMES_SHOWN).map(({ moduleId }) => moduleName(moduleId));
    const more = ofKind.length - names.length;
    return (
      <span key={kind} className="mt-0.5 block text-[13px] leading-5 text-shell-text">
        <span className={`font-semibold ${LINE_COLOR[kind]}`}>{CHANGE_STYLE[kind].label}</span>
        {oneGame
          ? ` · ${changeSummary(ofKind[0])}`
          : ` ${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}`}
      </span>
    );
  });
}

function TimelineEntry({
  entry,
  changes,
  timeZone,
  filtered,
  showActor,
}: {
  entry: PrescriptionTimelineEntry;
  changes: PrescriptionGameChange[];
  timeZone: string;
  /** Only one game is shown. The sessions are of the whole plan, so they are left out. */
  filtered: boolean;
  /** True when more than one person changed this plan. */
  showActor: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const current = entry.to == null;
  const days = daysInUse(entry, timeZone);
  const inUse = current ? 'in use now' : days === 0 ? 'in use for less than a day' : `in use for ${plural(days, 'day')}`;

  return (
    <li data-change>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left hover:bg-shell-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3 leading-5">
            <span className="min-w-0 text-[14px] font-semibold text-shell-text">
              {formatDay(entry.from, timeZone)}
              {current ? <span className="font-medium text-shell-muted"> · in use now</span> : null}
              {entry.isFirst ? <span className="font-medium text-shell-muted"> · first plan</span> : null}
            </span>
            {filtered ? null : (
              <span
                className={`shrink-0 text-[12px] tabular-nums ${
                  entry.sessionCount === 0 && days > 0 ? 'font-semibold text-amber-800' : 'text-shell-muted'
                }`}
              >
                {entry.sessionCount ? plural(entry.sessionCount, 'session') : 'No practice'}
              </span>
            )}
          </span>
          {showActor ? <span className="block text-[12px] leading-4 text-shell-muted">by {entry.actorLabel}</span> : null}
          {open ? null : <ChangeLines changes={changes} oneGame={filtered} />}
        </span>
        <ChevronDown
          aria-hidden
          className={`mt-px size-[18px] shrink-0 text-shell-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? (
        <div className="space-y-3 px-4 pb-4">
          <p className="-mt-2 text-[12px] leading-4 text-shell-muted">
            {formatTime(entry.from, timeZone)} by {entry.actorLabel}, {inUse}
          </p>
          <ul className="space-y-3">
            {changes.map((change) => (
              <ChangeRow key={change.moduleId} change={change} />
            ))}
          </ul>
          {current || entry.isFirst || entry.assignments.length === 0 ? null : (
            <button
              type="button"
              aria-expanded={planOpen}
              onClick={() => setPlanOpen((value) => !value)}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-[5px] text-[13px] font-semibold text-brand hover:underline"
            >
              {planOpen ? 'Hide' : 'See'} the full plan from then
              <ChevronDown aria-hidden className={`size-4 transition-transform ${planOpen ? 'rotate-180' : ''}`} />
            </button>
          )}
          {planOpen ? (
            <div className="rounded-[10px] bg-shell-subtle p-3.5">
              <PrescriptionSheet assignments={entry.assignments} />
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** When the plan in use began, and what was played since. The games in it are on the Prescribe tab. */
function LastChange({ entry, showActor, timeZone }: { entry: PrescriptionTimelineEntry; showActor: boolean; timeZone: string }) {
  const days = daysInUse(entry, timeZone);
  return (
    <div className="min-w-0">
      <h2 id="prescription-changes" className="text-[16px] font-semibold leading-6 text-shell-text">
        Changed {days === 0 ? 'today' : `${plural(days, 'day')} ago`}
      </h2>
      <p className="text-[13px] leading-5 text-shell-muted">
        {showActor ? '' : `By ${entry.actorLabel}. `}
        {entry.sessionCount && entry.lastSessionAt
          ? `Last practice ${formatDay(entry.lastSessionAt, timeZone)}.`
          : 'No practice since then.'}
      </p>
    </div>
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
  const showActor = new Set(entries.map(({ actorLabel }) => actorLabel)).size > 1;
  const matching = entries
    .map((entry) => ({ entry, changes: entry.changes.filter((change) => !game || change.moduleId === game) }))
    .filter(({ changes }) => changes.length > 0);
  const shown = showAll ? matching : matching.slice(0, FIRST_SHOWN);
  const months: { name: string; items: typeof shown }[] = [];
  for (const item of shown) {
    const name = formatMonth(item.entry.from, timeZone);
    if (months[months.length - 1]?.name === name) months[months.length - 1].items.push(item);
    else months.push({ name, items: [item] });
  }

  return (
    <section aria-labelledby="prescription-changes" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        {entries[0].to == null ? (
          <LastChange entry={entries[0]} showActor={showActor} timeZone={timeZone} />
        ) : (
          <h2 id="prescription-changes" className="text-[16px] font-semibold text-shell-text">
            Changes
          </h2>
        )}
        {games.length > 1 && entries.length > 1 ? (
          <select
            aria-label="Show changes for"
            value={game}
            onChange={(event) => setGame(event.target.value)}
            className="min-h-[40px] shrink-0 cursor-pointer rounded-[10px] border max-sm:w-[132px] border-shell-border bg-white px-3 text-[13px] font-semibold text-shell-text outline-none focus:border-brand focus:ring-2 focus:ring-brand-border"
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
      <div className="divide-y divide-shell-border overflow-hidden rounded-[13px] border border-shell-border bg-white">
        {months.map(({ name, items }) => (
          <div key={name}>
            <h3 className="border-b border-shell-border bg-shell-subtle px-4 py-2 text-[12px] font-semibold leading-4 text-shell-muted">
              {name}
            </h3>
            <ol className="divide-y divide-shell-border">
              {items.map(({ entry, changes }) => (
                <TimelineEntry
                  key={entry.id}
                  entry={entry}
                  changes={changes}
                  timeZone={timeZone}
                  filtered={Boolean(game)}
                  showActor={showActor}
                />
              ))}
            </ol>
          </div>
        ))}
      </div>
      {shown.length < matching.length ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="min-h-[40px] cursor-pointer rounded-full border border-shell-border bg-white px-4 text-[13px] font-semibold text-shell-text hover:bg-shell-subtle max-sm:w-full"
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
  // Asked again each time the tab opens, so a change just made on the Prescribe tab is included.
  const load = useLoad<PatientAssignmentsHistory>(open ? assignmentsHistoryPath(patientId) : null, {
    fallback: 'Could not load the prescription history.',
  });
  const data = load.data;

  const entries = useMemo(() => buildPrescriptionTimeline(data?.revisions ?? []), [data]);

  if (!open) return null;

  if (!data && !load.loading) {
    return (
      <div role="alert" className="rounded-[13px] border border-red-200 bg-red-50 p-[21px] text-[13px] text-red-800">
        <p>{load.error}</p>
        <button
          type="button"
          onClick={() => void load.reload()}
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
        <div className="h-[40px] w-[180px] rounded-[8px] bg-shell-hover" />
        <div className="h-[300px] rounded-[13px] bg-shell-hover" />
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

  return <Timeline entries={entries} timeZone={timeZone} />;
}
