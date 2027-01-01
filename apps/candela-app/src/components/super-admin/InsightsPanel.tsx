'use client';

import { CARE_REASONS, type PlatformInsights } from '@candela/shared';
import { useState } from 'react';
import { AnswerCard, ShowAll } from '@/components/common/AnswerCard';
import { GamesCard, TimesCard, weekAnswer } from '@/components/doctor/DoctorInsights';
import { useStaffAccess } from '@/lib/use-staff-access';
import { ColumnChart, GOLD, NAVY } from './Charts';
import { gameTitle } from './GamesPanel';
import { weekLabels } from './InsightCards';
import { Loaded } from './Loaded';
import { CareRow } from './OverviewParts';
import { superAdminPath } from './sections';
import { CountBars, ScreenHeading } from './SuperAdminUi';

const SHOWN = 5;
/** With fewer Sparks than this, "most" says little. */
const MIN_SPARKS = 5;

export const insightsPath = () =>
  `/api/super-admin/insights?timeZone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;

/** Only the reasons that fit someone, most urgent first. Each opens the call list with the same Sparks. */
export function CareList({ care }: { care: PlatformInsights['care'] }) {
  const canOpenList = useStaffAccess().can('patients');
  const shown = CARE_REASONS.filter(({ value }) => care[value] > 0);
  if (shown.length === 0) {
    return <p className="pb-2 text-[14px] text-[var(--doc-muted)]">Nobody needs a call right now.</p>;
  }
  return (
    <ul className="divide-y divide-[var(--doc-border)]">
      {shown.map(({ value, label, help }) => (
        <li key={value}>
          <CareRow
            count={care[value]}
            label={label}
            help={help}
            href={canOpenList ? `${superAdminPath('patients')}&care=${value}` : undefined}
          />
        </li>
      ))}
    </ul>
  );
}

function WeekCard({ data: { sessions, patients } }: { data: PlatformInsights }) {
  return (
    <AnswerCard topic="Last 7 days" answer={weekAnswer(sessions)}>
      <dl className="mt-4 grid grid-cols-2 gap-4">
        {[
          { label: 'Sessions', week: sessions },
          { label: 'Sparks practised', week: patients },
        ].map(({ label, week }) => (
          <div key={label}>
            <dt className="text-[13px] text-[var(--doc-muted)]">{label}</dt>
            <dd className="tabular-nums">
              <span className="text-[26px] font-semibold leading-8">{week.now}</span>
              <span className="ml-1.5 text-[13px] text-[var(--doc-muted)]">was {week.before}</span>
            </dd>
          </div>
        ))}
      </dl>
    </AnswerCard>
  );
}

function PlayedCard({ games }: { games: PlatformInsights['games'] }) {
  const [all, setAll] = useState(false);
  const played = games.filter((game) => game.sessions > 0).sort((a, b) => b.sessions - a.sessions);
  const unplayed = games.filter((game) => game.sessions === 0);
  return (
    <AnswerCard
      topic="Most played"
      answer={played.length === 0 ? 'No game was played in the last 30 days' : `${gameTitle(played[0].gameId)} is played the most`}
    >
      {played.length > 0 ? <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">Sessions in the last 30 days</p> : null}
      <CountBars
        rows={(all ? played : played.slice(0, SHOWN)).map((game) => ({ id: game.gameId, label: gameTitle(game.gameId), value: game.sessions }))}
      />
      {all && unplayed.length > 0 ? (
        <p className="mt-3 text-pretty text-[13px] text-[var(--doc-muted)]">
          Not played: {unplayed.map((game) => gameTitle(game.gameId)).join(', ')}
        </p>
      ) : null}
      {played.length > SHOWN || (played.length > 0 && unplayed.length > 0) ? (
        <ShowAll all={all} count={games.length} onToggle={() => setAll(!all)} />
      ) : null}
    </AnswerCard>
  );
}

function NewSparksCard({ data: { newPatients, joined } }: { data: PlatformInsights }) {
  const { now, before } = newPatients;
  return (
    <AnswerCard topic="New Sparks" answer={`${now} joined in the last 7 days, ${before} the week before`}>
      <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">Each week from Monday. The last week is not over yet.</p>
      <ColumnChart
        series={[
          { label: 'Invited', color: NAVY },
          { label: 'Joined directly', color: GOLD },
        ]}
        columns={joined.map((week) => ({ ...weekLabels(week.weekStart), values: [week.hospital, week.direct] }))}
        empty="No Sparks joined in the last 8 weeks."
      />
    </AnswerCard>
  );
}

function CitiesCard({ data: { places, otherPlaces, placeNotGiven } }: { data: PlatformInsights }) {
  const [all, setAll] = useState(false);
  const known = places.reduce((sum, place) => sum + place.patients, otherPlaces);
  const [first, second] = places;
  const answer =
    places.length === 0
      ? 'No Spark has given a city yet'
      : known >= MIN_SPARKS && first.patients > (second?.patients ?? 0)
        ? `The most are in ${first.name}`
        : `Spread over ${places.length === 1 && !otherPlaces ? 'one city' : 'several cities'}`;
  const notes = [otherPlaces ? `Other cities: ${otherPlaces}` : '', placeNotGiven ? `City not given: ${placeNotGiven}` : ''].filter(Boolean);
  return (
    <AnswerCard topic="Where Sparks live" answer={answer}>
      <CountBars rows={(all ? places : places.slice(0, SHOWN)).map(({ name, patients }) => ({ id: name, label: name, value: patients }))} />
      {notes.length > 0 ? <p className="mt-3 text-[13px] text-[var(--doc-muted)]">{notes.join(' · ')}</p> : null}
      {places.length > SHOWN ? <ShowAll all={all} count={places.length} onToggle={() => setAll(!all)} /> : null}
    </AnswerCard>
  );
}

function AgesCard({ ages }: { ages: PlatformInsights['ages'] }) {
  const groups = ages.filter(({ label }) => /\d/.test(label));
  const known = groups.reduce((sum, age) => sum + age.patients, 0);
  const top = Math.max(0, ...groups.map((age) => age.patients));
  const largest = groups.filter((age) => age.patients === top);
  return (
    <AnswerCard
      topic="Age"
      answer={known === 0 ? 'No dates of birth yet' : known < MIN_SPARKS || largest.length > 1 ? 'Different ages' : `The largest group is ${largest[0].label}`}
    >
      <ColumnChart
        series={[{ label: 'Sparks', color: NAVY }]}
        columns={ages.map((age) => ({ id: age.label, label: age.label, short: age.label, values: [age.patients] }))}
      />
    </AnswerCard>
  );
}

function Insights({ data }: { data: PlatformInsights }) {
  const { isSuperAdmin } = useStaffAccess();
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
      {/* Super Admin has this list on the overview. */}
      {isSuperAdmin ? null : (
        <AnswerCard
          topic="Sparks to take care of"
          answer={String(Object.values(data.care).reduce((sum, value) => sum + value, 0))}
          className="lg:col-span-2"
        >
          <CareList care={data.care} />
        </AnswerCard>
      )}
      <div className="min-w-0 space-y-4 lg:space-y-5">
        <WeekCard data={data} />
        <PlayedCard games={data.games} />
        <CitiesCard data={data} />
        <AgesCard ages={data.ages} />
      </div>
      <div className="min-w-0 space-y-4 lg:space-y-5">
        <NewSparksCard data={data} />
        <GamesCard games={data.games} />
        <TimesCard times={data} />
      </div>
    </div>
  );
}

export function InsightsPanel() {
  return (
    <>
      <ScreenHeading title="Insights" description="What works in Kandela. Totals only, without names." />
      <Loaded<PlatformInsights> path={insightsPath()}>{(data) => <Insights data={data} />}</Loaded>
    </>
  );
}
