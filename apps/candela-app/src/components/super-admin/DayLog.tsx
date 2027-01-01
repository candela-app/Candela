import { DAY_MS, localDayKey } from '@candela/shared';
import { formatDate } from '@/components/admin/admin-types';
import { Badge } from '@/components/admin/AdminUi';
import { Rows } from './SuperAdminUi';

interface Entry {
  id: string;
  createdAt: string;
}

/** Newest day first, as the server sends them. */
function byDay<T extends Entry>(entries: T[]) {
  const today = localDayKey(new Date());
  const yesterday = localDayKey(new Date(Date.now() - DAY_MS));
  const days: Array<{ key: string; label: string; items: T[] }> = [];
  for (const entry of entries) {
    const key = localDayKey(new Date(entry.createdAt));
    if (days[days.length - 1]?.key !== key) {
      days.push({ key, label: key === today ? 'Today' : key === yesterday ? 'Yesterday' : formatDate(entry.createdAt), items: [] });
    }
    days[days.length - 1].items.push(entry);
  }
  return days;
}

/** What happened, under the day it happened. Only what failed is marked. */
export function DayLog<T extends Entry>({
  entries,
  show,
}: {
  entries: T[];
  show: (entry: T) => { title: string; about: string | null; line: string; failed?: boolean };
}) {
  return (
    <>
      {byDay(entries).map(({ key, label, items }) => (
        <section key={key} aria-labelledby={`day-${key}`}>
          <h2 id={`day-${key}`} className="mb-2 text-[13px] font-semibold text-[var(--doc-muted)]">
            {label}
          </h2>
          <Rows>
            {items.map((entry) => {
              const { title, about, line, failed } = show(entry);
              return (
                <li key={entry.id} className="flex items-start gap-3 px-4 py-2.5 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[14px] leading-5">
                      <span className="font-semibold">{title}</span>
                      {about ? <span> · {about}</span> : null}
                    </p>
                    <p className="mt-0.5 break-words text-[12px] leading-4 text-[var(--doc-muted)]">{line}</p>
                  </div>
                  {failed ? <Badge tone="error">Failed</Badge> : null}
                  <time dateTime={entry.createdAt} className="shrink-0 text-[12px] leading-5 tabular-nums text-[var(--doc-muted)]">
                    {new Date(entry.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                  </time>
                </li>
              );
            })}
          </Rows>
        </section>
      ))}
    </>
  );
}
