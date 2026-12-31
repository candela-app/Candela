'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { RotatoryWheelGame } from '@/components/rotatoryModule/RotatoryWheelGame';
import { SortingGame } from '@/components/sortingModule/SortingGame';
import { BeeTracingGame } from '@/components/beeTrackingModule/BeeTracingGame';
import { PursuitGame } from '@/components/pursuitModule/PursuitGame';
import { MobileTargetGame } from '@/components/mobileTargetModule/MobileTargetGame';
import { GeoboardGame } from '@/components/geoboardModule/GeoboardGame';
// Letter version, switched off. PeripheralBlinkGame takes its place. The file is kept for later use.
// import { PeripheralViewGame } from '@/components/peripheralViewModule/PeripheralViewGame';
import { PeripheralBlinkGame } from '@/components/peripheralViewModule/PeripheralBlinkGame';
import { NumberSearchGame } from '@/components/numberSearchModule/NumberSearchGame';
import { PatternMatchGame } from '@/components/patternMatchModule/PatternMatchGame';
import { LocationMemoryGame } from '@/components/locationMemoryModule/LocationMemoryGame';
import { DirectionSenseGame } from '@/components/directionSenseModule/DirectionSenseGame';
import { GazeHoldGame } from '@/components/lookPursuitModule/GazeHoldGame';
import { FamiliarFacesGame } from '@/components/familiarFacesModule/FamiliarFacesGame';
import {
  ArrowRightIcon,
  ChevronDownIcon,
} from '@/components/icons/VectorIcons';
import {
  GameMode,
  AlphabetVariant,
  SortingVariant,
  GeoboardBoardId,
  GEOBOARD_BOARDS,
  GEOBOARD_BOARD_IDS,
  requestFullScreenSafe,
  UI_MODULE_TO_CATALOG,
  CATALOG_TO_UI_MODULE,
  MODULE_LEVELS,
  resolveAllowedModuleIds,
  GAME_FAMILIES,
  PEDIATRIC_GAME_FAMILIES,
  levelsForTherapyModule,
  getGameFamily,
  familyForModuleId,
  isTherapyFamilyId,
  resolveBeePathType,
  resolvePursuitPattern,
  resolveLookPursuitPattern,
  resolveFamiliarFacesLevelId,
  resolveBlinkField,
  latestPeripheralStyleOnly,
  directionSensePrescribedAllows,
  normalizeDirectionSenseLevelId,
  buildLevelAnalytics,
  levelCardLines,
  calendarDayKey,
  gamesForToday,
  singleGameChartPerformance,
  TRUNCATED_HISTORY_NOTE,
  resolvedTimeZone,
  type PursuitMovementPattern,
  type BlinkField,
  type TherapyModuleId,
  type SavedPracticeSummary,
  type StoredGameSession,
} from '@candela/shared';
import { practiceSummaryPath, sessionOverviewPath, type SessionOverviewResponse, type StoredGameSessionRecord } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useAuth } from '@/lib/auth-context';
import { SessionAnalyticsPanel } from '@/components/shared/SessionAnalyticsPanel';
import { SessionTimeline } from '@/components/shared/SessionTimeline';
import { DoctorPatientAnalytics } from '@/components/doctor/DoctorPatientAnalytics';
import { EditPatientNameModal } from '@/components/common/EditPatientNameModal';
import { PatientAccountCard } from '@/components/profile/PatientAccountCard';
import { PatientSettings } from '@/components/patient/PatientSettings';
import { RecordAccessList } from '@/components/profile/RecordAccessList';
import { Achievements } from '@/components/patient/Achievements';
import { FamilyPhotos } from '@/components/patient/FamilyPhotos';
import { HelpPage } from '@/components/patient/HelpPage';
import { HospitalRecords } from '@/components/patient/HospitalRecords';
import { MyPlan, type PlanPageGame } from '@/components/patient/MyPlan';
import { MyDoctor } from '@/components/patient/MyDoctor';
import { PatientAnnouncementsPage } from '@/components/patient/PatientAnnouncementsPage';
import { CatalogCue } from '@/components/shared/CatalogCue';
import { PatientHome, milestoneTotals } from '@/components/patient/PatientHome';
import { PatientShell, type PatientAnnouncements } from '@/components/patient/PatientShell';
import { PracticeCalendar } from '@/components/patient/PracticeCalendar';
import { SubscriptionPage } from '@/components/patient/SubscriptionPage';
import { PATIENT_PAGES, readPatientPage, type PatientPage } from '@/components/patient/sections';
import { MODULE_CARDS } from '@/lib/shell';

const VARIANT_TILE =
  'min-h-[140px] w-full rounded-2xl bg-white text-center flex flex-col justify-center items-center gap-2 p-4 border border-shell-border shadow-[0_12px_32px_-14px_rgba(15,23,42,0.35)] hover:border-shell-strong cursor-pointer max-sm:min-h-0 max-sm:flex-row max-sm:gap-4 max-sm:shadow-none';

const EMPTY_LEVELS =
  'col-span-full bg-white rounded-2xl border border-shell-border shadow-[0_12px_32px_-14px_rgba(15,23,42,0.35)] p-10 text-center w-full';


type ActiveView = 'module' | 'family' | 'game' | PatientPage | 'play_rotatory' | 'play_sorting' | 'play_bee_tracing' | 'play_pursuit' | 'play_mobile_target' | 'play_geoboard' | 'play_peripheral_view' | 'play_number_search' | 'play_pattern_match' | 'play_location_memory' | 'play_direction_sense' | 'play_computer_vision' | 'play_familiar_faces';

const DASHBOARD_SHADOW = 'shadow-[0_12px_32px_-14px_rgba(15,23,42,0.35)] max-sm:shadow-none';

function OpenArrow() {
  const timing = React.useRef({
    delay: Math.random() * 1.8,
    duration: 2.2 + Math.random() * 0.8,
  });

  return (
    <ArrowRightIcon
      className="open-hint size-3.5"
      style={{
        animation: `open-hint ${timing.current.duration}s cubic-bezier(0.22, 1, 0.36, 1) ${timing.current.delay}s infinite`,
      }}
    />
  );
}

function formatSessionDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0s';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins < 60) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const hours = (seconds / 3600).toFixed(1);
  return `${hours}h`;
}

function formatSessionDate(dateStr: string): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    return isNaN(d.getTime())
      ? '—'
      : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return '—';
  }
}

function sessionDayKey(dateStr: string): string {
  try {
    return calendarDayKey(dateStr, resolvedTimeZone());
  } catch {
    return 'unknown';
  }
}

type HistoryMonth = { year: number; month: number };

function currentHistoryMonth(): HistoryMonth {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function todayHistoryDay(): string {
  return historyDayKey(currentHistoryMonth(), new Date().getDate());
}

function monthPrefix(cursor: HistoryMonth): string {
  return `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`;
}

function daysInHistoryMonth(cursor: HistoryMonth): number {
  return new Date(cursor.year, cursor.month + 1, 0).getDate();
}

function historyDayKey(cursor: HistoryMonth, day: number): string {
  return `${monthPrefix(cursor)}-${String(day).padStart(2, '0')}`;
}

const HISTORY_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function historyYearOptions(rows: StoredGameSessionRecord[], selectedYear?: number): number[] {
  const years = new Set<number>([new Date().getFullYear()]);
  if (selectedYear) years.add(selectedYear);
  for (const row of rows) {
    const day = sessionDayKey(row.recordedAt);
    if (day === 'unknown') continue;
    years.add(Number(day.slice(0, 4)));
  }
  return Array.from(years).sort((a, b) => a - b);
}

function weekdayLabel(cursor: HistoryMonth, day: number): string {
  return new Date(cursor.year, cursor.month, day).toLocaleDateString('en-GB', { weekday: 'short' });
}

function latestHistoryDay(
  rows: StoredGameSessionRecord[],
  gameId: string,
  levelId: string,
  prefix?: string,
): string {
  let latest = '';
  for (const row of rows) {
    if (gameId && row.gameId !== gameId) continue;
    if (levelId && (row.levelId ?? '') !== levelId) continue;
    const day = sessionDayKey(row.recordedAt);
    if (day === 'unknown') continue;
    if (prefix && !day.startsWith(prefix)) continue;
    if (day > latest) latest = day;
  }
  return latest;
}

function monthFromDayKey(dayKey: string): HistoryMonth {
  const [year, month] = dayKey.split('-').map(Number);
  return { year, month: (month || 1) - 1 };
}

function formatSelectedHistoryDay(dayKey: string): string {
  if (!dayKey || dayKey === 'unknown') return '';
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
  });
}

function historyPlayCounts(
  rows: StoredGameSessionRecord[],
  gameId: string,
  levelId: string,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (gameId && row.gameId !== gameId) continue;
    if (levelId && (row.levelId ?? '') !== levelId) continue;
    const day = sessionDayKey(row.recordedAt);
    if (day === 'unknown') continue;
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return counts;
}

