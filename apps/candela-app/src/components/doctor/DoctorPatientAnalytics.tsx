'use client';

import { CircleHelp, Dot, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ALL_MODULE_IDS,
  ANALYTICS_SCALE_LABEL,
  GAME_CATALOG,
  GAZE_HOLD_UNSUPPORTED_MESSAGE,
  TRUNCATED_HISTORY_NOTE,
  availableAnalyticsMetrics,
  buildGameSessionAnalytics,
  buildLevelAnalytics,
  dailyMetricPlotted,
  earlierScoringNote,
  formatPlotTooltip,
  isTherapyModuleId,
  latestPeripheralStyleOnly,
  levelsForTherapyModule,
  plotPointsForScale,
  resolveStrictLocalPeriod,
  resolvedTimeZone,
  sessionChartsAllowed,
  showGazeHoldUnsupported,
  yValueForDaily,
  zoomInScale,
  zoomOutScale,
  type AnalyticsMetricId,
  type AnalyticsTimeScale,
  type DailyAggMode,
  type RangedPracticeSummary,
  type StrictLocalPeriod,
} from '@candela/shared';
import {
  practiceSummaryPath,
  sessionOverviewPath,
  type SessionOverviewResponse,
  type StoredGameSessionRecord,
} from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { ChevronDownIcon } from '@/components/icons/VectorIcons';
import { Skeleton } from '@/components/common/Skeleton';
import dropdownHintStyles from '@/components/shared/DropdownHint.module.css';
import {
  LevelAnalyticsBody,
  LineChart,
  toStored,
} from '@/components/shared/SessionAnalyticsPanel';
import { graphValue, graphWords, type GraphWords } from '@/components/patient/graph-words';
import { DoctorPeriodControls, type AnalyticsRangeChoice } from './DoctorPeriodControls';

const CARD =
  'rounded-[13px] border border-shell-border bg-white p-[21px] shadow-[0_12px_32px_-14px_rgba(15,23,42,0.35)] max-sm:p-4 max-sm:shadow-none';
const FIELD =
  'w-full min-w-0 rounded-[11px] border border-shell-border bg-white px-3 py-2 text-[13px] font-semibold text-shell-text';

function formatActivityDate(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone,
  });
}

function moduleLabel(id: string): string {
  return isTherapyModuleId(id) ? GAME_CATALOG[id].name : id;
}

function RecordedPerformanceSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading recorded performance</span>
      <div className={`${CARD} space-y-4`}>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-4 w-36 rounded-md" />
            <Skeleton className="h-3 w-24 rounded-md" />
          </div>
          <Skeleton className="h-3.5 w-20 rounded-md" />
        </div>
        <div className="flex items-end gap-3 pt-2">
          <div className="flex h-44 flex-col justify-between py-2">
            <Skeleton className="h-2.5 w-7 rounded-md" />
            <Skeleton className="h-2.5 w-6 rounded-md" />
            <Skeleton className="h-2.5 w-5 rounded-md" />
          </div>
          <Skeleton className="h-44 flex-1 rounded-[11px]" />
        </div>
        <div className="flex justify-center pt-1">
          <Skeleton className="h-3 w-16 rounded-md" />
        </div>
      </div>
      <div className={`${CARD} space-y-3`}>
        <Skeleton className="h-5 w-36 rounded-md" />
        <Skeleton className="h-3.5 w-full rounded-md" />
        <Skeleton className="h-3.5 w-4/5 rounded-md" />
      </div>
    </div>
  );
}

/** The practice totals of the period in one line, for phones. */
function PhoneSummary({ summary, timeZone }: { summary: RangedPracticeSummary; timeZone: string }) {
  if (!summary.last) return null;
  const { sessionCount, distinctModulesCount, last } = summary;
  const lastDay = new Date(last.recordedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone });
  return (
    <p className="text-[13px] tabular-nums text-shell-muted sm:hidden">
      {sessionCount} {sessionCount === 1 ? 'session' : 'sessions'} · {distinctModulesCount}{' '}
      {distinctModulesCount === 1 ? 'game' : 'games'} · last played {lastDay}
    </p>
  );
}

