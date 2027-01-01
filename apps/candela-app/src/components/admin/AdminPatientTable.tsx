'use client';

import { sortByName, type PatientSummary, type TableColumn } from '@candela/shared';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { AlphabetList, LETTERS_FROM, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import { CopyButton } from '@/components/ui/CopyButton';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { ContactLink, Facts } from '@/components/super-admin/SuperAdminUi';
import { AdminDialog } from './AdminDialog';
import { Badge, TABLE_HEAD } from './AdminUi';
import { doctorDisplayName } from './admin-types';

interface AdminPatientTableProps {
  patients: PatientSummary[];
  showDoctor?: boolean;
  emptyMessage: string;
  resendBusyId: string | null;
  onResend: (patient: PatientSummary) => void;
  onMove: (patient: PatientSummary) => void;
}

const COLUMNS: TableColumn<PatientSummary>[] = [
  { key: 'name', label: 'Spark', value: (row) => row.name },
  { key: 'phone', label: 'Phone', value: (row) => row.phone || 'No phone' },
  { key: 'doctor', label: 'Doctor', value: (row) => (row.doctorId ? doctorDisplayName(row.doctorName ?? '') : 'No doctor') },
  { key: 'invitation', label: 'Invitation', value: (row) => (row.accountActivated ? 'Accepted' : 'Not accepted') },
];

const doctorName = (patient: PatientSummary) => doctorDisplayName(patient.doctorName ?? '');

/** Who the Spark is with. Everything else opens with a tap. */
export function AdminPatientTable({
  patients,
  showDoctor = false,
  emptyMessage,
  resendBusyId,
  onResend,
  onMove,
}: AdminPatientTableProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = patients.find(({ id }) => id === openId);
  const table = useTable(sortByName(patients), showDoctor ? COLUMNS : COLUMNS.filter(({ key }) => key !== 'doctor'));
  if (patients.length === 0) {
    return (
      <div className={`${styles.card} p-10 text-center text-[13px] text-[var(--doc-muted)]`}>{emptyMessage}</div>
    );
  }

  return (
    <>
    <FilterNote table={table} />
    <AlphabetList names={table.rows.map(({ name }) => name)} enabled={table.rows.length > LETTERS_FROM && (!table.sort || table.sort.key === 'name')}>
      <div className={`${styles.card} overflow-hidden`}>
        <table className="w-full text-left text-[13px]">
          <thead className={`${TABLE_HEAD} max-sm:hidden`}>
            <tr>
              <ColumnHead table={table} column="name" className="px-5 py-3 font-semibold" />
              {showDoctor && <ColumnHead table={table} column="doctor" className="px-5 py-3 font-semibold" />}
              <ColumnHead table={table} column="phone" className="px-5 py-3 font-semibold max-md:hidden" />
              <ColumnHead table={table} column="invitation" className="px-5 py-3 font-semibold" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--doc-border)]">
            <NoRows table={table} />
            {table.rows.map((p) => (
              // The name is the button for the keyboard. A tap anywhere on the row does the same.
              <tr
                key={p.id}
                {...letterRow(p.name)}
                onClick={() => setOpenId(p.id)}
                className="group cursor-pointer transition-colors hover:bg-[var(--doc-surface-subtle)]"
              >
                <td className="px-4 py-2.5 sm:px-5">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    className="cursor-pointer break-words rounded text-left text-[14px] font-semibold leading-5 group-hover:text-[var(--doc-primary)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--doc-primary)]"
                  >
                    {p.name}
                  </button>
                  <p className="mt-0.5 break-all text-[12px] leading-4 text-[var(--doc-muted)]">
                    {showDoctor ? (
                      <>
                        <span className="sm:hidden">{p.doctorId ? doctorName(p) : 'No doctor'}</span>
                        <span className="max-sm:hidden">{p.email}</span>
                      </>
                    ) : (
                      p.email
                    )}
                  </p>
                </td>
                {showDoctor && (
                  <td className="px-5 py-2.5 max-sm:hidden">
                    {p.doctorId ? doctorName(p) : <Badge tone="warning">No doctor</Badge>}
                  </td>
                )}
                <td className="whitespace-nowrap px-5 py-2.5 text-[var(--doc-muted)] max-md:hidden">{p.phone || '—'}</td>
                <td className="px-4 py-2.5 max-sm:text-right sm:px-5">
                  <span className="inline-flex items-center gap-2">
                    {p.accountActivated ? (
                      <span className="text-[var(--doc-muted)] max-sm:hidden">Accepted</span>
                    ) : (
                      <Badge tone="warning">Invited</Badge>
                    )}
                    <ChevronRight aria-hidden className="size-[18px] text-[var(--doc-muted-soft)] sm:hidden" />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AlphabetList>
    {open ? (
      <AdminDialog title={open.name} busy={resendBusyId !== null} onClose={() => setOpenId(null)}>
        <Facts
          items={[
            ['Doctor', open.doctorId ? doctorName(open) : 'No doctor'],
            [
              'DocID',
              open.referralCode ? (
                <span className="inline-flex items-center gap-1 tracking-wider">
                  {open.referralCode}
                  <CopyButton text={open.referralCode} label="DocID" iconSize={14} />
                </span>
              ) : null,
            ],
            ['Earlier DocIDs', open.previousReferralCodes?.join(', ')],
            ['Email', <ContactLink key="email" href={`mailto:${open.email}`}>{open.email}</ContactLink>],
            ['Phone', open.phone ? <ContactLink key="phone" href={`tel:${open.phone}`}>{open.phone}</ContactLink> : 'Not given'],
            ['Invitation', open.accountActivated ? null : 'Not accepted'],
          ]}
        />
        {open.doctorId ? null : (
          <p className="mt-3 text-pretty text-[13px] text-[var(--doc-muted)]">
            Give them a doctor’s DocID. They enter it under My doctor in their account.
          </p>
        )}
        <div className="mt-4 space-y-2 [&>button]:min-h-[44px] [&>button]:w-full">
          {open.accountActivated ? null : (
            <button type="button" disabled={resendBusyId !== null} onClick={() => onResend(open)} className={styles.primaryBtn}>
              {resendBusyId ? 'Sending…' : 'Send invitation again'}
            </button>
          )}
          {open.doctorId ? (
            <button type="button" disabled={resendBusyId !== null} onClick={() => onMove(open)} className={styles.secondaryBtn}>
              Move to another doctor
            </button>
          ) : null}
          <button type="button" disabled={resendBusyId !== null} onClick={() => setOpenId(null)} className={styles.secondaryBtn}>
            Close
          </button>
        </div>
      </AdminDialog>
    ) : null}
    </>
  );
}