function HistoryMenu({
  label,
  value,
  options,
  align = 'left',
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  align?: 'left' | 'right';
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value)?.label ?? value;

  React.useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative min-w-0">
      <p className="mb-[8px] text-[13px] font-semibold text-shell-muted">{label}</p>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((current) => !current)}
        className={`flex items-center gap-[8px] rounded-[13px] border border-shell-border bg-white px-[11px] py-[10px] text-[16px] sm:px-[13px] sm:py-[13px] sm:text-[21px] font-semibold leading-none text-shell-text ${DASHBOARD_SHADOW}`}
      >
        <span>{selected}</span>
        <ChevronDownIcon className={`size-[13px] text-shell-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label={label}
          className={`absolute z-20 mt-[8px] max-h-[233px] min-w-full overflow-y-auto rounded-[13px] border border-shell-border bg-white p-[8px] ${DASHBOARD_SHADOW} ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {options.map((option) => {
            const active = option.value === value;
            return (
              <li key={option.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={`flex w-full whitespace-nowrap rounded-[8px] px-[13px] py-[13px] text-left text-[13px] font-semibold ${
                    active ? 'bg-gray-900 text-white' : 'text-shell-text hover:bg-shell-hover'
                  }`}
                >
                  {option.label}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function asStored(rows: StoredGameSessionRecord[]): StoredGameSession[] {
  return rows.map((row) => ({
    ...row,
    gameId: row.gameId as TherapyModuleId,
    levelId: row.levelId ?? null,
    deviceTier: row.deviceTier ?? null,
  }));
}

function RecentWindowNote({ show }: { show: boolean }) {
  if (!show) return null;
  return <p className="text-[13px] leading-[21px] text-shell-text">{TRUNCATED_HISTORY_NOTE}</p>;
}

function DashboardKpiCards({
  sessionCount,
  performance,
  lastPlayed,
  durationSec,
}: {
  sessionCount: number;
  performance?: { label: string; value: number | null } | null;
  lastPlayed: string;
  durationSec: number;
}) {
  const cards = [
    { label: 'Sessions', value: String(sessionCount), hint: sessionCount === 1 ? '1 finished play' : `${sessionCount} finished plays` },
    ...(performance
      ? [{
          label: performance.label,
          value: performance.value != null ? `${performance.value}%` : '—',
          hint: performance.value != null ? 'Saved sessions' : 'No plays yet',
        }]
      : []),
    { label: 'Last played', value: lastPlayed, hint: sessionCount ? 'Most recent session' : 'Not played yet' },
    { label: 'Time spent', value: formatSessionDuration(durationSec), hint: durationSec > 0 ? 'Total training time' : '0 minutes recorded' },
  ];
  return (
    <div className="grid grid-cols-1 gap-[13px] max-sm:grid-cols-2 max-sm:rounded-[13px] max-sm:border max-sm:border-shell-border max-sm:bg-white max-sm:p-4 md:grid-cols-2">
      {cards.map((card, index) => (
        <div key={card.label} className={`flex items-center justify-between gap-[13px] rounded-[13px] border border-shell-border bg-white p-[21px] ${DASHBOARD_SHADOW} max-sm:flex-col max-sm:items-start max-sm:gap-0 max-sm:border-0 max-sm:p-0`}>
          <div className="min-w-0">
            <p className="text-[13px] leading-[21px] text-shell-text max-sm:text-shell-muted">
              <span className="kpi-draw" style={{ '--kpi-delay': `${index * 180}ms` } as React.CSSProperties}>{card.label}</span>
            </p>
            <p className="mt-[8px] text-[13px] leading-[21px] text-shell-muted max-sm:hidden">{card.hint}</p>
          </div>
          <p className="shrink-0 text-[34px] font-semibold leading-none tabular-nums whitespace-nowrap text-shell-text max-sm:text-[18px] max-sm:leading-[26px]">{card.value}</p>
        </div>
      ))}
    </div>
  );
}

const NO_SESSIONS: StoredGameSessionRecord[] = [];

function MainContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, loading: authLoading, logout } = useAuth();
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [catalog, setCatalog] = useState<'normal' | 'pediatric'>('normal');
  const isSpark = session?.user?.role === 'patient';
  const sessionsLoad = useLoad<SessionOverviewResponse>(isSpark ? sessionOverviewPath() : null);
  const summaryLoad = useLoad<SavedPracticeSummary>(isSpark ? practiceSummaryPath() : null);
  const sessions = sessionsLoad.data?.sessions ?? NO_SESSIONS;
  const sessionsTruncated = sessionsLoad.data?.truncated ?? false;
  const practiceSummary = summaryLoad.data ?? null;
  // Stays true, so loading again after a game never empties the screen.
  const [sessionsReady, setSessionsReady] = useState(false);
  const firstLoadDone = isSpark && !sessionsLoad.loading && !summaryLoad.loading;
  if (firstLoadDone && !sessionsReady) setSessionsReady(true);
  const [historyMonth, setHistoryMonth] = useState<HistoryMonth>(currentHistoryMonth);
  const [historyDay, setHistoryDay] = useState(todayHistoryDay);
  const historyDayStripRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if ((searchParams.get('welcome') === '1' || session?.isNewUser) && session?.user?.role === 'patient') {
      setShowWelcomeModal(true);
    }
  }, [searchParams, session?.isNewUser, session?.user?.role]);

  const allowedModuleIds = new Set(resolveAllowedModuleIds(session));
  const canPlayUiModule = (uiId: string) => {
    const catalogId = UI_MODULE_TO_CATALOG[uiId];
    return Boolean(catalogId && allowedModuleIds.has(catalogId));
  };

  const isLevelAllowed = (uiId: string, levelId: string | number) => {
    if (!session || session.user.role !== 'patient') {
      return true;
    }
    if (!session.patient?.doctorId) {
      return true;
    }
    const catalogId = UI_MODULE_TO_CATALOG[uiId];
    if (!catalogId) {
      return false;
    }
    if (!allowedModuleIds.has(catalogId)) {
      return false;
    }
    const prescribedLevels = session.patient?.prescribedLevels?.[catalogId];
    if (prescribedLevels === undefined) {
      return true;
    }
    if (catalogId === 'bee_tracing') {
      const known = MODULE_LEVELS.bee_tracing.map((level) => level.id);
      const hasNewLevels = prescribedLevels.some((id) => known.includes(id));
      if (!hasNewLevels) return true;
    }
    if (catalogId === 'pursuit') {
      const known = MODULE_LEVELS.pursuit.map((level) => level.id);
      const hasNewLevels = prescribedLevels.some((id) => known.includes(id));
      if (!hasNewLevels) return true;
    }
    if (catalogId === 'computer_vision') {
      const known = MODULE_LEVELS.computer_vision.map((level) => level.id);
      const hasNewLevels = prescribedLevels.some((id) => known.includes(id));
      if (!hasNewLevels) return true;
    }
    if (catalogId === 'geoboard' && String(levelId) === '6') return true;
    if (catalogId === 'computer_vision' && String(levelId) === 'stationary') return true;
    if (catalogId === 'direction_sense') {
      return directionSensePrescribedAllows(String(levelId), prescribedLevels);
    }
    return prescribedLevels.includes(String(levelId));
  };

  const [view, setView] = useState<ActiveView>('module');
  const [selectedTherapy, setSelectedTherapy] = useState<string | null>(null);
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [selectedFamily, setSelectedFamily] = useState<string | null>(null);

  const [rotatoryConfig, setRotatoryConfig] = useState<{ mode: GameMode; variant: AlphabetVariant }>({
    mode: 'alphabets',
    variant: 'uppercase',
  });
  const [mobileTargetConfig, setMobileTargetConfig] = useState<{ mode: GameMode; variant: AlphabetVariant }>({
    mode: 'alphabets',
    variant: 'uppercase',
  });
  const [sortingVariant, setSortingVariant] = useState<SortingVariant>('uppercase');
  const [beePathType, setBeePathType] = useState<string>('straight');
  const [pursuitPattern, setPursuitPattern] = useState<PursuitMovementPattern>('linear_bounce');
  const [geoboardBoardId, setGeoboardBoardId] = useState<GeoboardBoardId>(1);
  const [peripheralField, setPeripheralField] = useState<BlinkField>('both');
  const [patternMatchLevelId, setPatternMatchLevelId] = useState<string>('standard');
  const [locationMemoryLevelId, setLocationMemoryLevelId] = useState<string>('standard');
  const [directionSenseLevelId, setDirectionSenseLevelId] = useState<string>('face');
  const [computerVisionPattern, setComputerVisionPattern] = useState<PursuitMovementPattern>('stationary');
  const [familiarFacesLevelId, setFamiliarFacesLevelId] = useState('name_it');

  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const scrollPositionsRef = React.useRef<Record<string, number>>({});
  const currentViewKey = `${view}:${selectedFamily || ''}:${selectedModule || ''}`;

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    scrollPositionsRef.current[currentViewKey] = e.currentTarget.scrollTop;
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const targetScroll = scrollPositionsRef.current[currentViewKey] ?? 0;
    // Restore scroll position after DOM renders
    requestAnimationFrame(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = targetScroll;
      }
    });
  }, [currentViewKey]);

  // Sync state from URL Query Params
  useEffect(() => {
    const pageParam = readPatientPage(searchParams.get('page'));
    const familyParam = searchParams.get('family');
    const moduleParam = searchParams.get('module');
    const gameParam = searchParams.get('game');
    const modeParam = searchParams.get('mode') as GameMode | null;
    const variantParam = searchParams.get('variant') as AlphabetVariant | SortingVariant | null;
    const boardParam = searchParams.get('board');

    if (gameParam === 'rotatory' || (moduleParam === 'wheel' && modeParam)) {
      setRotatoryConfig({
        mode: modeParam || 'alphabets',
        variant: (variantParam as AlphabetVariant) || 'uppercase',
      });
      setSelectedTherapy('vision');
      setSelectedModule('wheel');
      setSelectedFamily(familyParam || 'spin_field');
      setView('play_rotatory');
    } else if (gameParam === 'sorting' || (moduleParam === 'sorting' && variantParam)) {
      setSortingVariant((variantParam as SortingVariant) || 'uppercase');
      setSelectedTherapy('vision');
      setSelectedModule('sorting');
      setSelectedFamily(familyParam || 'spin_field');
      setView('play_sorting');
    } else if (gameParam === 'bee_tracing') {
      setBeePathType(resolveBeePathType(variantParam));
      setSelectedTherapy('vision');
      setSelectedModule('tracing');
      setSelectedFamily(familyParam || 'trace_build');
      setView('play_bee_tracing');
    } else if (gameParam === 'pursuit') {
      if (variantParam) {
        setPursuitPattern(resolvePursuitPattern(variantParam));
        setSelectedTherapy('vision');
        setSelectedModule('pursuit');
        setSelectedFamily(familyParam || 'tap_timing');
        setView('play_pursuit');
      } else {
        setSelectedTherapy('vision');
        setSelectedModule('pursuit');
        setSelectedFamily(familyParam || 'tap_timing');
        setView('game');
      }
    } else if (gameParam === 'geoboard') {
      const parsed = Number(boardParam);
      const resolved = (GEOBOARD_BOARD_IDS as number[]).includes(parsed)
        ? (parsed as GeoboardBoardId)
        : 1;
      setGeoboardBoardId(resolved);
      setSelectedTherapy('vision');
      setSelectedModule('geoboard');
      setSelectedFamily(familyParam || 'trace_build');
      setView('play_geoboard');
    } else if (gameParam === 'peripheral_view' || gameParam === 'peripheral') {
      setPeripheralField(resolveBlinkField(variantParam));
      setSelectedTherapy('vision');
      setSelectedModule('peripheral');
      setSelectedFamily(familyParam || 'look_jumps');
      setView('play_peripheral_view');
    } else if (gameParam === 'number_search') {
      setSelectedTherapy('vision');
      setSelectedModule('number_search');
      setSelectedFamily(familyParam || 'look_jumps');
      setView('play_number_search');
    } else if (gameParam === 'pattern_match') {
      const pmLevel = searchParams.get('variant');
      setPatternMatchLevelId(pmLevel === 'compound' ? 'compound' : 'standard');
      setSelectedTherapy('vision');
      setSelectedModule('pattern_match');
      setSelectedFamily(familyParam || 'glimpse_hold');
      setView('play_pattern_match');
    } else if (gameParam === 'location_memory') {
      const lmLevel = searchParams.get('variant');
      setLocationMemoryLevelId(
        lmLevel === 'practice' ? 'practice' : lmLevel === 'match' ? 'match' : 'standard',
      );
      setSelectedTherapy('vision');
      setSelectedModule('location_memory');
      setSelectedFamily(familyParam || 'glimpse_hold');
      setView('play_location_memory');
    } else if (gameParam === 'direction_sense') {
      const dsLevel = searchParams.get('variant');
      setDirectionSenseLevelId(normalizeDirectionSenseLevelId(dsLevel));
      setSelectedTherapy('vision');
      setSelectedModule('direction_sense');
      setSelectedFamily(familyParam || 'glimpse_hold');
      setView('play_direction_sense');
    } else if (gameParam === 'computer_vision') {
      if (variantParam) {
        setComputerVisionPattern(resolveLookPursuitPattern(variantParam));
        setSelectedTherapy('vision');
        setSelectedModule('computer_vision');
        setSelectedFamily(familyParam || 'tap_timing');
        setView('play_computer_vision');
      } else {
        setSelectedTherapy('vision');
        setSelectedModule('computer_vision');
        setSelectedFamily(familyParam || 'tap_timing');
        setView('game');
      }
    } else if (gameParam === 'familiar_faces') {
      setFamiliarFacesLevelId(resolveFamiliarFacesLevelId(searchParams.get('variant')));
      setSelectedTherapy('vision');
      setSelectedModule('familiar_faces');
      setSelectedFamily(familyParam || 'glimpse_hold');
      setView('play_familiar_faces');
    } else if (gameParam === 'mobile_target' || (moduleParam === 'mobile_target' && modeParam)) {
      setMobileTargetConfig({
        mode: modeParam || 'alphabets',
        variant: (variantParam as AlphabetVariant) || 'uppercase',
      });
      setSelectedTherapy('vision');
      setSelectedModule('mobile_target');
      setSelectedFamily(familyParam || 'tap_timing');
      setView('play_mobile_target');
    } else if (moduleParam) {
      const catalogId = UI_MODULE_TO_CATALOG[moduleParam];
      setSelectedTherapy('vision');
      setSelectedModule(moduleParam);
      setSelectedFamily(familyParam || familyForModuleId(catalogId ?? '')?.id || null);
      setView('game');
    } else if (pageParam) {
      setSelectedTherapy('vision');
      setSelectedModule(null);
      setSelectedFamily(null);
      setView(pageParam);
    } else if (familyParam && isTherapyFamilyId(familyParam)) {
      setSelectedTherapy('vision');
      setSelectedFamily(familyParam);
      setSelectedModule(null);
      setView('family');
    } else {
      setSelectedTherapy('vision');
      setSelectedModule(null);
      setSelectedFamily(null);
      setView('module');
    }
  }, [searchParams]);

  const dayParam = searchParams.get('day');
  useEffect(() => {
    if (view !== 'history') return;
    const day = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : todayHistoryDay();
    setHistoryMonth(monthFromDayKey(day));
    setHistoryDay(day);
  }, [view, dayParam]);

  useEffect(() => {
    if (view !== 'history') return;
    const frame = window.requestAnimationFrame(() => {
      const strip = historyDayStripRef.current;
      const selected = strip?.querySelector<HTMLElement>(`[data-history-day="${historyDay}"]`);
      if (!strip || !selected) return;
      const stripRect = strip.getBoundingClientRect();
      const selectedRect = selected.getBoundingClientRect();
      strip.scrollTo({
        left: strip.scrollLeft + selectedRect.left - stripRect.left - (strip.clientWidth - selected.clientWidth) / 2,
        behavior: 'auto',
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [view, historyDay, historyMonth, sessionsReady]);

  useEffect(() => {
    if (authLoading) {
      return;
    }
    if (!session) {
      router.replace('/');
      return;
    }
    if (session.user.role === 'admin') {
      router.replace('/admin');
      return;
    }
    if (session.user.role === 'doctor') {
      router.replace('/doctor');
    }
  }, [authLoading, session, router]);

  const updateQueryParams = (params: Record<string, string | null>) => {
    const newParams = new URLSearchParams(searchParams.toString());
    for (const key of ['progress', 'day', 'open']) {
      if (!Object.prototype.hasOwnProperty.call(params, key)) newParams.delete(key);
    }
    Object.entries(params).forEach(([key, value]) => {
      if (value === null) {
        newParams.delete(key);
      } else {
        newParams.set(key, value);
      }
    });
    const queryString = newParams.toString();
    router.push(queryString ? `/dashboard?${queryString}` : '/dashboard', { scroll: false });
  };

  const familyQueryFor = (uiId: string) =>
    selectedFamily || familyForModuleId(UI_MODULE_TO_CATALOG[uiId] ?? '')?.id || null;

  const openPage = (page: PatientPage | 'home', day: string | null = null) => {
    updateQueryParams({
      page: page === 'home' ? null : page,
      day,
      therapy: 'vision',
      family: null,
      module: null,
      game: null,
      mode: null,
      variant: null,
      board: null,
      range: null,
      from: null,
      to: null,
    });
  };

  /** The calendar on the phone Home is a step in the history, so the phone's back button closes it. No page loads. */
  const calendarPushed = React.useRef(false);
  // Only the first tap of a double tap on close counts. The second would go back past Home while the card is still
  // closing, or land on the Calendar button, which is in the same place, and open it again.
  const calendarClosedAt = React.useRef(-Infinity);
  const justClosedCalendar = () => performance.now() - calendarClosedAt.current < 700;
  const expandCalendar = () => {
    if (justClosedCalendar()) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set('open', 'calendar');
    calendarPushed.current = true;
    window.history.pushState(null, '', `/dashboard?${params}`);
  };
  const closeCalendar = () => {
    if (justClosedCalendar() || new URLSearchParams(window.location.search).get('open') !== 'calendar') return;
    calendarClosedAt.current = performance.now();
    if (calendarPushed.current) {
      window.history.back();
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    params.delete('open');
    window.history.replaceState(null, '', params.size > 0 ? `/dashboard?${params}` : '/dashboard');
  };

  const handleBackToModules = () => {
    updateQueryParams({
      page: 'games',
      therapy: 'vision',
      family: null,
      module: null,
      game: null,
      mode: null,
      variant: null,
      board: null,
    });
  };

  const handleBackToFamily = () => {
    if (selectedFamily) {
      updateQueryParams({
        page: null,
        therapy: 'vision',
        family: selectedFamily,
        module: null,
        game: null,
        mode: null,
        variant: null,
        board: null,
      });
      return;
    }
    handleBackToModules();
  };

  const handleSelectFamily = (id: string) => {
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: id,
      module: null,
      game: null,
      mode: null,
      variant: null,
      board: null,
    });
  };

  const handleSelectModule = (id: string) => {
    if (session?.user.role === 'patient' && !canPlayUiModule(id)) {
      return;
    }
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor(id),
      module: id,
      game: null,
      mode: null,
      variant: null,
      board: null,
    });
  };

  const handleLaunchRotatory = (mode: GameMode, variant: AlphabetVariant) => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('wheel'),
      module: 'wheel',
      game: 'rotatory',
      mode,
      variant,
    });
  };

  const handleLaunchBee = (pathType: string) => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('tracing'),
      module: 'tracing',
      game: 'bee_tracing',
      mode: null,
      variant: pathType,
      board: null,
    });
  };

  const handleLaunchPursuit = (pattern: string) => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('pursuit'),
      module: 'pursuit',
      game: 'pursuit',
      mode: null,
      variant: pattern,
      board: null,
    });
  };

  const handleLaunchSorting = (variant: SortingVariant) => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('sorting'),
      module: 'sorting',
      game: 'sorting',
      mode: null,
      variant,
    });
  };

  const handleLaunchMobileTarget = (mode: GameMode, variant: AlphabetVariant) => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('mobile_target'),
      module: 'mobile_target',
      game: 'mobile_target',
      mode,
      variant,
      board: null,
    });
  };

  const handleLaunchGeoboard = (boardId: GeoboardBoardId) => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('geoboard'),
      module: 'geoboard',
      game: 'geoboard',
      mode: null,
      variant: null,
      board: String(boardId),
    });
  };

  const handleLaunchPeripheral = (field: BlinkField) => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('peripheral'),
      module: 'peripheral',
      game: 'peripheral_view',
      mode: null,
      variant: field,
      board: null,
    });
  };

  const handleLaunchNumberSearch = () => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('number_search'),
      module: 'number_search',
      game: 'number_search',
      mode: null,
      variant: 'standard',
      board: null,
    });
  };

  const handleLaunchPatternMatch = (levelId: string = 'standard') => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('pattern_match'),
      module: 'pattern_match',
      game: 'pattern_match',
      mode: null,
      variant: levelId,
      board: null,
    });
  };

  const handleLaunchLocationMemory = (levelId: string = 'standard') => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('location_memory'),
      module: 'location_memory',
      game: 'location_memory',
      mode: null,
      variant: levelId,
      board: null,
    });
  };

  const handleLaunchDirectionSense = (levelId: string = 'face') => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('direction_sense'),
      module: 'direction_sense',
      game: 'direction_sense',
      mode: null,
      variant: levelId,
      board: null,
    });
  };

  const handleLaunchComputerVision = (pattern: string = 'stationary') => {
    requestFullScreenSafe();
    const locked = resolveLookPursuitPattern(pattern);
    setComputerVisionPattern(locked);
    setSelectedTherapy('vision');
    setSelectedModule('computer_vision');
    setView('play_computer_vision');
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('computer_vision'),
      module: 'computer_vision',
      game: 'computer_vision',
      mode: null,
      variant: locked,
      board: null,
    });
  };

  const handleLaunchFamiliarFaces = (levelId: string = 'name_it') => {
    requestFullScreenSafe();
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor('familiar_faces'),
      module: 'familiar_faces',
      game: 'familiar_faces',
      mode: null,
      variant: levelId,
      board: null,
    });
  };

  const handleExitGame = () => {
    void sessionsLoad.reload();
    void summaryLoad.reload();
    if (selectedModule) {
      setView('game');
      updateQueryParams({
        page: null,
        therapy: 'vision',
        family: familyQueryFor(selectedModule),
        module: selectedModule,
        game: null,
        mode: null,
        variant: null,
        board: null,
      });
    } else {
      handleBackToFamily();
    }
  };

  const isPlayingGame = view === 'play_rotatory' || view === 'play_sorting' || view === 'play_bee_tracing' || view === 'play_pursuit' || view === 'play_mobile_target' || view === 'play_geoboard' || view === 'play_peripheral_view' || view === 'play_number_search' || view === 'play_pattern_match' || view === 'play_location_memory' || view === 'play_direction_sense' || view === 'play_computer_vision' || view === 'play_familiar_faces';
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlHeight = html.style.height;
    const prevBodyHeight = body.style.height;
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    html.style.height = '100%';
    body.style.height = '100%';
    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      html.style.height = prevHtmlHeight;
      body.style.height = prevBodyHeight;
    };
  }, []);

  const practiceFamilies = catalog === 'pediatric' ? PEDIATRIC_GAME_FAMILIES : GAME_FAMILIES;
  const visibleFamilies = practiceFamilies.filter((family) =>
    family.moduleIds.some((catalogId) => canPlayUiModule(CATALOG_TO_UI_MODULE[catalogId])),
  );
  const prescribedIn = (families: typeof GAME_FAMILIES) =>
    families.reduce(
      (sum, family) =>
        sum + family.moduleIds.filter((catalogId) => canPlayUiModule(CATALOG_TO_UI_MODULE[catalogId])).length,
      0,
    );
  const normalPrescribedCount = prescribedIn(GAME_FAMILIES);
  const pediatricPrescribedCount = prescribedIn(PEDIATRIC_GAME_FAMILIES);
  const todayKey = calendarDayKey(new Date().toISOString(), resolvedTimeZone());
  // A patient who signed up alone can play every game, but their plan is what the doctor chose.
  const prescribedIds = session?.patient?.prescribedModuleIds ?? [];
  const planCards = MODULE_CARDS.filter(
    (card) =>
      canPlayUiModule(card.uiId) &&
      (prescribedIds.length === 0 || prescribedIds.includes(UI_MODULE_TO_CATALOG[card.uiId] ?? card.uiId)),
  );
  const planGames: PlanPageGame[] = planCards.map((card) => {
    const catalogId = UI_MODULE_TO_CATALOG[card.uiId] ?? card.uiId;
    const levels = levelsForTherapyModule(catalogId).filter((level) => isLevelAllowed(card.uiId, level.id));
    const lastPlayedAt = sessions.reduce<string | null>(
      (last, row) => (row.gameId === catalogId && (!last || row.recordedAt > last) ? row.recordedAt : last),
      null,
    );
    return {
      uiId: card.uiId,
      catalogId,
      title: card.title,
      body: card.body,
      accent: card.accent,
      levelNames: levels.map((level) => level.name),
      levelCount: levels.length,
      lastPlayedAt,
      doneToday: lastPlayedAt !== null && sessionDayKey(lastPlayedAt) === todayKey,
    };
  });
  const todayGames = gamesForToday(
    planGames.map((game) => game.catalogId),
    sessions,
    undefined,
    undefined,
    session?.patient?.gamesPerDay ?? undefined,
  ).flatMap((id) =>
    planGames.filter((game) => game.catalogId === id),
  );
  const activeFamily = getGameFamily(selectedFamily);
  const familyActivityCards = (activeFamily?.moduleIds ?? [])
    .map((catalogId) => MODULE_CARDS.find((card) => card.uiId === CATALOG_TO_UI_MODULE[catalogId]))
    .filter((card): card is (typeof MODULE_CARDS)[number] => Boolean(card && canPlayUiModule(card.uiId)));
  const selectedCatalogId = selectedModule ? UI_MODULE_TO_CATALOG[selectedModule] ?? '' : '';
  const selectedGameSessions = sessions.filter((row) => row.gameId === selectedCatalogId);
  const selectedGameCount = selectedGameSessions.length;
  const selectedPerformance = singleGameChartPerformance(asStored(selectedGameSessions));
  const selectedPerformanceLabel = selectedCatalogId === 'bee_tracing' ? 'Path adherence' : 'Accuracy';
  const selectedGameLast = selectedGameCount
    ? formatSessionDate(
        [...selectedGameSessions].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))[selectedGameCount - 1].recordedAt,
      )
    : '—';
  const selectedGameDuration = selectedGameSessions.reduce((sum, row) => sum + (row.durationSec || 0), 0);
  const openLevelProgress = (levelId: string) => {
    if (!selectedModule) return;
    updateQueryParams({
      page: null,
      therapy: 'vision',
      family: familyQueryFor(selectedModule),
      module: selectedModule,
      game: null,
      mode: null,
      variant: null,
      board: null,
      progress: levelId,
    });
  };
  const levelFacts = (levelId: string | number) => {
    const id = String(levelId);
    if (!selectedCatalogId) return { primary: 'No completed sessions', secondary: null };
    const matching = selectedGameSessions.filter((row) => row.levelId === id);
    return levelCardLines(
      buildLevelAnalytics({
        gameId: selectedCatalogId,
        levelId: id,
        timeZone: resolvedTimeZone(),
        rows: latestPeripheralStyleOnly(matching),
      }),
    );
  };
  const renderLevelTile = (title: string, levelId: string | number, onLaunch: () => void) => {
    const facts = levelFacts(levelId);
    return (
      <div key={`${selectedModule}-${levelId}`} className={VARIANT_TILE}>
        <button type="button" onClick={onLaunch} className="w-full bg-transparent text-center max-sm:text-left">
          <p className="m-0 text-lg max-sm:text-[16px] font-semibold text-shell-ink">{title}</p>
          <p className="m-0 mt-2 text-[13px] font-semibold tabular-nums text-shell-text max-sm:mt-1">{facts.primary}</p>
          {facts.secondary ? <p className="m-0 mt-1 text-[12px] font-medium text-shell-muted">{facts.secondary}</p> : null}
        </button>
        <button type="button" onClick={() => openLevelProgress(String(levelId))} className="text-[13px] font-semibold text-brand">
          Progress
        </button>
      </div>
    );
  };
  const progressLevelId = searchParams.get('progress');

  if (authLoading || !session || session.user.role !== 'patient' || !sessionsReady) {
    return <div className="h-dvh bg-page" />;
  }

  const activePage = view === 'module' ? 'home' : PATIENT_PAGES.find((page) => page === view) ?? 'games';
  const renderPage = (announcements: PatientAnnouncements) => (
    <>
            {view === 'module' && (
              <PatientHome
                session={session}
                sessions={sessions}
                sessionCount={practiceSummary?.sessionCount ?? sessions.length}
                todayGames={todayGames}
                planSize={planGames.length}
                onOpenGame={handleSelectModule}
                onOpen={openPage}
                calendarOpen={searchParams.get('open') === 'calendar'}
                onExpandCalendar={expandCalendar}
                onCloseCalendar={closeCalendar}
                onOpenDay={(day) => openPage('history', day)}
              />
            )}

            {view === 'calendar' && <PracticeCalendar sessions={sessions} onOpenDay={(day) => openPage('history', day)} />}
            {view === 'achievements' && (
              <Achievements
                totals={milestoneTotals(sessions, practiceSummary?.sessionCount ?? sessions.length, resolvedTimeZone())}
              />
            )}
            {view === 'records' && <HospitalRecords />}
            {view === 'doctor' && <MyDoctor session={session} />}
            {view === 'photos' && <FamilyPhotos />}
            {view === 'announcements' && <PatientAnnouncementsPage feed={announcements} />}
            {view === 'subscription' && <SubscriptionPage trial={session.patient?.trial} />}
            {view === 'help' && <HelpPage />}

            {view === 'games' && (
              <div className="mx-auto w-full max-w-[1184px] px-4 pb-[34px] pt-[5px] max-sm:pt-4 lg:px-6 space-y-[34px] max-sm:space-y-5">
                  <h2 className="text-[21px] font-semibold text-shell-text text-balance">All games</h2>
                  <RecentWindowNote show={sessionsTruncated} />

                  <div className="mx-auto flex w-full max-w-lg rounded-[13px] bg-gray-200 p-[8px] max-sm:p-1">
                    {(
                      [
                        { id: 'normal' as const, label: 'Standard games', count: normalPrescribedCount },
                        { id: 'pediatric' as const, label: 'Pediatric games', count: pediatricPrescribedCount },
                      ]
                    ).map((tab) => {
                      const active = catalog === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setCatalog(tab.id)}
                          className={`flex flex-1 items-center justify-center gap-[8px] rounded-[8px] px-[13px] py-[13px] text-[13px] font-semibold max-sm:py-2.5 ${
                            active ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
                          }`}
                        >
                          <CatalogCue label={tab.label} count={tab.count} />
                        </button>
                      );
                    })}
                  </div>

                  {visibleFamilies.length > 0 ? (
                    <h3 className="text-[13px] font-semibold text-shell-muted">Choose a family</h3>
                  ) : null}

                  <main className="grid content-start grid-cols-1 gap-[13px] sm:grid-cols-2 lg:grid-cols-3">
                    {catalog === 'pediatric' && visibleFamilies.length === 0 ? (
                      <div className={`sm:col-span-2 lg:col-span-3 bg-white rounded-[13px] border border-shell-border p-[21px] text-center ${DASHBOARD_SHADOW}`}>
                        <h3 className="text-lg font-bold text-shell-ink text-balance">No pediatric games yet</h3>
                        <p className="text-[13px] text-shell-muted mt-2 text-pretty">
                          Pediatric games will appear here when they are added.
                        </p>
                        <button
                          type="button"
                          onClick={() => setCatalog('normal')}
                          className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white"
                        >
                          Show standard games
                        </button>
                      </div>
                    ) : null}
                    {catalog === 'normal' && allowedModuleIds.size === 0 && (
                      <div className={`sm:col-span-2 lg:col-span-3 bg-white rounded-[13px] border border-shell-border p-[21px] text-center ${DASHBOARD_SHADOW}`}>
                        <h3 className="text-lg font-bold text-shell-ink text-balance">No modules prescribed yet</h3>
                        <p className="text-[13px] text-shell-muted mt-2 text-pretty">
                          Your doctor has not added any therapy modules. Check back after they prescribe one.
                        </p>
                        <button
                          type="button"
                          onClick={() => router.push('/docid')}
                          className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white"
                        >
                          Open DocID
                        </button>
                      </div>
                    )}
                    {visibleFamilies.map((family) => {
                      const playableCount = family.moduleIds.filter((catalogId) =>
                        canPlayUiModule(CATALOG_TO_UI_MODULE[catalogId]),
                      ).length;
                      const famSessions = sessions.filter((s) =>
                        family.moduleIds.includes(s.gameId as TherapyModuleId),
                      );
                      const famLast = famSessions.length
                        ? formatSessionDate(
                            [...famSessions].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))[famSessions.length - 1]
                              .recordedAt,
                          )
                        : null;

                      return (
                        <button
                          key={family.id}
                          type="button"
                          onClick={() => handleSelectFamily(family.id)}
                          className={`group relative flex w-full cursor-pointer flex-col justify-between gap-[13px] rounded-[13px] border border-shell-border bg-white p-[21px] text-left max-sm:p-4 ${DASHBOARD_SHADOW} hover:border-gray-400`}
                        >
                          <span className="absolute -right-px -top-px z-10 rounded-bl-[8px] rounded-tr-[13px] border border-shell-border bg-shell-subtle px-[8px] py-[5px] text-[8px] leading-[13px] max-sm:text-[11px] font-semibold tabular-nums text-shell-muted group-hover:border-gray-400">
                            {playableCount} {playableCount === 1 ? 'activity' : 'activities'}
                          </span>
                          <div>
                            <h3 className="m-0 pr-[89px] text-[21px] font-semibold leading-[34px] text-shell-text max-sm:text-[17px] max-sm:leading-[24px]">{family.title}</h3>
                            <p className="mt-[8px] text-[13px] leading-[21px] text-shell-muted text-pretty">{family.body}</p>
                            {famLast ? (
                              <p className="mt-[13px] text-[13px] leading-[21px] text-shell-muted">
                                Last played <span className="font-semibold tabular-nums text-shell-text">{famLast}</span>
                              </p>
                            ) : null}
                          </div>
                          <div className="flex justify-end">
                            <span className="inline-flex items-center gap-[8px] text-[13px] font-semibold text-brand">
                              Open
                              <OpenArrow />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </main>
                </div>
            )}

            {/* FAMILY ACTIVITIES VIEW */}
            {view === 'family' && activeFamily && (() => {
              const activeFamSessions = sessions.filter((s) =>
                activeFamily.moduleIds.includes(s.gameId as TherapyModuleId),
              );
              const activeFamCount = activeFamSessions.length;
              const activeFamLast = activeFamCount
                ? formatSessionDate(
                    [...activeFamSessions].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))[activeFamCount - 1]
                      .recordedAt,
                  )
                : '—';
              const activeFamDuration = activeFamSessions.reduce((sum, s) => sum + (s.durationSec || 0), 0);

              return (
                <div className="mx-auto w-full max-w-[1184px] px-4 pb-[34px] pt-[5px] max-sm:pt-4 lg:px-6 space-y-[34px] max-sm:space-y-5 max-sm:flex max-sm:flex-col">
                  <div>
                    <h2 className="text-[21px] font-semibold text-shell-text text-balance">{activeFamily.title}</h2>
                    <p className="mt-[8px] text-[13px] leading-[21px] text-shell-muted font-medium text-pretty">{activeFamily.body}</p>
                  </div>

                  <RecentWindowNote show={sessionsTruncated} />
                  <div className="max-sm:order-last">
                    <DashboardKpiCards
                      sessionCount={activeFamCount}
                      lastPlayed={activeFamLast}
                      durationSec={activeFamDuration}
                    />
                  </div>

                  {familyActivityCards.length > 0 ? (
                    <h3 className="text-[13px] font-semibold text-shell-muted">Choose an activity</h3>
                  ) : null}

                  <main className="grid content-start grid-cols-1 gap-[13px] sm:grid-cols-2 lg:grid-cols-3">
                    {familyActivityCards.length === 0 && (
                      <div className={`sm:col-span-2 lg:col-span-3 bg-white rounded-[13px] border border-shell-border p-[21px] text-center ${DASHBOARD_SHADOW}`}>
                        <h3 className="text-lg font-bold text-shell-ink text-balance">No activities prescribed yet</h3>
                        <p className="text-[13px] text-shell-muted mt-2 text-pretty">
                          Your doctor has not added any games in this family.
                        </p>
                        <button
                          type="button"
                          onClick={handleBackToModules}
                          className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white"
                        >
                          Back to games
                        </button>
                      </div>
                    )}
                    {familyActivityCards.map((card) => {
                      const catId = UI_MODULE_TO_CATALOG[card.uiId] || card.uiId;
                      const modSessions = sessions.filter((s) => s.gameId === catId);
                      const modLast = modSessions.length
                        ? formatSessionDate(
                            [...modSessions].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))[modSessions.length - 1]
                              .recordedAt,
                          )
                        : null;

                      return (
                        <button
                          key={card.uiId}
                          type="button"
                          onClick={() => handleSelectModule(card.uiId)}
                          className={`flex w-full cursor-pointer flex-col justify-between gap-[13px] rounded-[13px] border border-shell-border bg-white p-[21px] text-left max-sm:p-4 ${DASHBOARD_SHADOW} hover:border-gray-400`}
                        >
                          <div>
                            <h3 className="m-0 text-[21px] font-semibold leading-[34px] text-shell-text max-sm:text-[17px] max-sm:leading-[24px]">{card.title}</h3>
                            <p className="mt-[8px] text-[13px] leading-[21px] text-shell-muted text-pretty">{card.body}</p>
                            {modLast ? (
                              <p className="mt-[13px] text-[13px] leading-[21px] text-shell-muted">
                                Last played <span className="font-semibold tabular-nums text-shell-text">{modLast}</span>
                              </p>
                            ) : null}
                          </div>
                          <div className="flex items-center justify-between gap-[13px]">
                            <span className="text-[13px] leading-[21px] text-shell-muted">{card.badge}</span>
                            <span className="inline-flex items-center gap-[8px] text-[13px] font-semibold text-brand">
                              Play
                              <OpenArrow />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </main>
                </div>
              );
            })()}

            {view === 'plan' && (
              <MyPlan
                games={planGames}
                prescribed={prescribedIds.length > 0}
                linked={Boolean(session.patient?.doctorId)}
                onOpenGame={handleSelectModule}
              />
            )}

            {/* ANALYTICS PLACEHOLDER VIEW */}
            {view === 'analytics' && (
              <main className="mx-auto w-full max-w-[1184px] px-4 pb-[34px] pt-[5px] max-sm:pt-4 lg:px-6 space-y-[34px] max-sm:space-y-5">
                <DoctorPatientAnalytics patientName={session?.user.name || 'you'} />
              </main>
            )}

            {view === 'account' && (
              <div className="mx-auto w-full max-w-[1184px] space-y-[34px] max-sm:space-y-5 px-4 pb-[34px] pt-[5px] max-sm:pt-4 lg:px-6">
                <h2 className="text-[21px] font-semibold text-shell-text text-balance">Profile</h2>
                <PatientAccountCard session={session} />
              </div>
            )}

            {view === 'settings' && <PatientSettings />}

            {view === 'privacy' && (
              <div className="mx-auto w-full max-w-[1184px] space-y-[34px] max-sm:space-y-5 px-4 pb-[34px] pt-[5px] max-sm:pt-4 lg:px-6">
                <h2 className="text-[21px] font-semibold text-shell-text text-balance">Privacy</h2>
                <RecordAccessList />
              </div>
            )}

            {view === 'history' && (() => {
              const prefix = monthPrefix(historyMonth);
              const playCounts = historyPlayCounts(sessions, '', '');
              const playedDays = new Set(
                Array.from(playCounts.entries())
                  .filter(([day, count]) => count > 0 && day.startsWith(prefix))
                  .map(([day]) => day),
              );
              const historyRows = [...sessions]
                .filter((row) => sessionDayKey(row.recordedAt) === historyDay)
                .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
              const monthDays = daysInHistoryMonth(historyMonth);
              const yearOptions = historyYearOptions(sessions, historyMonth.year);
              const setCursor = (next: HistoryMonth) => {
                const nextPrefix = monthPrefix(next);
                const latestInMonth = latestHistoryDay(sessions, '', '', nextPrefix);
                setHistoryMonth(next);
                setHistoryDay(latestInMonth || `${nextPrefix}-01`);
              };

              return (
              <main className="mx-auto w-full max-w-[1184px] px-4 pb-[34px] pt-[5px] max-sm:pt-4 lg:px-6 space-y-[34px] max-sm:space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-x-[21px] gap-y-[13px]">
                  <h2 className="text-[21px] font-semibold text-shell-text text-balance">Sessions</h2>
                </div>
                <RecentWindowNote show={sessionsTruncated} />
                <section className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-[13px] max-sm:grid-cols-2">
                      <HistoryMenu
                        label="Year"
                        value={String(historyMonth.year)}
                        options={yearOptions.map((year) => ({ value: String(year), label: String(year) }))}
                        onChange={(next) => setCursor({ year: Number(next), month: historyMonth.month })}
                      />
                      <p className="self-center text-[13px] font-semibold text-shell-muted max-sm:hidden">
                        {historyDay ? `${historyDay.slice(8, 10)} ${HISTORY_MONTH_NAMES[historyMonth.month]} ${historyMonth.year}` : ''}
                      </p>
                      <div className="justify-self-end">
                        <HistoryMenu
                          label="Month"
                          value={String(historyMonth.month)}
                          align="right"
                          options={HISTORY_MONTH_NAMES.map((name, index) => ({ value: String(index), label: name }))}
                          onChange={(next) => setCursor({ year: historyMonth.year, month: Number(next) })}
                        />
                      </div>
                </section>
                <div ref={historyDayStripRef} className="flex gap-[13px] overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {Array.from({ length: monthDays }, (_, index) => {
                      const day = index + 1;
                      const key = historyDayKey(historyMonth, day);
                      const selected = historyDay === key;
                      const hasPlays = playedDays.has(key);
                      return (
                        <button
                          key={key}
                          data-history-day={key}
                          type="button"
                          onClick={() => setHistoryDay(key)}
                          className={`flex w-[55px] shrink-0 flex-col items-center gap-[8px] rounded-[13px] border px-[8px] py-[13px] ${DASHBOARD_SHADOW} ${
                            hasPlays
                              ? selected
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : selected
                                ? 'border-gray-900 bg-gray-900 text-white'
                                : 'border-shell-border bg-white text-gray-300'
                          }`}
                        >
                          <span className={`text-[13px] leading-none ${hasPlays && !selected ? 'text-emerald-600' : selected ? 'text-white' : 'text-gray-400'}`}>
                            {weekdayLabel(historyMonth, day)}
                          </span>
                          <span className="text-[21px] font-semibold leading-none tabular-nums">
                            {String(day).padStart(2, '0')}
                          </span>
                        </button>
                      );
                    })}
                </div>
                {sessions.length === 0 ? (
                  <div className={`rounded-[13px] border border-shell-border bg-white p-[21px] ${DASHBOARD_SHADOW}`}>
                    <p className="text-[13px] text-shell-muted text-pretty">No completed sessions yet.</p>
                  </div>
                ) : historyRows.length === 0 ? (
                  <div className={`rounded-[13px] border border-shell-border bg-white p-[21px] ${DASHBOARD_SHADOW}`}>
                    <p className="text-[13px] text-shell-muted text-pretty">
                      {historyDay ? `No sessions on ${formatSelectedHistoryDay(historyDay)}.` : 'No sessions on this day.'}
                    </p>
                  </div>
                ) : (
                  <div className={`rounded-[13px] border border-shell-border bg-white px-[13px] py-[8px] sm:px-[21px] ${DASHBOARD_SHADOW}`}>
                    <h3 className="mb-[5px] text-[13px] font-semibold text-shell-text">
                      Activity on {historyDay ? formatSelectedHistoryDay(historyDay) : 'selected day'}
                      <span className="ml-[5px] font-normal text-shell-muted">({historyRows.length})</span>
                    </h3>
                    <SessionTimeline rows={asStored(historyRows)} timeZone={resolvedTimeZone()} />
                  </div>
                )}
              </main>
              );
            })()}

            {view === 'game' && selectedModule && canPlayUiModule(selectedModule) && (
              <>
          <div className="max-w-[1184px] mx-auto w-full px-4 lg:px-6 pt-[5px] pb-2 max-sm:pt-4">
            {activeFamily && (
              <p className="mb-1 text-sm text-shell-muted">{activeFamily.title}</p>
            )}
            <h2 className="text-xl font-semibold text-shell-text text-balance">
              {selectedModule === 'wheel' && 'Rotatory Module'}
              {selectedModule === 'sorting' && 'Sorting Module'}
              {selectedModule === 'tracing' && 'Bee Path Tracing'}
              {selectedModule === 'pursuit' && 'Pursuit Module'}
              {selectedModule === 'mobile_target' && 'Bubble Chase'}
              {selectedModule === 'geoboard' && 'Draw a Pattern'}
              {selectedModule === 'peripheral' && 'Peripheral View'}
              {selectedModule === 'number_search' && 'Crowded Search'}
              {selectedModule === 'pattern_match' && 'Hold the Code'}
              {selectedModule === 'location_memory' && 'Location Memory'}
              {selectedModule === 'direction_sense' && 'Direction Sense'}
              {selectedModule === 'computer_vision' && 'Gaze Hold'}
              {selectedModule === 'familiar_faces' && 'Familiar Faces'}
            </h2>
            <p className="text-[13px] text-shell-muted font-medium mt-1">
              {selectedModule === 'wheel' && 'Select an exercise mode to begin'}
              {selectedModule === 'sorting' && 'Select a sorting category to begin'}
              {selectedModule === 'tracing' && 'Select a path type to begin'}
              {selectedModule === 'pursuit' && 'Select a movement pattern to begin'}
              {selectedModule === 'mobile_target' && 'Select an exercise mode to begin'}
              {selectedModule === 'geoboard' && 'Select a board to begin'}
              {selectedModule === 'peripheral' && 'Choose where the blinks appear · played with the screen sideways'}
              {selectedModule === 'number_search' && 'Find digits in a crowded letter field'}
              {selectedModule === 'pattern_match' && 'Hold a code — tap every exact match'}
              {selectedModule === 'location_memory' && 'Explore the grid, then find each number from memory'}
              {selectedModule === 'direction_sense' && 'See a letter and a rotate arrow — pick the matching 90° turn'}
              {selectedModule === 'computer_vision' && 'Look at the still bubble and hold your gaze to pop it'}
              {selectedModule === 'familiar_faces' && 'Add family photos, then name, find, or hold a face'}
            </p>
          </div>

          {progressLevelId && selectedCatalogId ? (
            <main className="mx-auto w-full max-w-[1184px] px-4 py-4 lg:px-6">
              <SessionAnalyticsPanel
                lockedLevel={{ gameId: selectedCatalogId, levelId: progressLevelId }}
                patientName={session.user.name || 'you'}
                heading={levelsForTherapyModule(selectedCatalogId).find((level) => level.id === progressLevelId)?.name || progressLevelId}
              />
            </main>
          ) : (
          <div className="flex flex-col">
          {/* On phones the levels come first and the numbers after them. */}
          <div className="max-w-[1184px] mx-auto w-full px-4 lg:px-6 pt-4 max-sm:order-last max-sm:pb-8 max-sm:pt-1">
            <RecentWindowNote show={sessionsTruncated} />
            <DashboardKpiCards
              sessionCount={selectedGameCount}
              performance={{ label: selectedPerformance.label ?? selectedPerformanceLabel, value: selectedPerformance.value }}
              lastPlayed={selectedGameLast}
              durationSec={selectedGameDuration}
            />
          </div>

          {selectedModule === 'wheel' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {isLevelAllowed('wheel', 'uppercase') && renderLevelTile('Uppercase Rotatory', 'uppercase', () => handleLaunchRotatory('alphabets', 'uppercase'))}
              {isLevelAllowed('wheel', 'lowercase') && renderLevelTile('Lowercase Rotatory', 'lowercase', () => handleLaunchRotatory('alphabets', 'lowercase'))}
              {isLevelAllowed('wheel', 'numbers') && renderLevelTile('Numeric Rotatory', 'numbers', () => handleLaunchRotatory('numbers', 'uppercase'))}
              {isLevelAllowed('wheel', 'colors') && renderLevelTile('Color Discriminant', 'colors', () => handleLaunchRotatory('colors', 'uppercase'))}
              {!isLevelAllowed('wheel', 'uppercase') &&
                !isLevelAllowed('wheel', 'lowercase') &&
                !isLevelAllowed('wheel', 'numbers') &&
                !isLevelAllowed('wheel', 'colors') && (
                  <div className={EMPTY_LEVELS}>
                    <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                    <p className="text-[13px] text-shell-muted mt-2">
                      Your doctor has not enabled any specific levels for this module.
                    </p>
                  </div>
                )}
            </main>
          )}

          {selectedModule === 'sorting' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {isLevelAllowed('sorting', 'uppercase') && renderLevelTile('Uppercase Alphabet Sorting', 'uppercase', () => handleLaunchSorting('uppercase'))}
              {isLevelAllowed('sorting', 'lowercase') && renderLevelTile('Lowercase Alphabet Sorting', 'lowercase', () => handleLaunchSorting('lowercase'))}
              {isLevelAllowed('sorting', 'numbers') && renderLevelTile('Numeric Sorting', 'numbers', () => handleLaunchSorting('numbers'))}
              {!isLevelAllowed('sorting', 'uppercase') &&
                !isLevelAllowed('sorting', 'lowercase') &&
                !isLevelAllowed('sorting', 'numbers') && (
                  <div className={EMPTY_LEVELS}>
                    <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                    <p className="text-[13px] text-shell-muted mt-2">
                      Your doctor has not enabled any specific levels for this module.
                    </p>
                  </div>
                )}
            </main>
          )}

          {selectedModule === 'tracing' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {MODULE_LEVELS.bee_tracing.map((level) =>
                isLevelAllowed('tracing', level.id) ? renderLevelTile(level.name, level.id, () => handleLaunchBee(level.id)) : null,
              )}
              {MODULE_LEVELS.bee_tracing.every((level) => !isLevelAllowed('tracing', level.id)) && (
                <div className={EMPTY_LEVELS}>
                  <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                  <p className="text-[13px] text-shell-muted mt-2">
                    Your doctor has not enabled any specific levels for this module.
                  </p>
                </div>
              )}
            </main>
          )}

          {selectedModule === 'pursuit' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {MODULE_LEVELS.pursuit.map((level) =>
                isLevelAllowed('pursuit', level.id) ? renderLevelTile(level.name, level.id, () => handleLaunchPursuit(level.id)) : null,
              )}
              {MODULE_LEVELS.pursuit.every((level) => !isLevelAllowed('pursuit', level.id)) && (
                <div className={EMPTY_LEVELS}>
                  <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                  <p className="text-[13px] text-shell-muted mt-2">
                    Your doctor has not enabled any specific levels for this module.
                  </p>
                </div>
              )}
            </main>
          )}

          {selectedModule === 'mobile_target' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {isLevelAllowed('mobile_target', 'uppercase') && renderLevelTile('Uppercase Bubble Chase', 'uppercase', () => handleLaunchMobileTarget('alphabets', 'uppercase'))}
              {isLevelAllowed('mobile_target', 'lowercase') && renderLevelTile('Lowercase Bubble Chase', 'lowercase', () => handleLaunchMobileTarget('alphabets', 'lowercase'))}
              {isLevelAllowed('mobile_target', 'numbers') && renderLevelTile('Numeric Bubble Chase', 'numbers', () => handleLaunchMobileTarget('numbers', 'uppercase'))}
              {isLevelAllowed('mobile_target', 'colors') && renderLevelTile('Color Discriminant Bubble Chase', 'colors', () => handleLaunchMobileTarget('colors', 'uppercase'))}
              {!isLevelAllowed('mobile_target', 'uppercase') &&
                !isLevelAllowed('mobile_target', 'lowercase') &&
                !isLevelAllowed('mobile_target', 'numbers') &&
                !isLevelAllowed('mobile_target', 'colors') && (
                  <div className={EMPTY_LEVELS}>
                    <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                    <p className="text-[13px] text-shell-muted mt-2">
                      Your doctor has not enabled any specific levels for this module.
                    </p>
                  </div>
                )}
            </main>
          )}

          {selectedModule === 'geoboard' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {GEOBOARD_BOARD_IDS.filter((id) => isLevelAllowed('geoboard', id)).length === 0 ? (
                <div className={EMPTY_LEVELS}>
                  <h3 className="text-lg font-bold text-shell-ink">No boards assigned yet</h3>
                  <p className="text-[13px] text-shell-muted mt-2">
                    Your doctor has not enabled any specific boards for this module.
                  </p>
                </div>
              ) : (
                GEOBOARD_BOARD_IDS.filter((id) => isLevelAllowed('geoboard', id)).map((id) =>
                  renderLevelTile(GEOBOARD_BOARDS[id].shortLabel, id, () => handleLaunchGeoboard(id)),
                )
              )}
            </main>
          )}

          {selectedModule === 'peripheral' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {MODULE_LEVELS.peripheral_view.map((level) =>
                isLevelAllowed('peripheral', level.id)
                  ? renderLevelTile(level.name, level.id, () => handleLaunchPeripheral(level.id as BlinkField))
                  : null,
              )}
              {MODULE_LEVELS.peripheral_view.every((level) => !isLevelAllowed('peripheral', level.id)) && (
                <div className={EMPTY_LEVELS}>
                  <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                  <p className="text-[13px] text-shell-muted mt-2">
                    Your doctor has not enabled any specific levels for this module.
                  </p>
                </div>
              )}
            </main>
          )}

          {selectedModule === 'number_search' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {MODULE_LEVELS.number_search.map((level) =>
                isLevelAllowed('number_search', level.id)
                  ? renderLevelTile(level.name, level.id, handleLaunchNumberSearch)
                  : null,
              )}
              {MODULE_LEVELS.number_search.every((level) => !isLevelAllowed('number_search', level.id)) && (
                <div className={EMPTY_LEVELS}>
                  <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                  <p className="text-[13px] text-shell-muted mt-2">
                    Your doctor has not enabled any specific levels for this module.
                  </p>
                </div>
              )}
            </main>
          )}

          {selectedModule === 'pattern_match' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {MODULE_LEVELS.pattern_match.map((level) =>
                isLevelAllowed('pattern_match', level.id)
                  ? renderLevelTile(level.name, level.id, () => handleLaunchPatternMatch(level.id))
                  : null,
              )}
              {MODULE_LEVELS.pattern_match.every((level) => !isLevelAllowed('pattern_match', level.id)) && (
                <div className={EMPTY_LEVELS}>
                  <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                  <p className="text-[13px] text-shell-muted mt-2">
                    Your doctor has not enabled any specific levels for this module.
                  </p>
                </div>
              )}
            </main>
          )}

          {selectedModule === 'location_memory' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {MODULE_LEVELS.location_memory.map((level) =>
                isLevelAllowed('location_memory', level.id)
                  ? renderLevelTile(level.name, level.id, () => handleLaunchLocationMemory(level.id))
                  : null,
              )}
              {MODULE_LEVELS.location_memory.every((level) => !isLevelAllowed('location_memory', level.id)) && (
                <div className={EMPTY_LEVELS}>
                  <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                  <p className="text-[13px] text-shell-muted mt-2">
                    Your doctor has not enabled any specific levels for this module.
                  </p>
                </div>
              )}
            </main>
          )}

          {selectedModule === 'direction_sense' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {MODULE_LEVELS.direction_sense.map((level) =>
                isLevelAllowed('direction_sense', level.id)
                  ? renderLevelTile(level.name, level.id, () => handleLaunchDirectionSense(level.id))
                  : null,
              )}
              {MODULE_LEVELS.direction_sense.every((level) => !isLevelAllowed('direction_sense', level.id)) && (
                <div className={EMPTY_LEVELS}>
                  <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                  <p className="text-[13px] text-shell-muted mt-2">
                    Your doctor has not enabled any specific levels for this module.
                  </p>
                </div>
              )}
            </main>
          )}

          {selectedModule === 'computer_vision' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {MODULE_LEVELS.computer_vision.map((level) =>
                isLevelAllowed('computer_vision', level.id)
                  ? renderLevelTile(level.name, level.id, () => handleLaunchComputerVision(level.id))
                  : null,
              )}
              {MODULE_LEVELS.computer_vision.every((level) => !isLevelAllowed('computer_vision', level.id)) && (
                <div className={EMPTY_LEVELS}>
                  <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                  <p className="text-[13px] text-shell-muted mt-2">
                    Your doctor has not enabled any specific levels for this module.
                  </p>
                </div>
              )}
            </main>
          )}

          {selectedModule === 'familiar_faces' && (
            <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 lg:px-6 py-4 max-w-[1184px] mx-auto w-full">
              {MODULE_LEVELS.familiar_faces.map((level) =>
                isLevelAllowed('familiar_faces', level.id)
                  ? renderLevelTile(level.name, level.id, () => handleLaunchFamiliarFaces(level.id))
                  : null,
              )}
              {MODULE_LEVELS.familiar_faces.every((level) => !isLevelAllowed('familiar_faces', level.id)) && (
                <div className={EMPTY_LEVELS}>
                  <h3 className="text-lg font-bold text-shell-ink">No levels assigned yet</h3>
                  <p className="text-[13px] text-shell-muted mt-2">
                    Your doctor has not enabled any specific levels for this module.
                  </p>
                </div>
              )}
            </main>
          )}
          </div>
          )}
        </>
      )}
    </>
  );

  return (
    <div className={`relative w-full select-none touch-manipulation ${isPlayingGame ? 'h-dvh overflow-hidden bg-page' : ''}`}>
      {isPlayingGame ? null : (
        <PatientShell
          name={session.user.name}
          subtitle={session.organization?.name ?? 'Spark'}
          active={activePage}
          showPhotos={canPlayUiModule('familiar_faces')}
          onOpen={openPage}
          onBack={
            view === 'game'
              ? progressLevelId
                ? () => updateQueryParams({ progress: null })
                : handleBackToFamily
              : view === 'family'
                ? handleBackToModules
                : undefined
          }
          onSignOut={() => void logout().then(() => router.replace('/'))}
          scrollRef={scrollContainerRef}
          onScroll={handleScroll}
        >
          {renderPage}
        </PatientShell>
      )}

      {/* GAME LAUNCHERS */}
      {view === 'play_rotatory' && canPlayUiModule('wheel') && isLevelAllowed('wheel', rotatoryConfig.mode === 'alphabets' ? rotatoryConfig.variant : rotatoryConfig.mode) && (
        <RotatoryWheelGame
          initialMode={rotatoryConfig.mode}
          initialVariant={rotatoryConfig.variant}
          onExit={handleExitGame}
        />
      )}

      {view === 'play_sorting' && canPlayUiModule('sorting') && isLevelAllowed('sorting', sortingVariant) && (
        <SortingGame variant={sortingVariant} onExit={handleExitGame} />
      )}

      {view === 'play_bee_tracing' && canPlayUiModule('tracing') && isLevelAllowed('tracing', beePathType) && (
        <BeeTracingGame initialPathType={beePathType} onExit={handleExitGame} />
      )}

      {view === 'play_pursuit' && canPlayUiModule('pursuit') && isLevelAllowed('pursuit', pursuitPattern) && (
        <PursuitGame initialMovementPattern={pursuitPattern} onExit={handleExitGame} />
      )}

      {view === 'play_mobile_target' && canPlayUiModule('mobile_target') && isLevelAllowed('mobile_target', mobileTargetConfig.mode === 'alphabets' ? mobileTargetConfig.variant : mobileTargetConfig.mode) && (
        <MobileTargetGame
          initialMode={mobileTargetConfig.mode}
          initialVariant={mobileTargetConfig.variant}
          onExit={handleExitGame}
        />
      )}

      {view === 'play_geoboard' && canPlayUiModule('geoboard') && isLevelAllowed('geoboard', geoboardBoardId) && (
        <GeoboardGame boardId={geoboardBoardId} onExit={handleExitGame} />
      )}

      {view === 'play_peripheral_view' && canPlayUiModule('peripheral') && isLevelAllowed('peripheral', peripheralField) && (
        // <PeripheralViewGame field={peripheralField} onExit={handleExitGame} />
        <PeripheralBlinkGame
          field={peripheralField}
          pediatric={selectedFamily === 'young_look'}
          onExit={handleExitGame}
        />
      )}

      {view === 'play_number_search' && canPlayUiModule('number_search') && isLevelAllowed('number_search', 'standard') && (
        <NumberSearchGame onExit={handleExitGame} />
      )}

      {view === 'play_pattern_match' &&
        canPlayUiModule('pattern_match') &&
        isLevelAllowed('pattern_match', patternMatchLevelId) && (
          <PatternMatchGame levelId={patternMatchLevelId} onExit={handleExitGame} />
        )}

      {view === 'play_location_memory' &&
        canPlayUiModule('location_memory') &&
        isLevelAllowed('location_memory', locationMemoryLevelId) && (
          <LocationMemoryGame levelId={locationMemoryLevelId} onExit={handleExitGame} />
        )}

      {view === 'play_direction_sense' &&
        canPlayUiModule('direction_sense') &&
        isLevelAllowed('direction_sense', directionSenseLevelId) && (
          <DirectionSenseGame levelId={directionSenseLevelId} onExit={handleExitGame} />
        )}

      {view === 'play_computer_vision' &&
        canPlayUiModule('computer_vision') &&
        isLevelAllowed('computer_vision', computerVisionPattern) && (
          <GazeHoldGame onExit={handleExitGame} />
        )}

      {view === 'play_familiar_faces' &&
        canPlayUiModule('familiar_faces') &&
        isLevelAllowed('familiar_faces', familiarFacesLevelId) && (
          <FamiliarFacesGame levelId={familiarFacesLevelId} onExit={handleExitGame} />
        )}

      {session?.user.role === 'patient' && (
        <EditPatientNameModal
          isOpen={showWelcomeModal}
          onClose={() => {
            setShowWelcomeModal(false);
            if (typeof window !== 'undefined') {
              const current = new URL(window.location.href);
              current.searchParams.delete('welcome');
              window.history.replaceState({}, '', current.pathname + (current.search ? current.search : ''));
            }
          }}
          isWelcome={true}
        />
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-lg font-semibold">Loading Kandela...</div>}>
      <MainContent />
    </Suspense>
  );
}
