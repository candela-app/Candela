'use client';

import { PRACTICE_REGULARITY, resolvedTimeZone, type HospitalInsights } from '@candela/shared';
import { useMemo, useState } from 'react';
import { AnswerCard, ShowAll } from '@/components/common/AnswerCard';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { plural } from '@/components/patient/PatientUi';
import { ColumnChart, NAVY } from '@/components/super-admin/Charts';
import { WeekdayChart, WeeksChart } from '@/components/super-admin/InsightCards';
import { Loaded } from '@/components/super-admin/Loaded';
import { ScreenHeading } from '@/components/super-admin/SuperAdminUi';
import { EmptyCard } from './AdminUi';
import { doctorDisplayName } from './admin-types';

const DOCTORS_SHOWN = 5;
/** With fewer sessions than this, there is no busiest day yet. */
const MIN_TIMED_SESSIONS = 20;
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PATIENTS = [{ label: 'Sparks', color: NAVY }];

export const hospitalInsightsPath = () => `/api/admin/insights?timeZone=${encodeURIComponent(resolvedTimeZone())}`;

export function AdminInsights({
  onOpenDoctor,
}: {
  onOpenDoctor: (doctorId: string) => void;
}) {
  const path = useMemo(hospitalInsightsPath, []);
  return (
    <>
      <ScreenHeading
        title="Insights"
        description="Your hospital at a glance. Games and results are visible only to the Spark and their doctor."
      />
      <Loaded<HospitalInsights> path={path}>
        {(data) =>
          data.patients === 0 ? (
            <EmptyCard>Graphs appear here once your hospital has Sparks.</EmptyCard>
          ) : (
            <Insights data={data} onOpenDoctor={onOpenDoctor} />
          )
        }
      </Loaded>
    </>
  );
}

function regularityAnswer(counts: number[]): string {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) return 'No Spark has opened their account yet';
  const top = counts.indexOf(Math.max(...counts));
  return top === 0 ? 'The largest group did not practise' : `The largest group practised ${PRACTICE_REGULARITY[top].label.toLowerCase()} days`;
}

function weekdayAnswer(weekdays: number[]): string {
  const total = weekdays.reduce((sum, count) => sum + count, 0);
  const top = Math.max(...weekdays);
  if (total === 0) return 'Nobody practised in the last 30 days';
  if (total < MIN_TIMED_SESSIONS) return 'Too little practice to see a busy day';
  return weekdays.filter((count) => count === top).length > 1 ? 'No single busiest day' : `${WEEKDAYS[weekdays.indexOf(top)]} is the busiest day`;
}

function practisingAnswer({ now, before }: HospitalInsights['practising']): string {
  if (now === before) return `${plural(now, 'Spark')} practised, the same as the week before`;
  return `${plural(now, 'Spark')} practised, ${before} the week before`;
}

function DoctorsCard({ data, onOpenDoctor }: { data: HospitalInsights; onOpenDoctor: (doctorId: string) => void }) {
  const [all, setAll] = useState(false);
  const busy = data.doctors.filter((doctor) => doctor.patients > 0);
  const free = data.doctors.length - busy.length;
  return (
    <AnswerCard
      topic="Doctors and their Sparks"
      answer={busy.length === 0 ? 'No Spark has a doctor yet' : `${plural(data.patients - data.withoutDoctor, 'Spark')} with ${plural(busy.length, 'doctor')}`}
    >
      {busy.length > 0 ? (
        <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">How many of each doctor’s Sparks practised in the last 7 days</p>
      ) : null}
      <ul className="mt-2">
        {(all ? busy : busy.slice(0, DOCTORS_SHOWN)).map((doctor) => (
          <li key={doctor.id}>
            <button
              type="button"
              onClick={() => onOpenDoctor(doctor.id)}
              className={`${styles.rowLink} w-full cursor-pointer py-2 text-left`}
            >
              <span className="flex items-baseline justify-between gap-3 text-[14px]">
                <span className="min-w-0 break-words">{doctorDisplayName(doctor.name)}</span>
                <span className="shrink-0 text-[13px] tabular-nums text-[var(--doc-muted)]">
                  <span className="font-semibold text-[var(--doc-text)]">{doctor.practising}</span> of {doctor.patients}
                </span>
              </span>
              <span aria-hidden className="mt-1 block h-2 overflow-hidden rounded-full bg-[var(--doc-primary-soft)]">
                <span className="block h-full rounded-full bg-[var(--doc-primary)]" style={{ width: `${(doctor.practising / doctor.patients) * 100}%` }} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      {busy.length > DOCTORS_SHOWN ? <ShowAll all={all} count={busy.length} onToggle={() => setAll(!all)} /> : null}
      {free > 0 ? (
        <p className="mt-2 text-[13px] text-[var(--doc-muted)]">
          {plural(free, 'doctor')} {free === 1 ? 'has' : 'have'} no Sparks.
        </p>
      ) : null}
    </AnswerCard>
  );
}

/** Patterns only. Totals and the daily graph are on Overview, and names are under Spark activity. */
function Insights({ data, onOpenDoctor }: { data: HospitalInsights; onOpenDoctor: (doctorId: string) => void }) {
  const [thisWeek] = data.weeks.slice(-1);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
      <div className="min-w-0 space-y-4 lg:space-y-5">
        <AnswerCard topic="Last 7 days" answer={practisingAnswer(data.practising)}>
          <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">Each week from Monday. The last week is not over yet.</p>
          <WeeksChart weeks={data.weeks} count="practised" empty="Nobody practised in the last 8 weeks." />
        </AnswerCard>
        <DoctorsCard data={data} onOpenDoctor={onOpenDoctor} />
        <AnswerCard topic="New Sparks" answer={`${thisWeek.joined} joined since Monday`}>
          <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">By the week they first opened their account</p>
          <WeeksChart weeks={data.weeks} count="joined" empty="No Sparks joined in the last 8 weeks." />
        </AnswerCard>
      </div>
      <div className="min-w-0 space-y-4 lg:space-y-5">
        <AnswerCard topic="How regularly they practise" answer={regularityAnswer(data.regularity)}>
          <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">Days with practice in the last 30</p>
          <ColumnChart
            series={PATIENTS}
            columns={PRACTICE_REGULARITY.map(({ label }, index) => ({
              id: label,
              label: index === 0 ? label : `${label} days`,
              short: label,
              values: [data.regularity[index]],
            }))}
          />
        </AnswerCard>
        <AnswerCard topic="Days of the week" answer={weekdayAnswer(data.weekdays)}>
          <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">Sessions in the last 30 days</p>
          <WeekdayChart weekdays={data.weekdays} />
        </AnswerCard>
      </div>
    </div>
  );
}