/** Help for reading the graph, closed until it is asked for. */
function ReadGuide({ words, scale }: { words: GraphWords; scale: AnalyticsTimeScale }) {
  return (
    <details className="group rounded-[13px] border border-shell-border bg-white px-4 text-[14px] leading-[22px] text-shell-text sm:px-[21px]">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2.5 text-[14px] font-semibold [&::-webkit-details-marker]:hidden">
        <CircleHelp aria-hidden className="size-[18px] shrink-0 text-brand" strokeWidth={1.9} />
        <span className="flex-1">How to read this graph</span>
        <ChevronDownIcon className="size-4 shrink-0 text-shell-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-4 pb-5">
        <p>{words.meaning}</p>
        <ul className="space-y-3">
          <GuideRow icon={Dot} title={scale === 'year' ? 'Each dot is one month' : 'Each dot is one day'}>
            No dot means you did not play then. Tap a dot to see your games.
          </GuideRow>
          <GuideRow icon={TrendingUp} title="Line going up">{words.up}</GuideRow>
          <GuideRow icon={TrendingDown} title="Line going down">{words.down}</GuideRow>
        </ul>
        <p className="rounded-[10px] bg-shell-subtle px-3 py-2.5 text-[13px] leading-[20px]">
          Some days are harder than others. Look at the whole line, not at one dot. Your doctor can tell you what it means for you.
        </p>
      </div>
    </details>
  );
}

function GuideRow({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-shell-hover text-brand">
        <Icon className="size-[18px]" strokeWidth={Icon === Dot ? 7 : 2} />
      </span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="text-shell-muted">{children}</span>
      </span>
    </li>
  );
}

const NO_ROWS: StoredGameSessionRecord[] = [];

