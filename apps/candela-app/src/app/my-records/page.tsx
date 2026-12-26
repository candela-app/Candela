'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { PatientRecordSheet, PatientRecordSheetDetail } from '@candela/shared';
import { AppHeader } from '@/components/layout/AppHeader';
import { SheetResults } from '@/components/records/SheetResults';
import { formatDay, myRecords } from '@/components/records/records-api';
import records from '@/components/records/records.module.css';
import { useAuth } from '@/lib/auth-context';

export default function MyRecordsPage() {
  const { session, loading } = useAuth();
  const router = useRouter();
  const [sheets, setSheets] = useState<PatientRecordSheet[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PatientRecordSheetDetail | null>(null);
  const [error, setError] = useState('');
  const isPatient = session?.user.role === 'patient';

  useEffect(() => {
    if (loading) return;
    if (!isPatient) {
      router.replace('/login');
      return;
    }
    myRecords.list().then(
      (list) => {
        setSheets(list);
        setOpenId((current) => current ?? list[0]?.id ?? null);
      },
      (err) => setError(err instanceof Error ? err.message : 'Could not load your records.'),
    );
  }, [loading, isPatient, router]);

  useEffect(() => {
    if (!openId) return;
    let cancelled = false;
    setDetail(null);
    myRecords.sheet(openId).then(
      (next) => {
        if (!cancelled) setDetail(next);
      },
      (err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load this record.');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [openId]);

  return (
    <div className="min-h-screen page-wash">
      <AppHeader backHref="/dashboard" />
      <main className={`${records.standalone} mx-auto max-w-[987px] space-y-5 px-[21px] py-[34px]`}>
        <div>
          <h1 className="text-[21px] font-semibold">Hospital records</h1>
          <p className="mt-1 text-[13px] text-[var(--doc-muted)]">
            Results your doctor measured on hospital equipment and chose to share with you. Ask your doctor what they mean for you.
          </p>
        </div>
        {error && <p role="alert" className="text-[13px] font-medium text-[var(--doc-error-text)]">{error}</p>}
        {!sheets && !error && <p className="text-[13px] text-[var(--doc-muted)]">Loading…</p>}
        {sheets?.length === 0 && (
          <p className="rounded-[13px] border border-dashed border-[var(--doc-border-strong)] bg-white p-8 text-center text-[13px] text-[var(--doc-muted)]">
            Your doctor has not shared any records yet.
          </p>
        )}
        {sheets && sheets.length > 0 && (
          <>
            <div role="group" aria-label="Choose a record" className="flex flex-wrap gap-2">
              {sheets.map((sheet) => (
                <button
                  key={sheet.id}
                  type="button"
                  aria-pressed={sheet.id === openId}
                  onClick={() => setOpenId(sheet.id)}
                  className={`cursor-pointer rounded-[10px] border px-4 py-2 text-left text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] ${
                    sheet.id === openId
                      ? 'border-[var(--doc-primary-border)] bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]'
                      : 'border-[var(--doc-border)] bg-white'
                  }`}
                >
                  {sheet.name}
                  <span className="block text-[12px] font-normal text-[var(--doc-muted)]">
                    {sheet.lastTestedOn ? `Last test ${formatDay(sheet.lastTestedOn)}` : 'No completed test'}
                  </span>
                </button>
              ))}
            </div>
            {detail && <SheetResults definition={detail.sheet.definition} entries={detail.entries} />}
          </>
        )}
      </main>
    </div>
  );
}
