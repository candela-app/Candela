'use client';

import {
  ALL_MODULE_IDS,
  GAME_CATALOG,
  GAZE_HOLD_UNSUPPORTED_MESSAGE,
  INSIGHT_ACCURACY_POINTS,
  INSIGHT_TIME_SHARE,
  insightDayLabel,
  insightPresetRange,
  isTherapyModuleId,
  resolveStrictLocalPeriod,
  resolvedTimeZone,
  type GameAnalytics,
  type GameLevel,
  type GameMeasure,
  type GameSessionItem,
  type InsightVerdict,
  type StrictLocalPeriod,
} from '@candela/shared';
import { ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyCard, FIELD } from '@/components/admin/AdminUi';
import { LoadedPart } from '@/components/super-admin/Loaded';
import { DownloadReport } from '@/components/shared/SaveButtons';
import { fileName } from '@/lib/report-pdf';
import { useLoad } from '@/lib/use-load';
import styles from './DoctorDashboard.module.css';
import { GameReport } from './ProgressReports';
import { DoctorPeriodControls, type AnalyticsRangeChoice } from './DoctorPeriodControls';
import {
  FOCUS,
  SessionChart,
  Sparkline,
  MARKS_SHOWN,
  VERDICTS,
  VerdictPill,
  beforeAndNow,
  ColourKey,
  DotsNote,
  measureFormat,
  percent,
  plural,
  seconds,
  settingMarks,
  type ChartPoint,
} from './ProgressCharts';

const ALL_LEVELS = 'all';
const SESSIONS_SHOWN = 5;
const MUTED = 'text-[13px] leading-[20px] text-[var(--doc-muted)]';
const CARD = `${styles.card} min-w-0 p-4 sm:p-6`;
const PRESETS = ['7d', '30d', '90d'] as const;

/** What a link asked to show. Anything unknown is ignored, so the page opens as usual. */
export interface AnalyticsStart {
  gameId: string | null;
  levelId: string | null;
  days: string | null;
}

const SESSION_GRID = 'grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_18px] items-center gap-3';

const levelKey = (level: GameLevel) => level.levelId ?? '';

/** One game of one patient, one level at a time. Insights is the place for the patient as a whole. */
export function DoctorGameAnalytics({ patientId, patientName, start }: { patientId: string; patientName: string; start: AnalyticsStart }) {
  const timeZone = useMemo(() => resolvedTimeZone(), []);
  const [choice, setChoice] = useState<AnalyticsRangeChoice>(() => PRESETS.find((preset) => preset === `${start.days}d`) ?? '30d');
  const [period, setPeriod] = useState<StrictLocalPeriod>(() =>
    resolveStrictLocalPeriod({
      ...insightPresetRange(choice === 'custom' ? '30d' : choice, new Date().toISOString(), timeZone),
      timeZone,
    }),
  );
  // Empty until chosen: the server then picks the game played last.
  const [gameId, setGameId] = useState<string>(start.gameId && isTherapyModuleId(start.gameId) ? start.gameId : '');
  const [level, setLevel] = useState<string | null>(start.levelId);
  const path = useMemo(() => {
    const query = new URLSearchParams({ from: period.from, to: period.to, timeZone });
    if (gameId) query.set('game', gameId);
    return `/api/doctors/me/patients/${patientId}/game-analytics?${query}`;
  }, [patientId, gameId, period.from, period.to, timeZone]);

  const load = useLoad<GameAnalytics>(path, { keepPrevious: true });
  const isWaiting = (data: GameAnalytics) =>
    data.from !== period.from || data.to !== period.to || (gameId !== '' && data.gameId !== gameId);
  const { data } = load;

  if (data?.games.length === 0) return <EmptyCard>Results appear here once the Spark has finished a game.</EmptyCard>;
  return (
    <div className="space-y-4 text-[var(--doc-text)]">
      <h2 className="sr-only">Analytics</h2>
      <div className="flex flex-wrap items-start gap-2 sm:gap-3">
        {data ? (
          <GameAndLevel
            data={data}
            gameId={gameId || (data.gameId ?? '')}
            level={level}
            onGame={(next) => {
              setGameId(next);
              setLevel(null);
            }}
            onLevel={setLevel}
          />
        ) : null}
        <DoctorPeriodControls
          choice={choice}
          period={period}
          onChange={(nextChoice, nextPeriod) => {
            setChoice(nextChoice);
            setPeriod(nextPeriod);
          }}
        />
        {data ? <Report data={data} patientName={patientName} level={level} disabled={isWaiting(data)} /> : null}
      </div>
      <LoadedPart<GameAnalytics> load={load}>
        {(shown) => (
          <div aria-busy={isWaiting(shown)} className={`space-y-4 transition-opacity ${isWaiting(shown) ? 'opacity-50' : ''}`}>
            <Game data={shown} level={level} onLevel={setLevel} />
          </div>
        )}
      </LoadedPart>
    </div>
  );
}

