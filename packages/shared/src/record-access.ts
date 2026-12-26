/** Which part of a patient's record was opened. */
export type RecordAccessArea = 'profile' | 'results' | 'device_records';

export const RECORD_ACCESS_AREA_LABELS: Record<RecordAccessArea, string> = {
  profile: 'Profile and assigned activities',
  results: 'Practice results',
  device_records: 'Hospital records',
};

export interface RecordAccessItem {
  id: string;
  viewerName: string;
  area: RecordAccessArea;
  at: string;
}

export interface RecordAccessDay {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  items: RecordAccessItem[];
}

export function localDayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Splits a newest-first list into days. Every entry is kept, so no visit is hidden. */
export function groupRecordAccessByDay(items: RecordAccessItem[]): RecordAccessDay[] {
  const days: RecordAccessDay[] = [];
  for (const item of items) {
    const day = localDayKey(new Date(item.at));
    const last = days[days.length - 1];
    if (last && last.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return days;
}
