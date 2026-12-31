'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Play } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  NO_ACTIVITIES_ASSIGNED_LABEL,
  NO_SESSION_SAVED_LABEL,
  TRUNCATED_HISTORY_NOTE,
  analyticsQueryRange,
  assignmentLevelName,
  formatReportSeconds,
  familyForModuleId,
  groupByGameFamily,
  groupFamilyItemsByModule,
  insightPresetRange,
  isTherapyFamilyId,
  isTherapyModuleId,
  resolvedTimeZone,
  GAME_CATALOG,
  type DoctorPrescriptionAnalytics,
  type FamilyGroup,
  type InsightPreset,
  type PatientPrescriptionPeriod,
  type PatientPrescriptionPractice,
  type PeriodActivity,
  type PrescriptionPeriod,
  type TherapyFamilyId,
} from '@candela/shared';
import { ChevronDownIcon } from '@/components/icons/VectorIcons';
import { Skeleton } from '@/components/common/Skeleton';
import { myPrescriptionPracticePath, prescriptionAnalyticsPath } from '@/lib/api';
import { useLoad } from '@/lib/use-load';

const CARD = 'rounded-[13px] border border-shell-border bg-white p-[21px] shadow-[0_12px_32px_-14px_rgba(15,23,42,0.35)] max-sm:p-4 max-sm:shadow-none';
const CHEVRON =
  'mt-[8px] size-4 shrink-0 text-shell-muted transition-transform duration-300 ease-out motion-reduce:transition-none';

function SkeletonBar({ className = '' }: { className?: string }) {
  return <Skeleton className={`rounded-[13px] ${className}`} />;
}