/** The level to show: the chosen one, or the one played last. */
function chosenLevel({ levels }: GameAnalytics, level: string | null) {
  return {
    all: level === ALL_LEVELS && levels.length > 1,
    shown: levels.find((item) => levelKey(item) === level) ?? levels[0],
  };
}

function Report({
  data,
  patientName,
  level,
  disabled,
}: {
  data: GameAnalytics;
  patientName: string;
  level: string | null;
  /** True while results for another choice are loading. */
  disabled: boolean;
}) {
  const { all, shown } = chosenLevel(data, level);
  if (!shown) return null;
  return (
    <DownloadReport
      iconOnPhone
      name={fileName(patientName, data.gameName ?? '', all ? 'all levels' : shown.levelName, data.to)}
      disabled={disabled}
    >
      <GameReport data={data} levels={all ? data.levels : [shown]} patientName={patientName} />
    </DownloadReport>
  );
}

function GameAndLevel({
  data,
  gameId,
  level,
  onGame,
  onLevel,
}: {
  data: GameAnalytics;
  gameId: string;
  level: string | null;
  onGame: (gameId: string) => void;
  onLevel: (level: string) => void;
}) {
  const played = data.games.filter((game) => game.sessions > 0);
  const earlier = data.games.filter((game) => game.sessions === 0);
  const never = ALL_MODULE_IDS.filter((id) => !data.games.some((game) => game.gameId === id));
  const { levels } = data;
  const { all, shown } = chosenLevel(data, level);
  return (
    <>
      <select
        aria-label="Game"
        value={gameId}
        onChange={(event) => onGame(event.target.value)}
        className={`${FIELD} min-w-[200px] flex-1 font-semibold max-sm:basis-full`}
      >
        {played.length > 0 ? (
          <optgroup label="Played in this period">
            {played.map((game) => (
              <option key={game.gameId} value={game.gameId}>
                {game.gameName} ({game.sessions})
              </option>
            ))}
          </optgroup>
        ) : null}
        {earlier.length > 0 ? (
          <optgroup label="Played earlier">
            {earlier.map((game) => (
              <option key={game.gameId} value={game.gameId}>
                {game.gameName} (last on {insightDayLabel(game.lastPlayed)})
              </option>
            ))}
          </optgroup>
        ) : null}
        {never.length > 0 ? (
          <optgroup label="Never played">
            {never.map((id) => (
              <option key={id} value={id}>
                {GAME_CATALOG[id].name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
      {levels.length > 0 ? (
        <select
          aria-label="Level"
          value={all ? ALL_LEVELS : levelKey(shown)}
          onChange={(event) => onLevel(event.target.value)}
          className={`${FIELD} min-w-[130px] flex-1 font-semibold sm:min-w-[200px]`}
        >
          {levels.map((item) => (
            <option key={levelKey(item)} value={levelKey(item)}>
              {item.levelName} ({item.sessions.length})
            </option>
          ))}
          {levels.length > 1 ? <option value={ALL_LEVELS}>All levels in a list</option> : null}
        </select>
      ) : null}
    </>
  );
}

function Game({ data, level, onLevel }: { data: GameAnalytics; level: string | null; onLevel: (level: string) => void }) {
  const { levels } = data;
  const { all, shown } = chosenLevel(data, level);
  const lastPlayed = data.games.find((game) => game.gameId === data.gameId)?.lastPlayed;

  return (
    <>
      {data.gameId === 'computer_vision' && levels.length > 0 ? <p className={MUTED}>{GAZE_HOLD_UNSUPPORTED_MESSAGE}</p> : null}
      {!shown ? (
        <EmptyCard>
          {data.gameName} was not played in this period.
          {lastPlayed ? ` It was last played on ${insightDayLabel(lastPlayed)}. Choose a longer period to see it.` : ''}
        </EmptyCard>
      ) : all ? (
        <AllLevels levels={levels} onLevel={onLevel} />
      ) : (
        <Level key={`${data.gameId}|${levelKey(shown)}|${data.from}|${data.to}`} level={shown} data={data} />
      )}

      {data.scoringNote ? <p className={MUTED}>{data.scoringNote}</p> : null}
      {data.otherVersionSessions > 0 ? (
        <p className={MUTED}>
          {plural(data.otherVersionSessions, 'session')} of the other version of this game {data.otherVersionSessions === 1 ? 'is' : 'are'} not
          shown here, because the two versions practise different skills. They are under Sessions.
        </p>
      ) : null}
      {data.truncated ? <p className={MUTED}>This is a very long history. Only the newest sessions are counted here.</p> : null}
    </>
  );
}

function AllLevels({ levels, onLevel }: { levels: GameLevel[]; onLevel: (level: string) => void }) {
  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-2">
        <h3 className="text-[16px] font-semibold">All levels</h3>
        <ColourKey />
      </div>
      <p className={MUTED}>Each level is compared only with itself, because levels are not equally hard. Choose one to open it.</p>
      <ul className="mt-3 divide-y divide-[var(--doc-border)]">
        {levels.map((level) => (
          <li key={levelKey(level)}>
            <button
              type="button"
              onClick={() => onLevel(levelKey(level))}
              className={`grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-md py-3 text-left text-[13px] hover:bg-[var(--doc-surface-subtle)] md:grid-cols-[minmax(0,1.6fr)_110px_minmax(0,1fr)_minmax(0,1fr)_150px] ${FOCUS}`}
            >
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold">{level.levelName}</span>
                <span className="block text-[12px] text-[var(--doc-muted)]">{plural(level.sessions.length, 'session')}</span>
              </span>
              <span className="hidden md:block">
                <Sparkline progress={level} />
              </span>
              <span className="order-1 col-span-2 tabular-nums md:order-none md:col-span-1">
                <span className="font-semibold">{beforeAndNow(percent(level.before.accuracy), percent(level.now.accuracy))}</span>
                <span className="ml-1.5 text-[12px] text-[var(--doc-muted)] md:ml-0 md:block">{level.accuracyLabel}</span>
              </span>
              <span className="order-1 col-span-2 tabular-nums md:order-none md:col-span-1">
                <span className="font-semibold">{beforeAndNow(seconds(level.before.timeSec), seconds(level.now.timeSec))}</span>
                <span className="ml-1.5 text-[12px] text-[var(--doc-muted)] md:ml-0 md:block">{level.timeLabel}</span>
              </span>
              <VerdictPill verdict={level.verdict} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Level({ level, data }: { level: GameLevel; data: GameAnalytics }) {
  const measured = level.points.some((point) => point.accuracy != null || point.timeSec != null);
  const changes = settingMarks(level);
  const marks = changes.length > MARKS_SHOWN ? [] : changes;
  const values = (read: (index: number) => number | null): ChartPoint[] =>
    level.points.map((point, index) => ({ ...point, value: read(index) }));

  return (
    <>
      {measured ? (
        <section className={CARD}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h3 className="sr-only">
              {data.gameName}, {level.levelName}
            </h3>
            <VerdictPill verdict={level.verdict} />
            <p className={MUTED}>
              {plural(level.now.sessions, 'session')}, {level.before.sessions} in the period before.
              {level.inPlan ? '' : ' Not in the plan.'}
            </p>
            {/* The other results are clear from the numbers below. */}
            {level.verdict === 'settings' || level.verdict === 'few' ? (
              <p className={`max-w-[60ch] basis-full text-pretty ${MUTED}`}>{VERDICTS[level.verdict].help}</p>
            ) : null}
          </div>

          <SessionChart
            title={level.accuracyLabel}
            picture={`${data.gameName}, ${level.levelName}`}
            points={values((index) => level.points[index].accuracy)}
            period={data}
            format={percent}
            unit="%"
            full
            verdict={level.verdict}
            before={level.before.accuracy}
            now={level.now.accuracy}
            better="higher"
            marks={marks}
            headline
          />
          <SessionChart
            title={level.timeLabel}
            picture={`${data.gameName}, ${level.levelName}`}
            points={values((index) => level.points[index].timeSec)}
            period={data}
            format={seconds}
            unit="s"
            verdict={level.verdict}
            before={level.before.timeSec}
            now={level.now.timeSec}
            better="lower"
            marks={marks}
            headline
          />
          {changes.length > MARKS_SHOWN ? (
            <p className={`mt-3 ${MUTED}`}>The settings changed on {changes.length} days. Each session below shows its own.</p>
          ) : changes.length > 0 ? (
            <div className="mt-3 text-[13px] leading-[20px]">
              <p className="flex items-center gap-2 font-semibold">
                <span aria-hidden className="h-4 border-l-2 border-dashed border-[var(--doc-highlight)]" />
                Settings changed
              </p>
              <ul>
                {changes.map((change) => (
                  <li key={change.day}>
                    {insightDayLabel(change.day)}: {change.lines.join(', ')}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <details className="mt-4 text-[13px]">
            <summary className={`w-fit cursor-pointer font-semibold text-[var(--doc-primary)] ${FOCUS}`}>How to read this</summary>
            <ul className={`mt-2 max-w-[72ch] list-disc space-y-1 pl-5 ${MUTED}`}>
              <li>
                <DotsNote />
              </li>
              <li>Green under the line: better than before, or about the same. Gold: worse. Grey: not compared.</li>
              <li>The darker part on the left is the period before: the same number of days. The large numbers are the averages, before and now.</li>
              <li>Higher is better for accuracy. Shorter is better for time.</li>
              <li>
                Better or lower needs a change of at least {INSIGHT_ACCURACY_POINTS} points in accuracy, or {INSIGHT_TIME_SHARE * 100}% in time.
              </li>
              <li>These are game results. They are not a medical test.</li>
              {level.points.some((point) => point.earlier) ? <li>Hollow dots use the earlier scoring and are not in the averages.</li> : null}
            </ul>
          </details>
        </section>
      ) : null}

      {level.measures.length > 0 ? (
        <details className={`${styles.card} group/more min-w-0`}>
          <summary className={`flex cursor-pointer list-none items-center justify-between gap-3 rounded-[inherit] px-4 py-4 sm:px-6 ${FOCUS}`}>
            <span>
              <span className="block text-[16px] font-semibold">More measures</span>
              <span className={MUTED}>{level.measures.map((measure) => measure.label).join(', ')}</span>
            </span>
            <ChevronDown aria-hidden className="size-[18px] shrink-0 text-[var(--doc-muted)] transition-transform group-open/more:rotate-180" />
          </summary>
          <div className="grid gap-x-10 gap-y-6 px-4 pb-6 sm:px-6 lg:grid-cols-2">
            {level.measures.map((measure) => (
              <Measure key={measure.id} picture={`${data.gameName}, ${level.levelName}`} verdict={level.verdict} measure={measure} points={values((index) => measure.values[index])} data={data} />
            ))}
          </div>
        </details>
      ) : null}

      <Sessions level={level} />
    </>
  );
}

function Measure({
  measure,
  picture,
  verdict,
  points,
  data,
}: {
  measure: GameMeasure;
  picture: string;
  verdict: InsightVerdict;
  points: ChartPoint[];
  data: GameAnalytics;
}) {
  return (
    <div className="min-w-0">
      <SessionChart
        title={measure.label}
        picture={picture}
        points={points}
        period={data}
        format={measureFormat(measure)}
        unit={measure.unit}
        verdict={verdict}
        before={measure.before}
        now={measure.now}
        better={measure.better}
      />
      <p className="mt-1 text-pretty text-[12px] leading-[18px] text-[var(--doc-muted)]">{measure.meaning}</p>
    </div>
  );
}

function Sessions({ level }: { level: GameLevel }) {
  const [all, setAll] = useState(false);
  const rows = all ? level.sessions : level.sessions.slice(0, SESSIONS_SHOWN);
  return (
    <section className={CARD}>
      <h3 className="text-[16px] font-semibold">
        Sessions <span className="font-medium tabular-nums text-[var(--doc-muted)]">{level.sessions.length}</span>
      </h3>
      <div aria-hidden className={`mt-2 ${SESSION_GRID} border-b border-[var(--doc-border)] pb-2 text-[12px] text-[var(--doc-muted)]`}>
        <span>Date</span>
        <span>{level.accuracyLabel}</span>
        <span>{level.timeLabel}</span>
        <span />
      </div>
      <ul className="divide-y divide-[var(--doc-border)]">
        {rows.map((session) => (
          <SessionRow key={session.id} session={session} level={level} />
        ))}
      </ul>
      {level.sessions.length > SESSIONS_SHOWN ? (
        <button type="button" onClick={() => setAll(!all)} className={`${styles.secondaryBtn} mt-3`}>
          {all ? 'Show fewer' : `Show all ${level.sessions.length}`}
        </button>
      ) : null}
    </section>
  );
}

function SessionRow({ session, level }: { session: GameSessionItem; level: GameLevel }) {
  const [open, setOpen] = useState(false);
  const time = new Date(session.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`w-full cursor-pointer ${SESSION_GRID} rounded-md py-2.5 text-left text-[13px] tabular-nums hover:bg-[var(--doc-surface-subtle)] ${FOCUS}`}
      >
        <span>
          <span className="font-semibold">{insightDayLabel(session.day)}</span>, {time}
          {session.earlier ? <span className="block text-[12px] text-[var(--doc-muted)]">Earlier scoring</span> : null}
        </span>
        <span aria-label={`${level.accuracyLabel} ${percent(session.accuracy)}`}>{percent(session.accuracy)}</span>
        <span aria-label={`${level.timeLabel} ${seconds(session.timeSec)}`}>{seconds(session.timeSec)}</span>
        <ChevronDown aria-hidden className={`size-[18px] text-[var(--doc-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? (
        <dl className="mb-3 grid gap-x-8 gap-y-1.5 rounded-lg bg-[var(--doc-surface-subtle)] px-4 py-3 text-[13px] sm:grid-cols-2">
          {session.counts.map((line) => (
            <Detail key={line.label} label={line.label} value={`${line.count}${line.rate == null ? '' : ` (${Math.round(line.rate)}%)`}`} />
          ))}
          {session.durationSec != null ? <Detail label="Playing time" value={seconds(session.durationSec)} /> : null}
          {session.settings.map((setting) => (
            <Detail key={setting.label} label={setting.label} value={setting.value} />
          ))}
          {session.notices.map((notice) => (
            <p key={notice} className="text-[var(--doc-muted)] sm:col-span-2">
              {notice}
            </p>
          ))}
        </dl>
      ) : null}
    </li>
  );
}

const Detail = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-3">
    <dt className="text-[var(--doc-muted)]">{label}</dt>
    <dd className="font-semibold tabular-nums">{value}</dd>
  </div>
);
