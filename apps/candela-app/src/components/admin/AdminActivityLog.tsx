'use client';

import { hospitalLogLabel, type HospitalLogEntry, type HospitalLogPage } from '@candela/shared';
import { useState } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { DayLog } from '@/components/super-admin/DayLog';
import { Loaded, messageOf } from '@/components/super-admin/Loaded';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { ScreenHeading } from '@/components/super-admin/SuperAdminUi';
import { EmptyCard } from './AdminUi';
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
      <ScreenHeading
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
      <DayLog
        entries={entries}
        show={(entry) => ({
          title: hospitalLogLabel(entry.action),
          about: subject(entry),
          line: `${doneBy(entry)}${entry.reason ? ` · ${entry.reason}` : ''}`,
        })}
      />
      {nextBefore ? (
        <button type="button" disabled={busy} onClick={() => void loadOlder()} className={`${styles.secondaryBtn} self-start`}>
          {busy ? 'Loading…' : 'Show older entries'}
        </button>
      ) : null}
    </>
  );
}
