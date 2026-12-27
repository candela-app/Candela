'use client';

import { RETENTION_WEEKS, type PlatformActivity } from '@candela/shared';
import { PageHeading, TABLE_HEAD } from '@/components/admin/AdminUi';
import { formatDate } from '@/components/admin/admin-types';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { NEUTRAL, RingChart, STEPS } from './Charts';
import { Loaded } from './Loaded';
import { PATIENTS_DETAIL, PracticeChart, PracticeTable } from './PracticeChart';
import { StatCard } from './StatCard';

export const activityPath = () =>
  `/api/super-admin/activity?timeZone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;

const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

export function ActivityPanel() {
  return (
    <>
      <PageHeading title="Platform activity" description="How often Sparks practise, across all of Kandela. No results or scores." />
      <Loaded<PlatformActivity> path={activityPath()}>
        {({ days, groups, sessionsLast7Days, retention }) => (
          <>
            <div className={styles.overviewMetricsGrid}>
              <StatCard
                label="Practised in the last 7 days"
                value={groups.last7Days}
                note={
                  groups.last7Days > 0
                    ? `${(sessionsLast7Days / groups.last7Days).toFixed(1)} sessions each on average`
                    : 'No sessions this week'
                }
              />
              <StatCard label="Last practised 7 to 30 days ago" value={groups.last30Days} />
              <StatCard label="No practice for over 30 days" value={groups.longer} />
              <StatCard label="Never practised" value={groups.never} note="Has an account, but no session yet" />
            </div>

            <section className={`${styles.card} p-4 sm:p-6`}>
              <h2 className="text-[16px] font-semibold">When Sparks last practised</h2>
              <RingChart
                unit="Sparks"
                parts={[
                  { label: 'In the last 7 days', value: groups.last7Days, color: STEPS[0] },
                  { label: '7 to 30 days ago', value: groups.last30Days, color: STEPS[1] },
                  { label: 'Over 30 days ago', value: groups.longer, color: STEPS[2] },
                  { label: 'Never', value: groups.never, color: NEUTRAL },
                ]}
              />
            </section>

            <section className={`${styles.card} p-4 sm:p-6`}>
              <h2 className="text-[16px] font-semibold">Practice sessions per day</h2>
              <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">Last 30 days</p>
              <PracticeChart days={days} detail={PATIENTS_DETAIL} />
              <PracticeTable days={days} detail={PATIENTS_DETAIL} />
            </section>

            <section className={`${styles.card} overflow-hidden`}>
              <div className="p-4 sm:p-6">
                <h2 className="text-[16px] font-semibold">Do new Sparks keep practising?</h2>
                <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">
                  Sparks grouped by the week their trial started, and how many practised in each later week.
                </p>
              </div>
              {retention.length === 0 ? (
                <p className="border-t border-[var(--doc-border)] p-8 text-center text-[13px] text-[var(--doc-muted)]">
                  No trials started in the last 8 weeks.
                </p>
              ) : (
                <div className="overflow-x-auto border-t border-[var(--doc-border)]">
                  <table className="w-full sm:min-w-[520px] text-left text-[13px]">
                    <thead className={TABLE_HEAD}>
                      <tr>
                        <th scope="col" className="px-5 py-3 max-sm:px-3 font-semibold">Week starting</th>
                        <th scope="col" className="px-5 py-3 max-sm:px-3 text-right font-semibold">New Sparks</th>
                        {RETENTION_WEEKS.map((week) => (
                          <th key={week} scope="col" className="px-5 py-3 max-sm:px-3 text-right font-semibold">
                            Week {week}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--doc-border)] tabular-nums">
                      {retention.map((row) => (
                        <tr key={row.weekStart}>
                          <td className="px-5 py-3 max-sm:px-3">{formatDate(`${row.weekStart}T00:00:00`)}</td>
                          <td className="px-5 py-3 max-sm:px-3 text-right">{row.patients}</td>
                          {row.returned.map((returned, index) => (
                            <td
                              key={RETENTION_WEEKS[index]}
                              className="px-5 py-3 max-sm:px-3 text-right"
                              // Darker means more patients came back.
                              style={returned === null ? undefined : { background: `rgba(95, 123, 166, ${(returned / row.patients) * 0.45})` }}
                            >
                              {returned === null ? (
                                <span className="text-[var(--doc-muted)]">Too early</span>
                              ) : (
                                <>
                                  {percent(returned, row.patients)}{' '}
                                  <span>({returned})</span>
                                </>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <p className="text-[13px] text-[var(--doc-muted)]">
              How many trials become paid plans will appear here once payments are set up.
            </p>
          </>
        )}
      </Loaded>
    </>
  );
}
