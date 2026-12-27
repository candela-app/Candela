'use client';

import { hospitalLogLabel, type HospitalLogEntry, type HospitalLogPage } from '@candela/shared';
import { useState } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { auditTime } from '@/components/super-admin/AuditLogsPanel';
import { Loaded, messageOf } from '@/components/super-admin/Loaded';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { EmptyCard, PageHeading, TABLE_HEAD } from './AdminUi';
import { doctorDisplayName } from './admin-types';

const PATH = '/api/admin/activity-log';

function subject(entry: HospitalLogEntry): string {
  const name = entry.subjectName ?? 'Deleted account';
  if (entry.action.startsWith('doctor_')) return entry.subjectName ? doctorDisplayName(name) : name;
  return entry.doctorName ? `${name} → ${doctorDisplayName(entry.doctorName)}` : name;
}

const doneBy = (entry: HospitalLogEntry) => (entry.byKandela ? 'Kandela' : entry.actorName ?? 'Deleted account');

export function AdminActivityLog() {
  return (
    <>
      <PageHeading
        title="Activity log"
        description="Changes to your doctors, administrators and Sparks’ doctors. Entries cannot be edited or deleted."
      />
      <Loaded<HospitalLogPage> path={PATH}>{(first) => <LogTable key={first.entries[0]?.id} first={first} />}</Loaded>
    </>
  );
}

function LogTable({ first }: { first: HospitalLogPage }) {
  const toast = useToast();
  const [older, setOlder] = useState<HospitalLogEntry[]>([]);
  const [nextBefore, setNextBefore] = useState(first.nextBefore);
  const [busy, setBusy] = useState(false);
  const entries = [...first.entries, ...older];

  async function loadOlder() {
    if (!nextBefore) return;
    setBusy(true);
    try {
      const page = await api<HospitalLogPage>(`${PATH}?${new URLSearchParams({ before: nextBefore })}`);
      setOlder((list) => [...list, ...page.entries]);
      setNextBefore(page.nextBefore);
    } catch (err) {
      toast.error(messageOf(err, 'We could not load older entries. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (entries.length === 0) return <EmptyCard>Nothing recorded yet.</EmptyCard>;
  return (
    <>
      <section aria-label="Changes" className={`${styles.card} overflow-x-auto`}>
        <table className="w-full sm:min-w-[640px] text-left text-[13px] leading-[21px]">
          <thead className={TABLE_HEAD}>
            <tr>
              {['When', 'What', 'Who', 'Done by'].map((heading, index) => (
                <th key={heading} scope="col" className={`px-4 py-3 font-semibold sm:px-5 ${index > 1 ? 'hidden sm:table-cell' : ''}`}>
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--doc-border)]">
            {entries.map((entry) => (
              <tr key={entry.id} className="align-top">
                <td className="px-4 py-3 tabular-nums sm:whitespace-nowrap sm:px-5 text-[var(--doc-muted)]">{auditTime(entry.createdAt)}</td>
                <td className="px-4 py-3 sm:px-5">
                  <p className="font-semibold">{hospitalLogLabel(entry.action)}</p>
                  <p className="sm:hidden">{subject(entry)}</p>
                  <p className="text-[var(--doc-muted)] sm:hidden">By {doneBy(entry)}</p>
                  {entry.reason ? <p className="break-words text-[var(--doc-muted)]">{entry.reason}</p> : null}
                </td>
                <td className="hidden px-5 py-3 sm:table-cell">{subject(entry)}</td>
                <td className="hidden px-5 py-3 sm:table-cell">{doneBy(entry)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {nextBefore ? (
        <button type="button" disabled={busy} onClick={() => void loadOlder()} className={`${styles.secondaryBtn} self-start`}>
          {busy ? 'Loading…' : 'Show older entries'}
        </button>
      ) : null}
    </>
  );
}
