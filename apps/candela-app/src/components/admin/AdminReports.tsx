'use client';

import { resolvedTimeZone, type HospitalReportMonth } from '@candela/shared';
import { Download } from 'lucide-react';
import { useMemo } from 'react';
import { AnswerCard } from '@/components/common/AnswerCard';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { ColumnChart, NAVY } from '@/components/super-admin/Charts';
import { Loaded } from '@/components/super-admin/Loaded';
import { ScreenHeading } from '@/components/super-admin/SuperAdminUi';
import { TABLE_HEAD } from './AdminUi';

const HEADINGS = ['Month', 'New Sparks', 'Sparks who practised', 'Sessions', 'Average days practised'];

/** The table. The last column does not fit on a phone. */
const TABLE: Array<{ label: string; className?: string }> = [
  { label: 'Month' },
  { label: 'Practised' },
  { label: 'Sessions' },
  { label: 'New' },
  { label: 'Average days', className: 'max-sm:hidden' },
];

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
        const used = Math.max(2, months.reduce((last, row, index) => (cells(row).some(Boolean) ? index + 1 : last), 0));
        // Older months without any Spark say nothing. The download has them all.
        const shown = months.slice(0, used);
        const numbers = [
          { label: 'Sparks practised', value: now.patientsPractised, was: before.patientsPractised },
          { label: 'Sessions', value: now.sessions, was: before.sessions },
          { label: 'New Sparks', value: now.newPatients, was: before.newPatients },
          { label: 'Days practised, on average', value: averageDays(now), was: averageDays(before) },
        ];
        return (
          <>
            <ScreenHeading
              title="Reports"
              description="Monthly totals for your hospital, for the Sparks you have now."
              action={
                <button type="button" aria-label="Download for Excel" onClick={() => download(months)} className={styles.secondaryBtn}>
                  <Download aria-hidden className="size-4" />
                  <span className="max-sm:hidden">Download for Excel</span>
                  <span className="sm:hidden">Excel</span>
                </button>
              }
            />
            <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
              <AnswerCard topic="This month so far" answer={monthName(now.month)}>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4">
                  {numbers.map(({ label, value, was }) => (
                    <div key={label}>
                      <dt className="text-[13px] leading-4 text-[var(--doc-muted)]">{label}</dt>
                      <dd className="mt-0.5 tabular-nums">
                        <span className="text-[26px] font-semibold leading-8">{value}</span>
                        <span className="ml-1.5 text-[13px] text-[var(--doc-muted)]">was {was}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-[12px] text-[var(--doc-muted)]">“Was” is all of {monthName(before.month)}.</p>
              </AnswerCard>
              <section className={`${styles.card} min-w-0 p-4 sm:p-6`}>
                <h2 className="text-[16px] font-semibold">Sparks who practised each month</h2>
                <ColumnChart
                  columns={shown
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
            </div>
            <section aria-label="Month by month" className={`${styles.card} overflow-hidden`}>
              <table className="w-full text-[13px] tabular-nums">
                <thead className={TABLE_HEAD}>
                  <tr>
                    {TABLE.map(({ label, className }, index) => (
                      <th key={label} scope="col" className={`py-3 font-semibold sm:px-5 ${index === 0 ? 'pl-4 pr-2 text-left' : 'text-right max-sm:pr-4'} ${className ?? ''}`}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--doc-border)]">
                  {shown.map((row) => (
                    <tr key={row.month}>
                      <th scope="row" className="whitespace-nowrap py-3 pl-4 pr-2 text-left font-semibold sm:px-5">
                        {monthName(row.month, 'short')} {row.month.slice(0, 4)}
                      </th>
                      <td className="py-3 pr-4 text-right sm:px-5">{row.patientsPractised}</td>
                      <td className="py-3 pr-4 text-right sm:px-5">{row.sessions}</td>
                      <td className="py-3 pr-4 text-right sm:px-5">{row.newPatients}</td>
                      <td className="px-5 py-3 text-right max-sm:hidden">{averageDays(row)}</td>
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
