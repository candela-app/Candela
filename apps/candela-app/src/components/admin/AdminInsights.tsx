'use client';

import { PRACTICE_REGULARITY, resolvedTimeZone, type HospitalInsights } from '@candela/shared';
import { Activity, Stethoscope, UserPlus, Users } from 'lucide-react';
import { useMemo } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { BarChart, ColumnChart, NAVY, NEUTRAL } from '@/components/super-admin/Charts';
import { InsightCard, WeekdayChart, WeeksChart, comparedWithBefore } from '@/components/super-admin/InsightCards';
import { Loaded } from '@/components/super-admin/Loaded';
import { PATIENTS_DETAIL, PracticeChart, PracticeTable } from '@/components/super-admin/PracticeChart';
import { StatCard } from '@/components/super-admin/StatCard';
import { EmptyCard, PageHeading } from './AdminUi';
import { PracticeStatusRing } from './AdminPatientActivity';
import { doctorDisplayName, type AdminSection } from './admin-types';

const DOCTORS_SHOWN = 10;
const PATIENTS = [{ label: 'Sparks', color: NAVY }];

export const hospitalInsightsPath = () => `/api/admin/insights?timeZone=${encodeURIComponent(resolvedTimeZone())}`;

export function AdminInsights({
  onOpenSection,
  onOpenDoctor,
}: {
  onOpenSection: (section: AdminSection) => void;
  onOpenDoctor: (doctorId: string) => void;
}) {
  const path = useMemo(hospitalInsightsPath, []);
  return (
    <>
      <PageHeading
        title="Insights"
        description="Your hospital at a glance. Games and results are visible only to the Spark and their doctor."
      />
      <Loaded<HospitalInsights> path={path}>
        {(data) =>
          data.patients === 0 ? (
            <EmptyCard>Graphs appear here once your hospital has Sparks.</EmptyCard>
          ) : (
            <Insights data={data} onOpenSection={onOpenSection} onOpenDoctor={onOpenDoctor} />
          )
        }
      </Loaded>
    </>
  );
}

function Insights({
  data,
  onOpenSection,
  onOpenDoctor,
}: {
  data: HospitalInsights;
  onOpenSection: (section: AdminSection) => void;
  onOpenDoctor: (doctorId: string) => void;
}) {
  const busy = data.doctors.filter((doctor) => doctor.patients > 0);
  const free = data.doctors.length - busy.length;
  const [thisWeek] = data.weeks.slice(-1);
  const notes = [
    busy.length > DOCTORS_SHOWN ? `${DOCTORS_SHOWN} of ${busy.length} doctors with Sparks are shown.` : '',
    free > 0 ? `${free} ${free === 1 ? 'doctor has' : 'doctors have'} no Sparks.` : '',
    data.withoutDoctor > 0 ? `${data.withoutDoctor} ${data.withoutDoctor === 1 ? 'Spark has' : 'Sparks have'} no doctor.` : '',
  ].filter(Boolean);

  return (
    <>
      <div className={styles.overviewMetricsGrid}>
        <StatCard label="Sparks practising this week" value={data.practising.now} note={comparedWithBefore(data.practising)} icon={Activity} />
        <StatCard label="Sparks" value={data.patients} note={`${data.withoutDoctor} without a doctor`} icon={Users} />
        <StatCard label="Doctors" value={data.doctors.length} note={`${busy.length} with Sparks`} icon={Stethoscope} />
        <StatCard label="Joined since Monday" value={thisWeek.joined} note="Opened their account" icon={UserPlus} />
      </div>

      <InsightCard title="Practice each day" description="Sessions in the last 30 days">
        <PracticeChart days={data.days} detail={PATIENTS_DETAIL} />
        <PracticeTable days={data.days} detail={PATIENTS_DETAIL} />
      </InsightCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <InsightCard
          title="Who is practising"
          description="Every Spark, by their last practice"
          action={
            <button
              type="button"
              onClick={() => onOpenSection('activity')}
              className="shrink-0 cursor-pointer text-[13px] font-semibold text-[var(--doc-primary)] hover:underline"
            >
              See names
            </button>
          }
        >
          <PracticeStatusRing counts={data.statuses} />
        </InsightCard>
        <InsightCard title="Sparks of each doctor" description="And how many of them practised in the last 7 days">
          <BarChart
            series={[
              { label: 'Practised', color: NAVY },
              { label: 'Did not practise', color: NEUTRAL },
            ]}
            rows={busy.slice(0, DOCTORS_SHOWN).map((doctor) => ({
              id: doctor.id,
              label: doctorDisplayName(doctor.name),
              values: [doctor.practising, doctor.patients - doctor.practising],
              onOpen: () => onOpenDoctor(doctor.id),
            }))}
            empty="No Spark has a doctor yet."
          />
          {notes.length > 0 ? (
            <p className="mt-4 border-t border-[var(--doc-border)] pt-3 text-[12px] text-[var(--doc-muted)]">{notes.join(' ')}</p>
          ) : null}
        </InsightCard>
        <InsightCard title="How regularly Sparks practise" description="Days with practice in the last 30, for Sparks who opened their account">
          <ColumnChart
            series={PATIENTS}
            columns={PRACTICE_REGULARITY.map(({ label }, index) => ({
              id: label,
              label: index === 0 ? label : `${label} days`,
              short: label,
              values: [data.regularity[index]],
            }))}
            empty="No Spark has opened their account yet."
          />
        </InsightCard>
        <InsightCard title="Busiest days of the week" description="Sessions in the last 30 days">
          <WeekdayChart weekdays={data.weekdays} />
        </InsightCard>
        <InsightCard title="Sparks practising each week" description="At least once in the week. The last week is not over yet.">
          <WeeksChart weeks={data.weeks} count="practised" empty="Nobody practised in the last 8 weeks." />
        </InsightCard>
        <InsightCard title="New Sparks each week" description="By the day they first opened their account">
          <WeeksChart weeks={data.weeks} count="joined" empty="No Sparks joined in the last 8 weeks." />
        </InsightCard>
      </div>
    </>
  );
}
