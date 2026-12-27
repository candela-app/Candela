'use client';

import { useState } from 'react';
import type { PatientRecordSheet, PatientRecordSheetDetail } from '@candela/shared';
import { SheetResults } from '@/components/records/SheetResults';
import { formatDay, myRecords } from '@/components/records/records-api';
import { useLoad } from '@/lib/use-load';
import { OlderData } from '@/components/super-admin/Loaded';
import { PatientPageFrame } from './PatientUi';

export function HospitalRecords() {
  const list = useLoad<PatientRecordSheet[]>(myRecords.listPath, { fallback: 'Could not load your records.' });
  const sheets = list.data;
  const [chosenId, setChosenId] = useState<string | null>(null);
  const openId = sheets?.find((sheet) => sheet.id === chosenId)?.id ?? sheets?.[0]?.id ?? null;
  const open = useLoad<PatientRecordSheetDetail>(openId ? myRecords.sheetPath(openId) : null, {
    fallback: 'Could not load this record.',
  });
  const detail = open.data;
  const error = (sheets ? '' : list.error) || (detail ? '' : open.error);

  return (
    <PatientPageFrame
      title="Hospital records"
      description="Results your doctor measured on hospital equipment and chose to share with you. Ask your doctor what they mean for you."
    >
      {error && <p role="alert" className="text-[13px] font-medium text-[var(--doc-error-text)]">{error}</p>}
      {sheets && <OlderData load={detail ? open : list} />}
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
                onClick={() => setChosenId(sheet.id)}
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
    </PatientPageFrame>
  );
}