function ActivitiesHistorySkeleton() {
  return (
    <div className="space-y-[21px]" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading activities history</span>
      <div className="flex flex-wrap gap-[8px]">
        <SkeletonBar className="h-[37px] w-[110px]" />
        <SkeletonBar className="h-[37px] w-[96px]" />
        <SkeletonBar className="h-[37px] w-[110px]" />
        <SkeletonBar className="h-[37px] w-[120px]" />
        <SkeletonBar className="h-[37px] w-[88px]" />
      </div>
      {[0, 1, 2].map((index) => (
        <div key={index} className="overflow-hidden rounded-[13px] border border-shell-border">
          <div className="flex items-start gap-[13px] px-[13px] py-[13px]">
            <SkeletonBar className="mt-[6px] h-[34px] w-[5px] rounded-full" />
            <div className="min-w-0 flex-1 space-y-[8px]">
              <SkeletonBar className="h-[21px] w-[140px]" />
              <SkeletonBar className="h-[13px] w-[220px]" />
              <SkeletonBar className="h-[13px] w-[88px]" />
            </div>
            <SkeletonBar className="mt-[8px] size-4 rounded-full" />
          </div>
          {index === 0 ? (
            <div className="space-y-[13px] border-t border-shell-border p-[13px]">
              <SkeletonBar className="h-[13px] w-[120px]" />
              <div className="grid grid-cols-1 gap-[8px] sm:grid-cols-2">
                <SkeletonBar className="h-[89px] w-full" />
                <SkeletonBar className="h-[89px] w-full" />
              </div>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

type RangeChoice = InsightPreset | 'custom';
type DoctorPractice = DoctorPrescriptionAnalytics & { period?: PrescriptionPeriod };
type PatientPractice = PatientPrescriptionPractice & { period?: PatientPrescriptionPeriod };
type PatientActivity = PatientPrescriptionPractice['activities'][number];
type PatientModuleWithoutLevels = PatientPrescriptionPractice['modulesWithoutLevels'][number];
type FamilyFilter = 'all' | TherapyFamilyId | 'other';

function parseRangeChoice(raw: string | null): RangeChoice {
  if (raw === '7d' || raw === '30d' || raw === '90d' || raw === 'custom') return raw;
  return '30d';
}

function parseFamilyFilter(raw: string | null): FamilyFilter {
  if (!raw || raw === 'all') return 'all';
  if (raw === 'other') return 'other';
  if (isTherapyFamilyId(raw)) return raw;
  return 'all';
}

function isDayKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function moduleLabel(moduleId: string): string {
  return isTherapyModuleId(moduleId) ? GAME_CATALOG[moduleId].name : moduleId;
}

function formatWhen(iso: string | null, timeZone: string): string {
  if (!iso) return 'No date recorded';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'No date recorded';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone });
}

function performanceLine(activity: {
  performanceLabel: string | null;
  performanceValue: number | null;
  sessionCount: number;
}): string | null {
  if (activity.sessionCount === 0) return null;
  if (activity.performanceLabel == null || activity.performanceValue == null) return 'Performance not available';
  return `${activity.performanceLabel} ${activity.performanceValue}%`;
}

function filterFamilyGroups<T>(groups: FamilyGroup<T>[], filter: FamilyFilter): FamilyGroup<T>[] {
  if (filter === 'all') return groups;
  if (filter === 'other') return groups.filter((group) => group.familyId == null);
  return groups.filter((group) => group.familyId === filter);
}

function ActivityCard({
  activity,
  timeZone,
  showPerformance,
}: {
  activity: PeriodActivity | PatientActivity;
  timeZone: string;
  showPerformance: boolean;
}) {
  const periodActivity = 'daily' in activity ? (activity as PeriodActivity) : null;
  const performance = showPerformance && periodActivity ? performanceLine(periodActivity) : null;
  const reaction =
    showPerformance && periodActivity?.reactionLabel && periodActivity.reactionMeanSec != null
      ? `${periodActivity.reactionLabel} ${formatReportSeconds(periodActivity.reactionMeanSec)}`
      : null;
  const sessionLine =
    activity.availability === 'none_saved'
      ? NO_SESSION_SAVED_LABEL
      : showPerformance && periodActivity
        ? `${activity.sessionCount} saved · latest ${formatWhen(activity.lastRecordedAt, timeZone)}`
        : `${activity.sessionCount} saved`;

  return (
    <div className="rounded-[13px] border border-shell-border px-[13px] py-[13px]">
      <p className="text-[13px] font-semibold text-shell-text">{activity.levelName}</p>
      <p className="mt-[4px] text-[13px] text-shell-muted">{sessionLine}</p>
      {!showPerformance && activity.lastRecordedAt ? (
        <p className="mt-[4px] text-[13px] text-shell-muted">Latest {formatWhen(activity.lastRecordedAt, timeZone)}</p>
      ) : null}
      {performance ? <p className="mt-[4px] text-[13px] text-shell-muted">{performance}</p> : null}
      {reaction ? <p className="mt-[4px] text-[13px] text-shell-muted">{reaction}</p> : null}
      {periodActivity?.daily.map((day) => (
        <p key={day.date} className="mt-[4px] text-[13px] text-shell-muted">
          {day.date}: {day.sessionCount} saved
          {day.performance == null ? ' · Performance not available' : ` · ${day.performance}%`}
        </p>
      ))}
    </div>
  );
}

/** One level of a Spark's own plan, as a row. */
function LevelRow({ activity, timeZone }: { activity: PatientActivity; timeZone: string }) {
  const { sessionCount, lastRecordedAt } = activity;
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-shell-border py-2.5 text-[13px]">
      <p className="font-medium text-shell-text">{activity.levelName}</p>
      <p className="shrink-0 text-right tabular-nums text-shell-muted">
        {sessionCount === 0
          ? 'Not played yet'
          : `Played ${sessionCount === 1 ? 'once' : `${sessionCount} times`}${
              lastRecordedAt
                ? ` · ${new Date(lastRecordedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone })}`
                : ''
            }`}
      </p>
    </div>
  );
}

function levelsPlayed(items: readonly PatientActivity[]): string {
  const played = items.filter((item) => item.sessionCount > 0).length;
  return `${played} of ${items.length} ${items.length === 1 ? 'level' : 'levels'} played`;
}

function familyKey(group: FamilyGroup<unknown>): string {
  return group.familyId ?? 'other';
}

function FamilyBoard<T extends { moduleId: string; moduleName: string }>({
  groups,
  filter,
  onFilterChange,
  renderItem,
  emptyLabel,
  showAllFamilies = true,
  compactFamilyFilters = false,
  summary,
  playModule,
}: {
  groups: FamilyGroup<T>[];
  filter: FamilyFilter;
  onFilterChange: (next: FamilyFilter) => void;
  renderItem: (item: T) => ReactNode;
  emptyLabel?: string | null;
  showAllFamilies?: boolean;
  compactFamilyFilters?: boolean;
  /** The line under a family's name. Without it, the number of levels. */
  summary?: (items: readonly T[]) => string;
  /** What starts a game, for games that can be played from here. */
  playModule?: (moduleId: string) => (() => void) | undefined;
}) {
  const visible = filterFamilyGroups(groups, filter);
  const visibleKey = visible.map(familyKey).join('|');
  const [openKeys, setOpenKeys] = useState<string[]>([]);

  useEffect(() => {
    setOpenKeys([]);
  }, [filter, visibleKey]);

  function toggleFamily(key: string) {
    setOpenKeys((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]));
  }

  if (groups.length === 0) {
    return emptyLabel ? <p className="text-[13px] text-shell-muted">{emptyLabel}</p> : null;
  }

  return (
    <div className="space-y-[21px] max-sm:space-y-3">
      <div
        aria-label="Filter activities by family"
        className={compactFamilyFilters
          ? `${filter === 'all' ? 'max-sm:hidden' : ''} flex flex-nowrap gap-[8px] overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible`
          : 'flex flex-wrap gap-[8px]'}
      >
        {showAllFamilies ? (
          <button
            type="button"
            onClick={() => onFilterChange('all')}
            aria-pressed={filter === 'all'}
            className={`rounded-[13px] border px-[13px] py-[8px] text-[13px] font-semibold ${
              filter === 'all' ? 'border-gray-900 bg-gray-900 text-white' : 'border-shell-border bg-white text-shell-text'
            }`}
          >
            All families
          </button>
        ) : null}
        {groups.map((group) => {
          const id: FamilyFilter = group.familyId ?? 'other';
          const selected = filter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onFilterChange(selected && !showAllFamilies ? 'all' : id)}
              aria-pressed={selected}
              aria-label={selected && !showAllFamilies ? 'Show activities from all families' : `Show ${group.title} activities`}
              className={`rounded-[13px] border px-[13px] py-[8px] text-[13px] font-semibold ${
                selected ? 'border-gray-900 bg-gray-900 text-white' : 'border-shell-border bg-white text-shell-text'
              }`}
            >
              {group.title}
              <span className="ml-[8px] tabular-nums text-[11px] opacity-70">{group.items.length}</span>
            </button>
          );
        })}
      </div>
      {visible.length === 0 ? <p className="text-[13px] text-shell-muted">No activities in this family.</p> : null}

      {visible.map((group) => {
        const key = familyKey(group);
        const open = openKeys.includes(key);
        const modules = groupFamilyItemsByModule(group.items);
        const accent = group.bar ?? group.accent ?? '#9CA3AF';
        const panelId = `family-panel-${key}`;
        return (
          <section
            key={key}
            className="overflow-hidden rounded-[13px] border border-shell-border bg-white"
          >
            <h3 className="m-0">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => toggleFamily(key)}
                className="flex w-full cursor-pointer items-start gap-[13px] px-[13px] py-[13px] text-left hover:bg-shell-subtle"
              >
                <span className="mt-[6px] h-[34px] w-[5px] shrink-0 rounded-full" style={{ backgroundColor: accent }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold text-shell-text">{group.title}</span>
                  {group.body ? (
                    <span className="mt-[4px] block text-[13px] leading-[21px] font-normal text-shell-muted max-sm:hidden">{group.body}</span>
                  ) : null}
                  <span className="mt-[4px] block text-[13px] font-semibold tabular-nums text-shell-muted">
                    {summary?.(group.items) ?? `${group.items.length} ${group.items.length === 1 ? 'level' : 'levels'}`}
                  </span>
                </span>
                <ChevronDownIcon className={`${CHEVRON} ${open ? 'rotate-180' : 'rotate-0'}`} />
              </button>
            </h3>
            {open ? (
              <div id={panelId} className="space-y-[21px] border-t border-shell-border p-[13px]">
                {modules.map((module) => {
                  const play = playModule?.(module.moduleId);
                  return (
                    <div key={module.moduleId} className={playModule ? '' : 'space-y-[8px]'}>
                      <div className={`flex items-center justify-between gap-3 ${playModule ? 'pb-1' : ''}`}>
                        <p className={`font-semibold ${playModule ? 'text-[15px] text-shell-text' : 'text-[13px] text-shell-muted'}`}>
                          {module.moduleName}
                        </p>
                        {play ? (
                          <button
                            type="button"
                            onClick={play}
                            aria-label={`Play ${module.moduleName}`}
                            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold text-brand hover:bg-shell-hover"
                          >
                            <Play aria-hidden className="size-3.5" fill="currentColor" /> Play
                          </button>
                        ) : null}
                      </div>
                      <div className={playModule ? '' : 'grid grid-cols-1 gap-[8px] sm:grid-cols-2'}>{module.items.map(renderItem)}</div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function NoteFamilyBoard<T extends { moduleId: string }>({
  title,
  items,
  renderItem,
}: {
  title: string;
  items: readonly T[];
  renderItem: (item: T) => ReactNode;
}) {
  const groups = groupByGameFamily(items);
  const groupsKey = groups.map(familyKey).join('|');
  const [openKeys, setOpenKeys] = useState<string[]>([]);

  useEffect(() => {
    setOpenKeys([]);
  }, [groupsKey]);

  if (groups.length === 0) return null;

  return (
    <section className="space-y-[13px]">
      <h3 className="text-[13px] font-semibold text-shell-text">{title}</h3>
      {groups.map((group) => {
        const key = familyKey(group);
        const open = openKeys.includes(key);
        const panelId = `note-family-panel-${title}-${key}`.replace(/\s+/g, '-').toLowerCase();
        return (
          <div key={key} className="overflow-hidden rounded-[13px] border border-shell-border">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() =>
                setOpenKeys((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]))
              }
              className="flex w-full cursor-pointer items-center justify-between gap-[13px] px-[13px] py-[13px] text-left hover:bg-shell-subtle"
            >
              <span className="text-[13px] font-semibold text-shell-muted">
                {group.title}
                <span className="ml-[8px] tabular-nums text-shell-muted">{group.items.length}</span>
              </span>
              <ChevronDownIcon className={`size-4 shrink-0 text-shell-muted transition-transform duration-300 ease-out motion-reduce:transition-none ${open ? 'rotate-180' : 'rotate-0'}`} />
            </button>
            {open ? (
              <div id={panelId} className="space-y-[8px] border-t border-shell-border px-[13px] py-[13px]">
                {group.items.map(renderItem)}
              </div>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

export function PrescriptionPractice({
  audience,
  patientId,
  playModule,
}: {
  audience: 'patient' | 'doctor';
  patientId?: string;
  playModule?: (moduleId: string) => (() => void) | undefined;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const timeZone = useMemo(() => resolvedTimeZone(), []);
  const rangeParam = searchParams.get('range');
  const fromParam = searchParams.get('from');
  const toParam = searchParams.get('to');
  const familyParam = searchParams.get('family');

  const [choice, setChoice] = useState<RangeChoice>(() => parseRangeChoice(rangeParam));
  const [draftFrom, setDraftFrom] = useState(() => (fromParam && isDayKey(fromParam) ? fromParam : ''));
  const [draftTo, setDraftTo] = useState(() => (toParam && isDayKey(toParam) ? toParam : ''));
  const [appliedFrom, setAppliedFrom] = useState(() => (fromParam && isDayKey(fromParam) ? fromParam : ''));
  const [appliedTo, setAppliedTo] = useState(() => (toParam && isDayKey(toParam) ? toParam : ''));
  const [familyFilter, setFamilyFilter] = useState<FamilyFilter>(() => parseFamilyFilter(familyParam));
  const [doctorFamilyFilter, setDoctorFamilyFilter] = useState<FamilyFilter>(() => parseFamilyFilter(familyParam));
  const [previousFamilyFilter, setPreviousFamilyFilter] = useState<FamilyFilter>('all');

  const range = useMemo(() => {
    if (audience === 'patient') return null;
    if (choice === 'custom') {
      if (!isDayKey(appliedFrom) || !isDayKey(appliedTo)) return null;
      return appliedFrom <= appliedTo
        ? { from: appliedFrom, to: appliedTo }
        : { from: appliedTo, to: appliedFrom };
    }
    return insightPresetRange(choice, new Date().toISOString(), timeZone);
  }, [audience, choice, appliedFrom, appliedTo, timeZone]);

  const draftReady = isDayKey(draftFrom) && isDayKey(draftTo);

  function writeFilterParams(next: {
    range: RangeChoice;
    from?: string;
    to?: string;
    family: FamilyFilter;
  }) {
    const params = new URLSearchParams(searchParams.toString());
    if (audience === 'patient') params.set('page', 'plan');
    if (audience === 'patient') {
      params.delete('range');
      params.delete('from');
      params.delete('to');
    } else {
      params.set('range', next.range);
      if (next.range === 'custom' && next.from && next.to) {
        params.set('from', next.from);
        params.set('to', next.to);
      } else {
        params.delete('from');
        params.delete('to');
      }
    }
    if (next.family === 'all') params.delete('family');
    else params.set('family', next.family);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function selectRange(next: RangeChoice) {
    if (next === 'custom') {
      const preset = insightPresetRange(
        choice === 'custom' ? '30d' : choice,
        new Date().toISOString(),
        timeZone,
      );
      const from = appliedFrom || draftFrom || preset.from;
      const to = appliedTo || draftTo || preset.to;
      setDraftFrom(from);
      setDraftTo(to);
      setAppliedFrom(from);
      setAppliedTo(to);
      setChoice('custom');
      writeFilterParams({
        range: 'custom',
        from,
        to,
        family: audience === 'doctor' ? doctorFamilyFilter : familyFilter,
      });
      return;
    }
    setChoice(next);
    writeFilterParams({
      range: next,
      family: audience === 'doctor' ? doctorFamilyFilter : familyFilter,
    });
  }

  function applyCustomRange() {
    if (!draftReady) return;
    const from = draftFrom <= draftTo ? draftFrom : draftTo;
    const to = draftFrom <= draftTo ? draftTo : draftFrom;
    setDraftFrom(from);
    setDraftTo(to);
    setAppliedFrom(from);
    setAppliedTo(to);
    setChoice('custom');
    writeFilterParams({
      range: 'custom',
      from,
      to,
      family: audience === 'doctor' ? doctorFamilyFilter : familyFilter,
    });
  }

  function setActiveFamilyFilter(next: FamilyFilter) {
    if (audience === 'doctor') setDoctorFamilyFilter(next);
    else setFamilyFilter(next);
    writeFilterParams({
      range: choice,
      from: choice === 'custom' ? appliedFrom : undefined,
      to: choice === 'custom' ? appliedTo : undefined,
      family: next,
    });
  }

  useEffect(() => {
    const nextChoice = parseRangeChoice(rangeParam);
    const nextFrom = fromParam && isDayKey(fromParam) ? fromParam : '';
    const nextTo = toParam && isDayKey(toParam) ? toParam : '';
    const nextFamily = parseFamilyFilter(familyParam);
    setChoice(nextChoice);
    if (nextChoice === 'custom') {
      setDraftFrom(nextFrom);
      setDraftTo(nextTo);
      setAppliedFrom(nextFrom);
      setAppliedTo(nextTo);
    }
    setFamilyFilter(nextFamily);
    setDoctorFamilyFilter(nextFamily);
  }, [rangeParam, fromParam, toParam, familyParam]);

  const query = range ? { ...analyticsQueryRange(range.from, range.to, timeZone), timeZone } : undefined;
  const patientLoad = useLoad<PatientPractice>(audience === 'patient' ? myPrescriptionPracticePath(query) : null);
  const doctorLoad = useLoad<DoctorPractice>(
    audience === 'doctor' && patientId && range ? prescriptionAnalyticsPath(patientId, query) : null,
  );
  const patientPractice = patientLoad.data ?? null;
  const doctorAnalytics = doctorLoad.data ?? null;
  const load = audience === 'patient' ? patientLoad : doctorLoad;
  const loading = load.loading && (audience === 'patient' || Boolean(patientId && range));
  const error = load.data || loading ? '' : load.error;

  const period = doctorAnalytics?.period;
  const patientPeriod = patientPractice?.period;
  const current = period?.activities.filter((activity) => activity.status === 'current') ?? [];
  const previous = period?.activities.filter((activity) => activity.status === 'no_longer_prescribed') ?? [];
  const patientActivities = patientPractice?.activities ?? [];
  const patientModulesWithoutLevels = patientPractice?.modulesWithoutLevels ?? [];
  const patientGroups = useMemo(() => groupByGameFamily(patientActivities), [patientActivities]);
  const currentGroups = useMemo(() => groupByGameFamily(current), [current]);
  const previousGroups = useMemo(() => groupByGameFamily(previous), [previous]);
  const modulesWithoutLevelsGroups = useMemo(
    () =>
      groupByGameFamily([
        ...patientModulesWithoutLevels,
        ...(period?.modulesWithoutLevels ?? []),
      ] as Array<PatientModuleWithoutLevels | { moduleId: string; moduleName: string; label: string }>),
    [patientModulesWithoutLevels, period?.modulesWithoutLevels],
  );

  // The plan above already names the games, so an empty list would only look like a contradiction.
  if (patientPractice && patientActivities.length === 0 && patientModulesWithoutLevels.length === 0) return null;

  return (
    <section
      className={`${CARD} space-y-[13px] ${
        audience === 'patient' ? 'max-sm:!border-0 max-sm:!bg-transparent max-sm:!p-0' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-[13px]">
        <h2 className={`text-[21px] font-semibold text-shell-text ${audience === 'patient' ? 'max-sm:sr-only' : ''}`}>
          {audience === 'patient' ? 'Your levels' : 'Activities history'}
        </h2>
        {audience === 'doctor' ? <div className="flex flex-wrap gap-[8px]">
          {(
            [
              ['7d', '7 days'],
              ['30d', '30 days'],
              ['90d', '90 days'],
              ['custom', 'Custom'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => selectRange(id)}
              className={`rounded-[13px] border px-[13px] py-[8px] text-[13px] font-semibold ${
                choice === id ? 'border-brand bg-brand text-white' : 'border-shell-border bg-white text-shell-text'
              }`}
            >
              {label}
            </button>
          ))}
        </div> : null}
      </div>
      {audience === 'doctor' && choice === 'custom' ? (
        <div className="flex flex-wrap items-end gap-[13px]">
          <label className="flex flex-col gap-[8px] text-[13px] font-semibold text-shell-muted">
            From
            <input
              type="date"
              value={draftFrom}
              onChange={(event) => setDraftFrom(event.target.value)}
              className="rounded-[13px] border border-shell-border px-[13px] py-[8px] text-shell-text"
            />
          </label>
          <label className="flex flex-col gap-[8px] text-[13px] font-semibold text-shell-muted">
            To
            <input
              type="date"
              value={draftTo}
              onChange={(event) => setDraftTo(event.target.value)}
              className="rounded-[13px] border border-shell-border px-[13px] py-[8px] text-shell-text"
            />
          </label>
          <button
            type="button"
            onClick={applyCustomRange}
            disabled={!draftReady}
            className="rounded-[13px] border border-brand bg-brand px-[13px] py-[8px] text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:border-shell-border disabled:bg-shell-hover disabled:text-shell-muted"
          >
            Apply
          </button>
        </div>
      ) : null}
      {loading ? <ActivitiesHistorySkeleton /> : null}
      {error ? <p className="text-[13px] text-red-600">{error}</p> : null}

      {patientPractice ? (
        <div className="space-y-[21px]">
          {patientPractice.emptyLabel ? (
            <p className="text-[13px] leading-[21px] text-shell-muted">{patientPractice.emptyLabel}</p>
          ) : null}
          {modulesWithoutLevelsGroups.length > 0 ? (
            <NoteFamilyBoard
              title="Games without set levels"
              items={patientModulesWithoutLevels}
              renderItem={(module) => (
                <p key={module.moduleId} className="text-[13px] leading-[21px] text-shell-muted">
                  {module.moduleName}: {module.label}
                </p>
              )}
            />
          ) : null}
          <FamilyBoard
            groups={patientGroups}
            filter={familyFilter}
            onFilterChange={setActiveFamilyFilter}
            showAllFamilies={false}
            compactFamilyFilters
            emptyLabel={
              patientActivities.length === 0 && !patientPractice.emptyLabel
                ? NO_ACTIVITIES_ASSIGNED_LABEL
                : null
            }
            renderItem={(activity) => (
              <LevelRow key={`${activity.moduleId}-${activity.levelId}`} activity={activity} timeZone={timeZone} />
            )}
            summary={levelsPlayed}
            playModule={playModule}
          />
          {patientPeriod?.truncated ? (
            <p className="text-[13px] leading-[21px] text-shell-muted">{TRUNCATED_HISTORY_NOTE}</p>
          ) : null}
        </div>
      ) : null}

      {period ? (
        <div className="space-y-[21px]">
          {period.modulesWithoutLevels.length > 0 ? (
            <NoteFamilyBoard
              title="Modules without specific levels"
              items={period.modulesWithoutLevels}
              renderItem={(module) => (
                <p key={module.moduleId} className="text-[13px] leading-[21px] text-shell-muted">
                  {module.moduleName}: {module.label}
                </p>
              )}
            />
          ) : null}

          <div className="space-y-[13px]">
            <h3 className="text-[13px] font-semibold text-shell-text">Current assignment</h3>
            <FamilyBoard
              groups={currentGroups}
              filter={doctorFamilyFilter}
              onFilterChange={setActiveFamilyFilter}
              emptyLabel={NO_ACTIVITIES_ASSIGNED_LABEL}
              renderItem={(activity) => (
                <ActivityCard
                  key={`${activity.moduleId}-${activity.levelId}`}
                  activity={activity}
                  timeZone={timeZone}
                  showPerformance
                />
              )}
            />
          </div>

          {previous.length > 0 ? (
            <div className="space-y-[13px]">
              <h3 className="text-[13px] font-semibold text-shell-text">No longer prescribed</h3>
              <FamilyBoard
                groups={previousGroups}
                filter={previousFamilyFilter}
                onFilterChange={setPreviousFamilyFilter}
                renderItem={(activity) => (
                  <ActivityCard
                    key={`${activity.moduleId}-${activity.levelId}`}
                    activity={activity}
                    timeZone={timeZone}
                    showPerformance
                  />
                )}
              />
            </div>
          ) : null}

          {period.earlierScoringNote ? (
            <p className="text-[13px] leading-[21px] text-shell-text">{period.earlierScoringNote}</p>
          ) : null}
          {period.truncated ? (
            <p className="text-[13px] leading-[21px] text-shell-muted">{TRUNCATED_HISTORY_NOTE}</p>
          ) : null}

          <section className="space-y-[8px]">
            <h3 className="text-[13px] font-semibold text-shell-text">Assignment history</h3>
            {doctorAnalytics?.revisions.length === 0 ? (
              <p className="text-[13px] text-shell-muted">No assignment history</p>
            ) : null}
            {doctorAnalytics?.revisions.map((revision) => (
              <div key={revision.id} className="text-[13px] leading-[21px] text-shell-muted">
                <p>
                  {formatWhen(revision.effectiveFrom, timeZone)}
                  {revision.effectiveTo ? ` to ${formatWhen(revision.effectiveTo, timeZone)}` : ' onward'} ·{' '}
                  {revision.actorLabel}
                </p>
                <p>
                  {revision.assignments.length === 0
                    ? NO_ACTIVITIES_ASSIGNED_LABEL
                    : revision.assignments
                        .map((assignment) => {
                          const familyTitle = familyForModuleId(assignment.moduleId)?.title ?? 'Other';
                          return assignment.levels.length === 0
                            ? `${familyTitle} · ${moduleLabel(assignment.moduleId)}: no specific levels assigned`
                            : `${familyTitle} · ${moduleLabel(assignment.moduleId)}: ${assignment.levels
                                .map((levelId) => assignmentLevelName(assignment.moduleId, levelId))
                                .join(', ')}`;
                        })
                        .join(' · ')}
                </p>
              </div>
            ))}
          </section>

          {period.recordedButNotAssigned.length > 0 ? (
            <NoteFamilyBoard
              title="Recorded but not assigned"
              items={period.recordedButNotAssigned.map((session) => ({
                ...session,
                moduleId: session.gameId,
                moduleName: moduleLabel(session.gameId),
              }))}
              renderItem={(session) => (
                <p key={session.id} className="text-[13px] leading-[21px] text-shell-muted">
                  {session.levelName} · {formatWhen(session.recordedAt, timeZone)} · {session.label}
                  {session.note ? ` ${session.note}` : ''}
                </p>
              )}
            />
          ) : null}

          {period.unattributed.length > 0 ? (
            <NoteFamilyBoard
              title="Sessions not linked to an assignment"
              items={period.unattributed.map((session) => ({
                ...session,
                moduleId: session.gameId,
                moduleName: moduleLabel(session.gameId),
              }))}
              renderItem={(session) => (
                <p key={session.id} className="text-[13px] leading-[21px] text-shell-muted">
                  {session.levelName} · {formatWhen(session.recordedAt, timeZone)} · {session.label}
                </p>
              )}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
