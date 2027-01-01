'use client';

import { auditActionLabel, type AuditLogEntry, type AuditLogPage } from '@candela/shared';
import { useState } from 'react';
import { EmptyCard, FIELD } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { DayLog } from './DayLog';
import { gameTitle } from './GamesPanel';
import { Loaded, messageOf } from './Loaded';
import { ScreenHeading } from './SuperAdminUi';

const PATH = '/api/super-admin/audit-logs';

const KINDS = [
  { value: 'all', label: 'Everything' },
  { value: 'hospitals', label: 'Hospitals' },
  { value: 'accounts', label: 'Accounts' },
  { value: 'lists', label: 'Lists opened' },
  { value: 'games', label: 'Games' },
  { value: 'announcements', label: 'Announcements' },
  { value: 'team', label: 'Team' },
] as const;

/** What the action was about, or null when it covered a whole list. */
function auditTarget(entry: AuditLogEntry): string | null {
  if (!entry.resourceId) return null;
  if (entry.resourceType === 'game') return gameTitle(entry.resourceId);
  return entry.resourceName ?? 'Deleted record';
}

function LogTable({ first, kind }: { first: AuditLogPage; kind: string }) {
  const toast = useToast();
  const [older, setOlder] = useState<AuditLogEntry[]>([]);
  const [nextBefore, setNextBefore] = useState(first.nextBefore);
  const [busy, setBusy] = useState(false);
  const entries = [...first.entries, ...older];

  async function loadOlder() {
    if (!nextBefore) return;
    setBusy(true);
    try {
      const query = new URLSearchParams({ before: nextBefore, ...(kind === 'all' ? {} : { kind }) });
      const page = await api<AuditLogPage>(`${PATH}?${query}`);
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
          title: auditActionLabel(entry.action),
          about: auditTarget(entry),
          line: `${entry.actorName ?? 'Deleted account'}${entry.reason ? ` · Reason: ${entry.reason}` : ''}`,
          failed: entry.outcome !== 'success',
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

export function AuditLogsPanel() {
  const [kind, setKind] = useState<(typeof KINDS)[number]['value']>('all');
  return (
    <>
      <ScreenHeading
        title="Audit log"
        description="What Super Admins and employees did, when and why. Entries cannot be changed."
        action={
          <select
            aria-label="Show"
            value={kind}
            onChange={(event) => setKind(event.target.value as typeof kind)}
            className={FIELD}
          >
            {KINDS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        }
      />
      <Loaded<AuditLogPage> key={kind} path={kind === 'all' ? PATH : `${PATH}?kind=${kind}`}>
        {(first) => <LogTable key={first.entries[0]?.id} first={first} kind={kind} />}
      </Loaded>
    </>
  );
}
