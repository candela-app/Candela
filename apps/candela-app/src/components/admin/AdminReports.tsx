'use client';

import { resolvedTimeZone, type HospitalReportMonth } from '@candela/shared';
import { Download } from 'lucide-react';
import { useMemo } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { ColumnChart, NAVY } from '@/components/super-admin/Charts';
import { Loaded } from '@/components/super-admin/Loaded';
import { StatCard } from '@/components/super-admin/StatCard';
import { PageHeading, TABLE_HEAD } from './AdminUi';

const HEADINGS = ['Month', 'New Sparks', 'Sparks who practised', 'Sessions', 'Average days practised'];

const monthName = (month: string, style: 'long' | 'short' = 'long') =>
  new Date(`${month}T00:00:00`).toLocaleDateString('en-GB', { month: style, ...(style === 'long' ? { year: 'numeric' } : {}) });

/** Days with practice for each patient who practised, with one decimal. */
const averageDays = (row: HospitalReportMonth) =>
  row.patientsPractised === 0 ? 0 : Math.round((row.practiceDays / row.patientsPractised) * 10) / 10;

const cells = (row: HospitalReportMonth) => [row.newPatients, row.patientsPractised, row.sessions, averageDays(row)];

function download(months: HospitalReportMonth[]) {
  const lines = [HEADINGS, ...months.map((row) => [monthName(row.month), ...cells(row)])];
  const url = URL.createObjectURL(new Blob([lines.map((line) => line.join(',')).join('\r\n')], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `kandela-monthly-report-${months[0].month.slice(0, 7)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export const monthlyReportPath = () => `/api/admin/monthly-report?timeZone=${encodeURIComponent(resolvedTimeZone())}`;

export function AdminReports() {
  const path = useMemo(monthlyReportPath, []);
  return (
    <Loaded<HospitalReportMonth[]> path={path}>
      {(months) => {
        const [now, before] = months;
        const note = (key: 'newPatients' | 'patientsPractised' | 'sessions') => `${before[key]} in ${monthName(before.month)}`;
        return (
          <>
            <PageHeading
              title="Reports"
              description="Monthly totals for your hospital, for the Sparks you have now."
              action={
                <button type="button" onClick={() => download(months)} className={styles.secondaryBtn}>
                  <Download className="size-4" />
                  Download for Excel
                </button>
              }
            />
            <h2 className="text-[16px] font-semibold">This month so far</h2>
            <div className={styles.overviewMetricsGrid}>
              <StatCard label="New Sparks" value={now.newPatients} note={note('newPatients')} />
              <StatCard label="Sparks who practised" value={now.patientsPractised} note={note('patientsPractised')} />
              <StatCard label="Sessions" value={now.sessions} note={note('sessions')} />
              <StatCard label="Average days practised" value={averageDays(now)} note="For each Spark who practised" />
            </div>
            <section className={`${styles.card} p-4 sm:p-6`}>
              <h2 className="text-[16px] font-semibold">Sparks who practised each month</h2>
              <ColumnChart
                columns={months
                  .slice()
                  .reverse()
                  .map((row) => ({
                    id: row.month,
                    label: monthName(row.month),
                    short: monthName(row.month, 'short'),
                    values: [row.patientsPractised],
                  }))}
                series={[{ label: 'Sparks', color: NAVY }]}
                empty="Nobody has practised yet."
              />
            </section>
            <section aria-label="Month by month" className={`${styles.card} overflow-x-auto`}>
              <table className={`w-full sm:min-w-[640px] text-left text-[13px] ${styles.phoneRows}`}>
                <thead className={TABLE_HEAD}>
                  <tr>
                    {HEADINGS.map((heading) => (
                      <th key={heading} scope="col" className="px-5 py-3 font-semibold">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--doc-border)]">
                  {months.map((row) => (
                    <tr key={row.month}>
                      <td className="whitespace-nowrap px-5 py-3 font-semibold">{monthName(row.month)}</td>
                      {cells(row).map((value, index) => (
                        <td data-label={HEADINGS[index + 1]} key={HEADINGS[index + 1]} className="px-5 py-3 tabular-nums">
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        );
      }}
    </Loaded>
  );
}
