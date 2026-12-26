'use client';

import { useId, useState } from 'react';
import {
  formatRecordValue,
  isUnusualRecordValue,
  parseRecordValues,
  recordFieldName,
  recordVisits,
  type RecordEntry,
  type RecordEntryInput,
  type RecordEntryStatus,
  type RecordField,
  type RecordValue,
} from '@candela/shared';
import dash from '@/components/doctor/DoctorDashboard.module.css';
import { formatDay, localToday } from './records-api';
import styles from './records.module.css';

export type EntryValues = Omit<RecordEntryInput, 'id' | 'sheetVersion'>;

interface Props {
  patientName: string;
  sheetName: string;
  fields: RecordField[];
  /** The result being corrected, if any. */
  entry?: RecordEntry;
  /** The patient's other results on this sheet, for "last time" and typing checks. */
  history: RecordEntry[];
  nextPatient?: { id: string; name: string } | null;
  onSave: (values: EntryValues, thenNext: boolean) => Promise<void>;
  onCancel: () => void;
}

export function EntryForm({ patientName, sheetName, fields, entry, history, nextPatient, onSave, onCancel }: Props) {
  const uid = useId();
  const [testedOn, setTestedOn] = useState(entry?.testedOn ?? localToday());
  const [testedTime, setTestedTime] = useState(entry?.testedTime ?? '');
  const [approximate, setApproximate] = useState(entry?.dateApproximate ?? false);
  const [status, setStatus] = useState<RecordEntryStatus>(entry?.status ?? 'completed');
  const [reason, setReason] = useState(entry?.statusReason ?? '');
  const [notes, setNotes] = useState(entry?.notes ?? '');
  const [text, setText] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(entry?.values ?? {}).map(([id, value]) => [id, String(value)])),
  );
  const [error, setError] = useState('');
  const [unusual, setUnusual] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const ordered = recordVisits(history.filter((item) => item.id !== entry?.id)).flatMap((visit) => visit.tries);
  const sameUnit = (item: RecordEntry, field: RecordField) =>
    (item.fields.find((saved) => saved.id === field.id)?.unit ?? '') === (field.unit ?? '');
  const lastEntry = (field: RecordField) => [...ordered].reverse().find((item) => item.values[field.id] !== undefined);

  const setValue = (id: string, value: string) => {
    setText((current) => ({ ...current, [id]: value }));
    setUnusual([]);
  };

  async function save(thenNext: boolean) {
    const values: Record<string, RecordValue> = {};
    if (status !== 'missed') {
      for (const field of fields) {
        const raw = (text[field.id] ?? '').trim();
        if (!raw) continue;
        if (field.type === 'number') {
          const value = Number(raw);
          if (!Number.isFinite(value)) {
            setError(`${recordFieldName(field)}: enter a number, using a dot for decimals.`);
            return;
          }
          values[field.id] = value;
        } else {
          values[field.id] = field.type === 'yesno' ? raw === 'true' : raw;
        }
      }
    }
    if (testedOn > localToday()) {
      setError('The test date cannot be in the future.');
      return;
    }
    const parsed = parseRecordValues(fields, values, status);
    if (parsed.ok === false) {
      setError(parsed.error);
      return;
    }
    setError('');
    if (unusual.length === 0 && status === 'completed') {
      const found = fields.filter((field) => {
        const value = values[field.id];
        const earlier = ordered
          .filter((item) => sameUnit(item, field))
          .map((item) => item.values[field.id])
          .filter((item): item is number => typeof item === 'number');
        return typeof value === 'number' && isUnusualRecordValue(earlier, value);
      });
      if (found.length) {
        setUnusual(found.map((field) => `${recordFieldName(field)}: ${formatRecordValue(field, values[field.id])}`));
        return;
      }
    }
    setSaving(true);
    try {
      await onSave(
        {
          testedOn,
          testedTime: testedTime || null,
          dateApproximate: approximate,
          status,
          statusReason: status === 'completed' ? null : reason.trim() || null,
          values: parsed.values,
          notes: notes.trim() || null,
        },
        thenNext,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the result.');
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save(false);
      }}
      className={`${dash.card} space-y-5 p-5`}
    >
      <div>
        <p className="text-[12px] font-semibold text-[var(--doc-muted)]">{entry ? 'Correct a result for' : 'New result for'}</p>
        <h3 className="text-[21px] font-semibold leading-tight">{patientName}</h3>
        <p className="text-[13px] text-[var(--doc-muted)]">{sheetName}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className={styles.label} htmlFor={`${uid}-date`}>Test date</label>
          <input id={`${uid}-date`} type="date" required max={localToday()} value={testedOn} onChange={(e) => setTestedOn(e.target.value)} className={styles.input} />
        </div>
        <div>
          <label className={styles.label} htmlFor={`${uid}-time`}>Time (optional)</label>
          <input id={`${uid}-time`} type="time" value={testedTime} onChange={(e) => setTestedTime(e.target.value)} className={styles.input} />
        </div>
        <div>
          <label className={styles.label} htmlFor={`${uid}-status`}>Test was</label>
          <select id={`${uid}-status`} value={status} onChange={(e) => { setStatus(e.target.value as RecordEntryStatus); setUnusual([]); }} className={styles.input}>
            <option value="completed">Completed</option>
            <option value="incomplete">Not completed</option>
            <option value="missed">Missed</option>
          </select>
        </div>
        <label className={`${styles.check} sm:col-span-3`}>
          <input type="checkbox" checked={approximate} onChange={(e) => setApproximate(e.target.checked)} />
          The exact date is not known
        </label>
        {status !== 'completed' && (
          <div className="sm:col-span-3">
            <label className={styles.label} htmlFor={`${uid}-reason`}>Reason (optional)</label>
            <input id={`${uid}-reason`} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} className={styles.input} />
          </div>
        )}
      </div>

      {status !== 'missed' && (
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((field) => {
            const previous = lastEntry(field);
            const id = `${uid}-${field.id}`;
            const common = { id, value: text[field.id] ?? '', className: styles.input } as const;
            return (
              <div key={field.id} className={field.type === 'text' ? 'sm:col-span-2' : ''}>
                <label className={styles.label} htmlFor={id}>
                  {recordFieldName(field)}
                  {field.unit ? ` (${field.unit})` : ''}
                  {field.required ? '' : ' · optional'}
                </label>
                {field.type === 'choice' || field.type === 'yesno' ? (
                  <select {...common} onChange={(e) => setValue(field.id, e.target.value)}>
                    <option value="">Choose…</option>
                    {field.type === 'yesno' ? (
                      <>
                        <option value="true">Yes</option>
                        <option value="false">No</option>
                      </>
                    ) : (
                      field.options?.map((option) => <option key={option} value={option}>{option}</option>)
                    )}
                  </select>
                ) : (
                  <input
                    {...common}
                    type={field.type === 'date' ? 'date' : 'text'}
                    inputMode={field.type === 'number' ? 'decimal' : undefined}
                    autoComplete="off"
                    maxLength={2000}
                    onChange={(e) => setValue(field.id, e.target.value)}
                  />
                )}
                {previous && (
                  <p className="mt-1 text-[12px] text-[var(--doc-muted)]">
                    Last time: {formatRecordValue(previous.fields.find((item) => item.id === field.id), previous.values[field.id])},{' '}
                    {formatDay(previous.testedOn)}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div>
        <label className={styles.label} htmlFor={`${uid}-notes`}>Notes (optional, not shown to the patient)</label>
        <textarea id={`${uid}-notes`} rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className={styles.input} />
      </div>

      {error && <p role="alert" className="text-[13px] font-medium text-[var(--doc-error-text)]">{error}</p>}
      {unusual.length > 0 && (
        <div role="alert" className="rounded-[10px] border border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] px-4 py-3 text-[13px] text-[var(--doc-warning-text)]">
          <p className="font-semibold">Please check. This is far from {patientName}&apos;s earlier results:</p>
          <ul className="mt-1 list-disc pl-5">{unusual.map((item) => <li key={item}>{item}</li>)}</ul>
          <p className="mt-1">If it is right, save again.</p>
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={saving} onClick={onCancel} className={dash.secondaryBtn}>Cancel</button>
        {nextPatient && (
          <button type="button" disabled={saving} onClick={() => void save(true)} className={dash.secondaryBtn}>
            Save and next: {nextPatient.name}
          </button>
        )}
        <button type="submit" disabled={saving} className={dash.primaryBtn}>
          {saving ? 'Saving…' : unusual.length ? 'Save anyway' : 'Save'}
        </button>
      </div>
    </form>
  );
}
