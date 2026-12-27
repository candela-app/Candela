'use client';

import { auditActionLabel, type AuditLogEntry, type AuditLogPage } from '@candela/shared';
import { useState } from 'react';
import { Badge, EmptyCard, FilterTabs, PageHeading, TABLE_HEAD } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { gameTitle } from './GamesPanel';
import { Loaded, messageOf } from './Loaded';

const PATH = '/api/super-admin/audit-logs';

const KINDS = [
  { value: 'all', label: 'Everything' },
  { value: 'hospitals', label: 'Hospitals' },
  { value: 'accounts', label: 'Accounts' },
  { value: 'lists', label: 'Lists opened' },
  { value: 'games', label: 'Games' },
  { value: 'announcements', label: 'Announcements' },
] as const;

export const auditTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** What the action was about, or null when it covered a whole list. */
export function auditTarget(entry: AuditLogEntry): string | null {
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
      <div className={`${styles.card} overflow-x-auto`}>
        <table className={`w-full sm:min-w-[860px] text-left text-[13px] leading-[21px] ${styles.phoneRows}`}>
          <thead className={TABLE_HEAD}>
            <tr>
              {['When', 'Who', 'What', 'Result', 'Reason'].map((heading) => (
                <th key={heading} scope="col" className="px-5 py-3 font-semibold">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--doc-border)]">
            {entries.map((entry) => (
              <tr key={entry.id} className="align-top">
                <td className="whitespace-nowrap px-5 py-3 tabular-nums text-[var(--doc-muted)]">{auditTime(entry.createdAt)}</td>
                <td data-label="Who" className="px-5 py-3">{entry.actorName ?? 'Deleted account'}</td>
                <td data-label="What" className="px-5 py-3">
                  <p className="font-semibold">{auditActionLabel(entry.action)}</p>
                  {auditTarget(entry) ? <p className="text-[var(--doc-muted)]">{auditTarget(entry)}</p> : null}
                </td>
                <td data-label="Result" className="px-5 py-3">
                  <Badge tone={entry.outcome === 'success' ? 'success' : 'error'}>
                    {entry.outcome === 'success' ? 'Done' : 'Failed'}
                  </Badge>
                </td>
                <td data-label="Reason" className="max-w-[280px] break-words px-5 py-3">
                  {entry.reason ?? <span className="text-[var(--doc-muted)]">Not needed</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
      <PageHeading title="Audit log" description="What Super Admins did, when and why. Entries cannot be changed here." />
      <FilterTabs label="Filter the audit log" value={kind} onChange={setKind} options={KINDS.slice()} />
      <Loaded<AuditLogPage> key={kind} path={kind === 'all' ? PATH : `${PATH}?kind=${kind}`}>
        {(first) => <LogTable key={first.entries[0]?.id} first={first} kind={kind} />}
      </Loaded>
    </>
  );
}
