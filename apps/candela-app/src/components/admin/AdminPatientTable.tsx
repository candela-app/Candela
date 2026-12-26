'use client';

import { sortByName, type PatientSummary, type TableColumn } from '@candela/shared';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import { CopyButton } from '@/components/ui/CopyButton';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { doctorDisplayName } from './admin-types';

interface AdminPatientTableProps {
  patients: PatientSummary[];
  showDoctor?: boolean;
  emptyMessage: string;
  resendBusyId: string | null;
  onResend: (patient: PatientSummary) => void;
}

const COLUMNS: TableColumn<PatientSummary>[] = [
  { key: 'name', label: 'Patient', value: (row) => row.name },
  { key: 'phone', label: 'Phone', value: (row) => row.phone || 'No phone' },
  { key: 'doctor', label: 'Doctor', value: (row) => (row.doctorId ? doctorDisplayName(row.doctorName ?? '') : 'No doctor') },
  { key: 'docid', label: 'DocID', value: (row) => row.referralCode || 'No DocID' },
  { key: 'invitation', label: 'Invitation', value: (row) => (row.accountActivated ? 'Accepted' : 'Not accepted') },
];

export function AdminPatientTable({
  patients,
  showDoctor = false,
  emptyMessage,
  resendBusyId,
  onResend,
}: AdminPatientTableProps) {
  const table = useTable(sortByName(patients), showDoctor ? COLUMNS : COLUMNS.filter(({ key }) => key !== 'doctor'));
  if (patients.length === 0) {
    return (
      <div className={`${styles.card} p-10 text-center text-[13px] text-[var(--doc-muted)]`}>{emptyMessage}</div>
    );
  }

  return (
    <>
    <FilterNote table={table} />
    <AlphabetList names={table.rows.map(({ name }) => name)} enabled={!table.sort || table.sort.key === 'name'}>
    <div className={`${styles.card} overflow-hidden`}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] text-[12px] text-[var(--doc-muted)]">
            <tr>
              <ColumnHead table={table} column="name" className="px-5 py-3 font-semibold" />
              <ColumnHead table={table} column="phone" className="hidden px-5 py-3 font-semibold md:table-cell" />
              {showDoctor && <ColumnHead table={table} column="doctor" className="hidden px-5 py-3 font-semibold md:table-cell" />}
              <ColumnHead table={table} column="docid" className="hidden px-5 py-3 font-semibold sm:table-cell" />
              <ColumnHead table={table} column="invitation" className="px-5 py-3 text-right font-semibold" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--doc-border)]">
            <NoRows table={table} />
            {table.rows.map((p) => (
              <tr key={p.id} {...letterRow(p.name)} className="transition-colors hover:bg-[var(--doc-surface-subtle)]">
                <td className="px-5 py-3.5">
                  <p className="font-semibold">{p.name}</p>
                  <p className="break-all text-[12px] text-[var(--doc-muted)]">{p.email}</p>
                  {/* Columns that do not fit on small screens */}
                  <p className="text-[12px] text-[var(--doc-muted)] md:hidden">
                    {p.phone || 'No phone'}
                    {showDoctor && ` · ${p.doctorId ? doctorDisplayName(p.doctorName ?? '') : 'No doctor'}`}
                    {p.referralCode && <span className="sm:hidden"> · {p.referralCode}</span>}
                  </p>
                </td>
                <td className="hidden whitespace-nowrap px-5 py-3.5 text-[var(--doc-muted)] md:table-cell">{p.phone || '—'}</td>
                {showDoctor && (
                  <td className="hidden px-5 py-3.5 md:table-cell">
                    {p.doctorId ? (
                      p.doctorName ? doctorDisplayName(p.doctorName) : '—'
                    ) : (
                      <span className="whitespace-nowrap rounded-full border border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--doc-warning-text)]">
                        No doctor
                      </span>
                    )}
                  </td>
                )}
                <td className="hidden px-5 py-3.5 sm:table-cell">
                  {p.referralCode ? (
                    <span className="inline-flex items-center gap-1 font-semibold tracking-wider text-[var(--doc-primary)]">
                      {p.referralCode}
                      <CopyButton text={p.referralCode} label="DocID" iconSize={12} />
                    </span>
                  ) : (
                    <span className="text-[var(--doc-muted)]">—</span>
                  )}
                  {p.previousReferralCodes?.length > 0 && (
                    <p className="text-[12px] text-[var(--doc-muted)]">
                      Previously {p.previousReferralCodes.join(', ')}
                    </p>
                  )}
                </td>
                <td className="px-5 py-3.5 text-right">
                  {p.accountActivated ? (
                    <span className="text-[12px] text-[var(--doc-muted)]">Accepted</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onResend(p)}
                      disabled={resendBusyId === p.id}
                      aria-label={`Resend invitation to ${p.name}`}
                      className={`${styles.secondaryBtn} whitespace-nowrap`}
                    >
                      {resendBusyId === p.id ? 'Resending…' : 'Resend'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
    </AlphabetList>
    </>
  );
}
