import { describe, expect, it } from 'vitest';
import { groupRecordAccessByDay, type RecordAccessItem } from './record-access';

function item(id: string, at: Date): RecordAccessItem {
  return { id, viewerName: 'Dr A', area: 'profile', at: at.toISOString() };
}

describe('groupRecordAccessByDay', () => {
  it('returns nothing for an empty list', () => {
    expect(groupRecordAccessByDay([])).toEqual([]);
  });

  it('groups by local day, keeps the order and keeps every entry', () => {
    const days = groupRecordAccessByDay([
      item('3', new Date(2026, 11, 26, 13, 0)),
      item('2', new Date(2026, 11, 26, 0, 5)),
      item('1', new Date(2026, 11, 25, 23, 55)),
    ]);
    expect(days.map((d) => [d.day, d.items.map((i) => i.id)])).toEqual([
      ['2026-12-26', ['3', '2']],
      ['2026-12-25', ['1']],
    ]);
  });
});