export function DoctorPatientAnalytics({
  patientId,
  patientName,
}: {
  patientId?: string;
  patientName: string;
}) {
  const timeZone = useMemo(() => resolvedTimeZone(), []);
  const [choice, setChoice] = useState<AnalyticsRangeChoice>('30d');
  const [period, setPeriod] = useState<StrictLocalPeriod>(() =>
    resolveStrictLocalPeriod({ timeZone }),
  );

  // Section A — Recent activity (lightweight summary only)
  const summaryLoad = useLoad<RangedPracticeSummary>(practiceSummaryPath(period, patientId));
  const summary = summaryLoad.data ?? null;
  const summaryLoading = summaryLoad.loading;
  const summaryError = summary || summaryLoading ? '' : 'Could not load your totals. Please try again.';

  // Section B — Recorded performance (detail-free fetch for 1 selected module)
  const [gameId, setGameId] = useState('');
  const [levelId, setLevelId] = useState('');
  const [selectedMetricId, setSelectedMetricId] = useState<AnalyticsMetricId | ''>('');
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [recentActivityOpen, setRecentActivityOpen] = useState(false);
  const [agg, setAgg] = useState<DailyAggMode>('pooled');
  const [scale, setScale] = useState<AnalyticsTimeScale>('week');

  useEffect(() => {
    if (!gameId && summary?.last?.gameId && isTherapyModuleId(summary.last.gameId)) {
      setGameId(summary.last.gameId);
    }
  }, [gameId, summary]);

  // Section B: rows without their details, once a module is selected
  const chartLoad = useLoad<SessionOverviewResponse>(
    gameId
      ? sessionOverviewPath(
          { gameId, levelId: levelId || undefined, from: period.startInclusive, to: period.endExclusive, includeDetail: false },
          patientId,
        )
      : null,
  );
  const chartRows = chartLoad.data?.sessions ?? NO_ROWS;
  const chartTruncated = chartLoad.data?.truncated ?? false;
  const chartLoaded = !chartLoad.loading;
  const chartError = gameId && chartLoaded && !chartLoad.data ? 'Could not load your graph. Please try again.' : '';

  const storedChartRows = useMemo(
    () => (gameId ? latestPeripheralStyleOnly(chartRows.map(toStored)) : []),
    [chartRows, gameId],
  );
  const scoringNote = useMemo(() => earlierScoringNote(chartRows), [chartRows]);
  const analytics = useMemo(
    () => buildGameSessionAnalytics(storedChartRows, { timeZone: period.timeZone }),
    [storedChartRows, period.timeZone],
  );
  const levelMode = Boolean(levelId);

  const levelResult = useMemo(() => {
    if (!levelMode || !chartLoaded || !gameId) return null;
    return buildLevelAnalytics({
      gameId,
      levelId,
      timeZone: period.timeZone,
      rows: storedChartRows,
    });
  }, [levelMode, chartLoaded, gameId, levelId, period.timeZone, storedChartRows]);

  const identityError = levelResult?.status === 'invalid';
  const hasPlays = Boolean(gameId) && chartLoaded && !levelMode && analytics.totals.sessionCount > 0;
  const chartsAllowed = Boolean(gameId) && sessionChartsAllowed(gameId, storedChartRows);
  const gazeUnsupported =
    Boolean(gameId) && chartLoaded && !levelMode && showGazeHoldUnsupported(gameId, storedChartRows);
  const showCharts = hasPlays && chartsAllowed;

  const availableMetrics = useMemo(
    () => (showCharts ? availableAnalyticsMetrics(gameId, storedChartRows) : []),
    [showCharts, gameId, storedChartRows],
  );

  // Keep selectedMetricId synchronized to one compatible metric
  useEffect(() => {
    if (availableMetrics.length === 0) {
      setSelectedMetricId('');
      return;
    }
    if (!selectedMetricId || !availableMetrics.some((m) => m.id === selectedMetricId)) {
      setSelectedMetricId(availableMetrics[0].id);
    }
  }, [availableMetrics, selectedMetricId]);

  const activeMetric =
    availableMetrics.find((m) => m.id === selectedMetricId) ?? availableMetrics[0] ?? null;

  const plotPoints = useMemo(
    () =>
      plotPointsForScale(storedChartRows, analytics.daily, scale, {
        from: period.from,
        to: period.to,
        timeZone: period.timeZone,
      }),
    [storedChartRows, analytics.daily, scale, period.from, period.to, period.timeZone],
  );

  const words = activeMetric ? graphWords(gameId, activeMetric.id) : null;
  const latest = activeMetric
    ? [...plotPoints].reverse().find((point) => dailyMetricPlotted(point, activeMetric.id, agg))
    : undefined;

  const recentActivityCards = summaryLoading ? (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 animate-pulse">
      {[0, 1, 2].map((i) => (
        <div key={i} className={CARD}>
          <div className="h-3.5 w-28 rounded bg-slate-200/80" />
          <div className="mt-3 h-7 w-14 rounded bg-slate-200/80" />
          <div className="mt-2 h-3 w-36 rounded bg-shell-hover" />
        </div>
      ))}
    </div>
  ) : summaryError ? (
    <div className={`${CARD} border-red-200 bg-red-50`}><p className="text-[13px] text-red-700">{summaryError}</p></div>
  ) : (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className={CARD}>
        <p className="text-[12px] font-semibold text-shell-muted">Games finished</p>
        <p className="mt-2 text-[24px] font-bold leading-none tabular-nums text-shell-text">{summary?.sessionCount ?? 0}</p>
        <p className="mt-2 text-[12px] text-shell-muted">In these dates</p>
      </div>
      <div className={CARD}>
        <p className="text-[12px] font-semibold text-shell-muted">Last played</p>
        <p className="mt-2 text-[18px] font-bold leading-tight text-shell-text">
          {summary?.last ? formatActivityDate(summary.last.recordedAt, period.timeZone) : '—'}
        </p>
        <p className="mt-2 truncate text-[12px] text-shell-muted">
          {summary?.last
            ? [summary.last.gameName, summary.last.levelId ? summary.last.levelName : ''].filter(Boolean).join(' · ')
            : 'No games in these dates'}
        </p>
      </div>
      <div className={CARD}>
        <p className="text-[12px] font-semibold text-shell-muted">Different games played</p>
        <p className="mt-2 text-[24px] font-bold leading-none tabular-nums text-shell-text">{summary?.distinctModulesCount ?? 0}</p>
        <p className="mt-2 truncate text-[12px] text-shell-muted">
          {summary && summary.playedModuleIds.length > 0 ? summary.playedModuleIds.map(moduleLabel).join(', ') : 'No games in these dates'}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-w-0 space-y-6 max-sm:space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-[21px] font-semibold text-shell-text">{patientId ? 'Analytics' : 'My progress'}</h1>
        </div>
        <DoctorPeriodControls
          tone={patientId ? 'doctor' : 'patient'}
          choice={choice}
          period={period}
          onChange={(nextChoice, nextPeriod) => {
            setChoice(nextChoice);
            setPeriod(nextPeriod);
          }}
        />
      </div>

      {!patientId && summary ? <PhoneSummary summary={summary} timeZone={period.timeZone} /> : null}

      {/* A. Recent activity */}
      {patientId ? (
        <section aria-labelledby="patient-recent-activity" className="space-y-3">
          <h2 id="patient-recent-activity" className="text-[16px] font-semibold text-shell-text">Recent activity</h2>
          {recentActivityCards}
        </section>
      ) : null}

      {/* B. Recorded performance */}
      <section aria-label="Recorded analytics" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 max-sm:hidden">
            {!patientId ? (
              <button
                type="button"
                onClick={() => setRecentActivityOpen((open) => !open)}
                aria-expanded={recentActivityOpen}
                aria-controls="patient-recent-activity-content"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-1 text-[13px] font-semibold text-shell-muted transition-colors hover:text-brand-hover"
              >
                Recent activity
                <ChevronDownIcon className={`size-4 transition-transform ${recentActivityOpen ? 'rotate-180' : dropdownHintStyles.chevronHint}`} />
              </button>
            ) : <span />}
            <button
              type="button"
              onClick={() => setMoreFiltersOpen((open) => !open)}
              aria-expanded={moreFiltersOpen}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-shell-border bg-white px-3 py-1.5 text-[12px] font-semibold text-shell-muted hover:bg-shell-subtle"
            >
              Filters
              <ChevronDownIcon
                className={`size-3.5 text-shell-muted transition-transform ${moreFiltersOpen ? 'rotate-180' : dropdownHintStyles.chevronHint}`}
              />
            </button>
          </div>

        {!patientId ? (
          <div id="patient-recent-activity-content" hidden={!recentActivityOpen} className="max-sm:hidden">
            {recentActivityCards}
          </div>
        ) : null}

        {/* Primary controls: Module + Metric */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 max-sm:gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-shell-muted">
            <span className="max-sm:sr-only">Game</span>
            <select
              value={gameId}
              onChange={(e) => {
                setGameId(e.target.value);
                setLevelId('');
                setSelectedMetricId('');
              }}
              className={`${FIELD} max-sm:min-h-[44px] max-sm:text-[14px]`}
            >
              <option value="">Choose a game</option>
              {ALL_MODULE_IDS.map((id) => (
                <option key={id} value={id}>
                  {GAME_CATALOG[id].name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => setMoreFiltersOpen((open) => !open)}
            aria-expanded={moreFiltersOpen}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[11px] border border-shell-border bg-white px-3 text-[13px] font-semibold text-shell-text sm:hidden"
          >
            {levelId ? 'Filters (1)' : 'Filters'}
            <ChevronDownIcon className={`size-3.5 text-shell-muted transition-transform ${moreFiltersOpen ? 'rotate-180' : ''}`} />
          </button>

          <label
            className={`flex flex-col gap-1.5 text-[13px] font-semibold text-shell-muted max-sm:col-span-2 ${
              moreFiltersOpen ? '' : 'max-sm:hidden'
            }`}
          >
            Show me
            <select
              value={activeMetric?.id ?? ''}
              onChange={(e) => setSelectedMetricId(e.target.value as AnalyticsMetricId)}
              disabled={levelMode || availableMetrics.length === 0}
              className={`${FIELD} disabled:bg-shell-subtle disabled:text-gray-400`}
            >
              {levelMode ? (
                <option value="">One level only</option>
              ) : gameId && !chartLoaded ? (
                <option value="">Loading…</option>
              ) : availableMetrics.length === 0 ? (
                <option value="">{gameId ? 'Nothing to show yet' : 'Choose a game first'}</option>
              ) : (
                availableMetrics.map((metric) => (
                  <option key={metric.id} value={metric.id}>
                    {graphWords(gameId, metric.id).title}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>

        {/* Secondary controls inside More filters */}
        {moreFiltersOpen ? (
          <div className="grid grid-cols-1 gap-3 rounded-[11px] border border-shell-border bg-gray-50/70 p-3.5 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-[12px] font-semibold text-shell-muted">
              Level
              <select
                value={levelId}
                onChange={(e) => setLevelId(e.target.value)}
                disabled={!gameId}
                className={`${FIELD} disabled:bg-shell-hover disabled:text-gray-400`}
              >
                <option value="">{gameId ? 'All levels' : 'Choose a game first'}</option>
                {levelsForTherapyModule(gameId).map((level) => (
                  <option key={level.id} value={level.id}>
                    {level.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-[12px] font-semibold text-shell-muted">
              If I play more than once a day
              <select
                value={agg}
                onChange={(e) => setAgg(e.target.value as DailyAggMode)}
                disabled={levelMode}
                className={`${FIELD} disabled:bg-shell-hover disabled:text-gray-400`}
              >
                <option value="pooled">Show my average</option>
                <option value="best">Show my best</option>
              </select>
            </label>

            <div className="flex flex-col gap-1.5 text-[12px] font-semibold text-shell-muted">
              <span>Show dots by</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Show a shorter time"
                  disabled={levelMode || scale === 'week'}
                  onClick={() => setScale((prev) => zoomInScale(prev))}
                  className="inline-flex size-[36px] cursor-pointer items-center justify-center rounded-[10px] border border-shell-border bg-white text-[0px] text-shell-text disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span aria-hidden="true" className="block h-px w-3 bg-current" />
                </button>
                <span className="min-w-[55px] text-center text-[13px] font-semibold text-shell-text">
                  {ANALYTICS_SCALE_LABEL[scale]}
                </span>
                <button
                  type="button"
                  aria-label="Show a longer time"
                  disabled={levelMode || scale === 'year'}
                  onClick={() => setScale((prev) => zoomOutScale(prev))}
                  className="inline-flex size-[36px] cursor-pointer items-center justify-center rounded-[10px] border border-shell-border bg-white text-[18px] text-shell-text disabled:cursor-not-allowed disabled:opacity-40"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {chartError ? <p className="text-[13px] text-red-600">{chartError}</p> : null}
        {chartTruncated ? (
          <p className="text-[13px] text-shell-muted">{TRUNCATED_HISTORY_NOTE}</p>
        ) : null}
        {scoringNote ? <p className="text-[13px] leading-[21px] text-shell-text">{scoringNote}</p> : null}
        {identityError ? (
          <p className="text-[13px] text-red-600">
            This level cannot be shown on its own right now.
          </p>
        ) : null}

        {!gameId ? (
          summaryLoading ? (
            <RecordedPerformanceSkeleton />
          ) : (
            <div className={`${CARD} text-center`}>
              <p className="text-[13px] font-semibold text-shell-text">
                {summary?.last ? 'Choose a game' : 'No games in these dates'}
              </p>
              <p className="mt-2 text-[13px] leading-[21px] text-shell-muted">
                {summary?.last
                  ? 'Your graph appears here. Each game has its own.'
                  : 'Your graph appears here after you finish a game.'}
              </p>
            </div>
          )
        ) : !chartLoaded ? (
          <RecordedPerformanceSkeleton />
        ) : levelMode ? (
          levelResult?.status === 'ok' ? (
            <LevelAnalyticsBody
              result={levelResult}
              rows={storedChartRows}
              showPatientHistory={false}
              showContext={false}
            />
          ) : null
        ) : gazeUnsupported ? (
          <div className={CARD}>
            <p className="text-[13px] leading-[21px] text-shell-muted">
              {GAZE_HOLD_UNSUPPORTED_MESSAGE}
            </p>
          </div>
        ) : hasPlays && !chartsAllowed ? (
          <div className={CARD}>
            <p className="text-[13px] leading-[21px] text-shell-muted">
              These games cannot be shown in one graph.
            </p>
          </div>
        ) : !showCharts || !activeMetric || !words ? (
          <div className={`${CARD} text-center`}>
            <p className="text-[13px] font-semibold text-shell-text">
              No games in these dates
            </p>
            <p className="mt-2 text-[13px] leading-[21px] text-shell-muted">
              You did not finish {moduleLabel(gameId)} in these dates. Choose another game or more days.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className={`${CARD} min-w-0 overflow-visible`}>
              <div className="mb-3 flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[16px] font-semibold text-shell-text break-words">{words.title}</h2>
                  <p className="mt-0.5 text-[13px] text-shell-muted">{words.goal}</p>
                </div>
                {latest ? (
                  <p className="shrink-0 text-right">
                    <span className="block text-[24px] font-semibold leading-none tabular-nums text-shell-text">
                      {graphValue(yValueForDaily(latest, activeMetric.id, agg), activeMetric.id)}
                    </span>
                    <span className="mt-1 block text-[12px] text-shell-muted">{formatPlotTooltip(latest.date, scale)}</span>
                  </p>
                ) : null}
              </div>
              <LineChart
                points={plotPoints}
                metric={activeMetric.id}
                agg={agg}
                color="#2c3e5c"
                scale={scale}
                unit={activeMetric.unit}
                yAxis={words.axis}
                formatValue={(value) => graphValue(value, activeMetric.id)}
              />
              {analytics.preliminary ? (
                <p className="mt-3 text-[12px] text-shell-muted">Only a few days so far. The graph says more as you play more.</p>
              ) : null}
            </div>
            <ReadGuide words={words} scale={scale} />
          </div>
        )}
      </section>


    </div>
  );
}
