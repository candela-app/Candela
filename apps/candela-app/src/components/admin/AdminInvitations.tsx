'use client';

import {
  compareNames,
  invitationState,
  type HospitalInvitation,
  type PatientInvitationDelivery,
  type TableColumn,
} from '@candela/shared';
import { useState } from 'react';
import { AlphabetList, LETTERS_FROM, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { Loaded, messageOf } from '@/components/super-admin/Loaded';
import { ScreenHeading } from '@/components/super-admin/SuperAdminUi';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { Badge, EmptyCard, FilterTabs, TABLE_HEAD } from './AdminUi';
import { doctorDisplayName, formatDate, withoutTitle } from './admin-types';

type Kind = HospitalInvitation['kind'] | 'all';

const linkLabel = (row: HospitalInvitation) =>
  invitationState(row.expiresAt) === 'expired' ? 'Link expired' : `Works until ${formatDate(row.expiresAt!)}`;

/** Doctors are listed under their name, not under their title. */
const listName = (row: HospitalInvitation) => withoutTitle(row.name);

const COLUMNS: TableColumn<HospitalInvitation>[] = [
  { key: 'name', label: 'Name', value: listName },
  { key: 'kind', label: 'Role', value: (row) => (row.kind === 'doctor' ? 'Doctor' : 'Spark') },
  { key: 'doctor', label: 'Doctor', value: (row) => (row.doctorName ? doctorDisplayName(row.doctorName) : 'None') },
  { key: 'added', label: 'Added', kind: 'date', value: (row) => formatDate(row.createdAt), sort: (row) => Date.parse(row.createdAt) },
  {
    key: 'link',
    label: 'Link',
    kind: 'date',
    value: linkLabel,
    sort: (row) => (row.expiresAt ? Date.parse(row.expiresAt) : null),
  },
];
/** Columns that do not fit on a phone. */
const HIDDEN: Record<string, string> = {
  kind: 'hidden md:table-cell',
  doctor: 'hidden md:table-cell',
  added: 'hidden lg:table-cell',
};

export function AdminInvitations() {
  return (
    <>
      <ScreenHeading title="Invitations" description="Doctors and Sparks who have not opened their account yet." />
      <Loaded<HospitalInvitation[]> path="/api/admin/invitations">
        {(rows, reload) =>
          rows.length === 0 ? (
            <EmptyCard>No invitations are waiting. Everyone has opened their account.</EmptyCard>
          ) : (
            <InvitationTable rows={rows} onSent={reload} />
          )
        }
      </Loaded>
    </>
  );
}

function InvitationTable({ rows, onSent }: { rows: HospitalInvitation[]; onSent: () => Promise<void> }) {
  const toast = useToast();
  const [kind, setKind] = useState<Kind>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const inKind = (value: Kind) => rows.filter((row) => value === 'all' || row.kind === value);
  const table = useTable(
    inKind(kind).sort((a, b) => compareNames(listName(a), listName(b))),
    COLUMNS,
  );

  async function sendAgain(row: HospitalInvitation) {
    setBusyId(row.id);
    try {
      const { emailSent } = await api<PatientInvitationDelivery>(`/api/admin/${row.kind}s/${row.id}/invitations/resend`, {
        method: 'POST',
      });
      if (emailSent) toast.success(`Invitation sent to ${row.email}. Earlier links no longer work.`);
      else toast.error('The email could not be sent. Please try again later.');
      await onSent();
    } catch (err) {
      toast.error(messageOf(err, 'The invitation could not be sent.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      {inKind('doctor').length > 0 && inKind('patient').length > 0 ? (
      <FilterTabs
        label="Filter invitations"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'all', label: 'All', count: rows.length },
          { value: 'doctor', label: 'Doctors', count: inKind('doctor').length },
          { value: 'patient', label: 'Sparks', count: inKind('patient').length },
        ]}
      />
      ) : null}
      {table.all.length === 0 ? (
        <EmptyCard>No {kind}s are waiting.</EmptyCard>
      ) : (
        <div>
          <FilterNote table={table} />
          <AlphabetList names={table.rows.map(listName)} enabled={table.rows.length > LETTERS_FROM && (!table.sort || table.sort.key === 'name')}>
            <section aria-label="Waiting invitations" className={`${styles.card} overflow-x-auto`}>
              <table className="w-full text-left text-[13px]">
                <thead className={`${TABLE_HEAD} max-sm:hidden`}>
                  <tr>
                    {COLUMNS.map(({ key }) => (
                      <ColumnHead key={key} table={table} column={key} className={`px-4 py-3 font-semibold ${HIDDEN[key] ?? ''}`} />
                    ))}
                    <th scope="col" className="hidden px-4 py-3 sm:table-cell">
                      <span className="sr-only">Send again</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--doc-border)]">
                  <NoRows table={table} />
                  {table.rows.map((row) => {
                    const state = invitationState(row.expiresAt);
                    const sendButton = (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        aria-label={`Send the invitation to ${row.name} again`}
                        onClick={() => void sendAgain(row)}
                        className={`${styles.secondaryBtn} whitespace-nowrap`}
                      >
                        {busyId === row.id ? 'Sending…' : 'Send again'}
                      </button>
                    );
                    return (
                      <tr key={row.id} {...letterRow(listName(row))}>
                        <td className="px-4 py-3">
                          <p className="font-semibold">{row.kind === 'doctor' ? doctorDisplayName(row.name) : row.name}</p>
                          <p className="break-all text-[12px] text-[var(--doc-muted)]">{row.email}</p>
                          <p className={`text-[12px] sm:hidden ${state === 'expired' ? 'text-[var(--doc-error-text)]' : 'text-[var(--doc-muted)]'}`}>
                            {row.kind === 'doctor' ? 'Doctor' : 'Spark'} · {linkLabel(row)}
                          </p>
                        </td>
                        <td className={`px-4 py-3 ${HIDDEN.kind}`}>{row.kind === 'doctor' ? 'Doctor' : 'Spark'}</td>
                        <td className={`px-4 py-3 ${HIDDEN.doctor}`}>{row.doctorName ? doctorDisplayName(row.doctorName) : '—'}</td>
                        <td className={`whitespace-nowrap px-4 py-3 ${HIDDEN.added}`}>{formatDate(row.createdAt)}</td>
                        <td className="px-4 py-3 max-sm:hidden">
                          <Badge tone={state === 'expired' ? 'error' : state === 'expiring' ? 'warning' : 'neutral'}>
                            {linkLabel(row)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {sendButton}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          </AlphabetList>
        </div>
      )}
    </>
  );
}
