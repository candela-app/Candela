'use client';

import {
  daysBetween,
  formatRecordValue,
  recordChange,
  recordFieldName,
  recordVisitNumber,
  recordVisits,
  type RecordEntry,
  type RecordField,
  type RecordSheetDefinition,
} from '@candela/shared';
import { RecordGraphCard } from './RecordGraphCard';
import { formatDay } from './records-api';
import styles from './records.module.css';

const CHANGE_STYLE = {
  better: 'text-[var(--doc-success-text)]',
  worse: 'text-[var(--doc-error-text)]',
  same: 'text-[var(--doc-muted)]',
  changed: 'text-[var(--doc-muted)]',
} as const;
const CHANGE_WORD = { better: ' (better)', worse: ' (worse)', same: '', changed: '' } as const;

interface Props {
  definition: RecordSheetDefinition;
  entries: RecordEntry[];
  showNotes?: boolean;
  rowActions?: (entry: RecordEntry) => React.ReactNode;
}

/** Summary, graphs and table for one sheet. Used by doctors and patients. */
export function SheetResults({ definition, entries, showNotes = false, rowActions }: Props) {
  const visits = recordVisits(entries);
  const summaries = definition.fields
    .filter((field) => field.type === 'number')
    .flatMap((field) => {
      const values = visits.flatMap((visit) => {
        const { value } = recordVisitNumber(visit, field, definition.visitValue);
        return value === null ? [] : [{ value, date: visit.date }];
      });
      return values.length ? [{ field, first: values[0], last: values[values.length - 1], count: values.length }] : [];
    });

  // Fields removed from the sheet still have results, so they keep a column.
  const columns: RecordField[] = [...definition.fields];
  for (const entry of entries) {
    for (const field of entry.fields) {
      if (entry.values[field.id] !== undefined && !columns.some((item) => item.id === field.id)) columns.push(field);
    }
  }
  const visitOf = new Map(
    visits.flatMap((visit) => [...visit.tries, ...visit.unfinished].map((entry) => [entry.id, visit.number] as const)),
  );
  const newestFirst = visits.flatMap((visit) => [...visit.tries, ...visit.unfinished]).reverse();

  if (entries.length === 0) {
    return (
      <p className="rounded-[13px] border border-dashed border-[var(--doc-border-strong)] bg-white p-8 text-center text-[13px] text-[var(--doc-muted)]">
        No results yet.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {summaries.length > 0 && (
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {summaries.map(({ field, first, last, count }) => {
            const difference = last.value - first.value;
            const change = recordChange(field, first.value, last.value);
            return (
              <div key={field.id} className="rounded-[13px] border border-[var(--doc-border)] bg-white p-4">
                <dt className="text-[12px] text-[var(--doc-muted)]">{recordFieldName(field)}</dt>
                <dd>
                  <span className="mt-1 block text-[21px] font-semibold tabular-nums">{formatRecordValue(field, last.value)}</span>
                  <span className={`block text-[12px] ${CHANGE_STYLE[change]}`}>
                    {count === 1
                      ? `Starting point · ${formatDay(first.date)}`
                      : change === 'same'
                        ? `No change since ${formatDay(first.date)}`
                        : `${formatRecordValue(field, Math.abs(difference))} ${difference > 0 ? 'higher' : 'lower'}${CHANGE_WORD[change]} since ${formatDay(first.date)}`}
                  </span>
                </dd>
              </div>
            );
          })}
        </dl>
      )}

      {definition.graphs.length > 0 && (
        <div className="grid grid-cols-1 gap-4">
          {definition.graphs.map((graph) => (
            <RecordGraphCard key={graph.id} definition={definition} graph={graph} entries={entries} />
          ))}
        </div>
      )}

      <section className="overflow-hidden rounded-[13px] border border-[var(--doc-border)] bg-white">
        <h3 className="px-4 pt-4 text-[15px] font-semibold">All results</h3>
        <div className="mt-2 overflow-x-auto">
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Visit</th>
                <th scope="col">Tested on</th>
                {columns.map((field) => (
                  <th key={field.id} scope="col">{recordFieldName(field)}</th>
                ))}
                {showNotes && <th scope="col">Notes</th>}
                {rowActions && <th scope="col"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {newestFirst.map((entry) => (
                <tr key={entry.id}>
                  <td className="tabular-nums">{visitOf.get(entry.id)}</td>
                  <td className="whitespace-nowrap">
                    {entry.dateApproximate ? '~ ' : ''}
                    {formatDay(entry.testedOn)}
                    {entry.testedTime ? `, ${entry.testedTime}` : ''}
                    {entry.status !== 'completed' && (
                      <span className="block text-[12px] text-[var(--doc-warning-text)]">
                        {entry.status === 'missed' ? 'Missed' : 'Not completed'}
                        {entry.statusReason ? `: ${entry.statusReason}` : ''}
                      </span>
                    )}
                    {entry.corrected && <span className="block text-[12px] text-[var(--doc-muted)]">Corrected</span>}
                  </td>
                  {columns.map((field) => (
                    <td key={field.id} className="tabular-nums">
                      {formatRecordValue(
                        entry.fields.find((item) => item.id === field.id) ?? field,
                        typeof entry.values[field.id] === 'string' && field.type === 'date'
                          ? formatDay(entry.values[field.id] as string)
                          : entry.values[field.id],
                      )}
                    </td>
                  ))}
                  {showNotes && <td className="min-w-[140px] max-w-[260px] whitespace-pre-wrap break-words">{entry.notes ?? '—'}</td>}
                  {rowActions && <td className="whitespace-nowrap">{rowActions(entry)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {visits.length > 1 && (
          <p className="px-4 py-3 text-[12px] text-[var(--doc-muted)]">
            {visits.length} visits over {daysBetween(visits[0].date, visits[visits.length - 1].date)} days
          </p>
        )}
      </section>
    </div>
  );
}
