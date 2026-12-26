import { describe, expect, it } from 'vitest';
import {
  buildRecordPlot,
  isRecordDate,
  isUnusualRecordValue,
  parseRecordSheetDefinition,
  parseRecordValues,
  recordChange,
  recordFieldTypeConflict,
  recordOverdueDays,
  recordVisits,
  visibleRecordFolderIds,
  type RecordEntry,
  type RecordFolder,
  type RecordSheetDefinition,
} from './device-records';

function definition(overrides: Record<string, unknown> = {}): RecordSheetDefinition {
  const result = parseRecordSheetDefinition({
    fields: [
      { id: 'time', label: 'Time', type: 'number', unit: 'sec', required: true, better: 'lower', min: 0 },
      { id: 'hits', label: 'Hits', type: 'number', better: 'higher' },
      { id: 'mood', label: 'Mood', type: 'choice', options: ['Good', 'Tired'] },
    ],
    graphs: [{ id: 'g', title: 'Time', type: 'line', view: 'value', x: 'visit', series: [{ fieldId: 'time' }], showTrend: true }],
    expectedEveryDays: null,
    visitValue: 'average',
    ...overrides,
  });
  if (!result.ok) throw new Error(result.error);
  return result.definition;
}

let counter = 0;
function entry(sheet: RecordSheetDefinition, testedOn: string, time: number | null, extra: Partial<RecordEntry> = {}): RecordEntry {
  counter += 1;
  return {
    id: String(counter),
    sheetId: 's',
    testedOn,
    testedTime: null,
    dateApproximate: false,
    status: 'completed',
    statusReason: null,
    values: time === null ? {} : { time },
    fields: sheet.fields,
    notes: null,
    enteredByName: null,
    createdAt: `2026-01-01T00:00:${String(counter).padStart(2, '0')}Z`,
    updatedAt: '',
    corrected: false,
    ...extra,
  };
}

const folder = (id: string, parentId: string | null, extra: Partial<RecordFolder> = {}): RecordFolder => ({
  id, parentId, name: id, forEveryone: false, conditionIds: [], archived: false, ...extra,
});

describe('sheet layout', () => {
  const bad = (input: unknown) => {
    const result = parseRecordSheetDefinition(input);
    return result.ok ? null : result.error;
  };
  const field = { id: 'a', label: 'A', type: 'number', unit: 'sec' };

  it('refuses unusable layouts', () => {
    expect(bad(null)).toBeTruthy();
    expect(bad({ fields: [], graphs: [] })).toMatch(/at least one field/);
    expect(bad({ fields: [field, { ...field, id: 'b' }], graphs: [] })).toMatch(/used twice/);
    expect(bad({ fields: [{ ...field, type: 'choice', options: ['x'] }], graphs: [] })).toMatch(/two choices/);
  });

  it('allows the same name for each eye', () => {
    expect(bad({ fields: [{ ...field, eye: 'left' }, { ...field, id: 'b', eye: 'right' }], graphs: [] })).toBeNull();
  });

  it('refuses mixed units and text on a graph', () => {
    const graph = { id: 'g', title: 'G', series: [{ fieldId: 'a' }, { fieldId: 'b' }] };
    expect(bad({ fields: [field, { ...field, id: 'b', label: 'B', unit: 'cm' }], graphs: [graph] })).toMatch(/different units/);
    expect(bad({ fields: [field, { id: 'b', label: 'B', type: 'text' }], graphs: [graph] })).toMatch(/not a number/);
  });

  it('drops unknown keys', () => {
    const result = parseRecordSheetDefinition({ fields: [{ ...field, evil: 1 }], graphs: [] });
    expect(result.ok && 'evil' in result.definition.fields[0]).toBe(false);
  });

  it('refuses changing the type of a saved field', () => {
    const { fields } = definition();
    expect(recordFieldTypeConflict(fields, [{ ...fields[0], type: 'text' }])).toBeTruthy();
    expect(recordFieldTypeConflict(fields, [{ ...fields[0], label: 'New name' }])).toBeNull();
  });
});

describe('values', () => {
  const { fields } = definition();
  it('keeps zero and false as real values', () => {
    expect(parseRecordValues(fields, { time: 0 }, 'completed')).toEqual({ ok: true, values: { time: 0 } });
  });
  it('needs required fields only for a completed test', () => {
    expect(parseRecordValues(fields, { hits: 4 }, 'completed').ok).toBe(false);
    expect(parseRecordValues(fields, { hits: 4 }, 'incomplete')).toEqual({ ok: true, values: { hits: 4 } });
    expect(parseRecordValues(fields, { hits: 4 }, 'missed')).toEqual({ ok: true, values: {} });
  });
  it('refuses wrong types, ranges, choices and unknown fields', () => {
    for (const values of [{ time: '4' }, { time: -1 }, { time: NaN }, { time: 1, mood: 'Bad' }, { time: 1, other: 2 }]) {
      expect(parseRecordValues(fields, values, 'completed').ok).toBe(false);
    }
  });
  it('checks real calendar dates', () => {
    expect(isRecordDate('2026-02-29')).toBe(false);
    expect(isRecordDate('2028-02-29')).toBe(true);
  });
});

describe('folders', () => {
  const folders = [
    folder('general', null, { forEveryone: true }),
    folder('field-loss', null, { conditionIds: ['c1'] }),
    folder('scan', 'field-loss'),
    folder('squint', null, { conditionIds: ['c2'] }),
    folder('prism', 'squint'),
    folder('old', 'general', { archived: true }),
    folder('old-child', 'old'),
  ];
  it('shows general and matching folders with their subfolders', () => {
    expect(visibleRecordFolderIds(folders, ['c1'], [])).toEqual(['general', 'field-loss', 'scan']);
    expect(visibleRecordFolderIds(folders, [], [])).toEqual(['general']);
  });
  it('adds one extra folder without opening its siblings', () => {
    expect(visibleRecordFolderIds(folders, [], ['prism'])).toEqual(['general', 'prism']);
  });
  it('does not hang on a loop', () => {
    expect(visibleRecordFolderIds([folder('a', 'b'), folder('b', 'a')], [], [])).toEqual([]);
  });
});

describe('visits and graphs', () => {
  const sheet = definition();
  const plot = (entries: RecordEntry[], x?: 'visit' | 'date' | 'weeks') => buildRecordPlot(sheet, sheet.graphs[0], entries, x);

  it('orders late entries by test date and joins same-day tries', () => {
    const visits = recordVisits([entry(sheet, '2026-02-20', 40), entry(sheet, '2026-01-01', 50), entry(sheet, '2026-01-01', 60)]);
    expect(visits.map((visit) => [visit.number, visit.date, visit.tries.length])).toEqual([[1, '2026-01-01', 2], [2, '2026-02-20', 1]]);
    expect(plot([entry(sheet, '2026-01-01', 50), entry(sheet, '2026-01-01', 60)]).series[0].points[0].y).toBe(55);
  });

  it('spaces by visit or by real time and marks the long gap', () => {
    const entries = ['2026-01-01', '2026-01-04', '2026-02-20', '2026-02-25'].map((date) => entry(sheet, date, 50));
    const points = plot(entries).series[0].points;
    expect(points.map((point) => point.x)).toEqual([1, 2, 3, 4]);
    expect(points.map((point) => point.longGap)).toEqual([false, false, true, false]);
    expect(points[2].gapDays).toBe(47);
    expect(plot(entries, 'weeks').series[0].points[1].x).toBeCloseTo(3 / 7);
  });

  it('never plots a missed or incomplete test as a number', () => {
    const result = plot([
      entry(sheet, '2026-01-01', 50),
      entry(sheet, '2026-01-08', null, { status: 'missed' }),
      entry(sheet, '2026-01-15', 3, { status: 'incomplete' }),
    ]);
    expect(result.series[0].points).toHaveLength(1);
    expect(result.unfinished.map((item) => item.status)).toEqual(['missed', 'incomplete']);
  });

  it('leaves out results saved in another unit', () => {
    const old = entry(sheet, '2026-01-01', 50000, { fields: sheet.fields.map((f) => (f.id === 'time' ? { ...f, unit: 'ms' } : f)) });
    const result = plot([old, entry(sheet, '2026-01-08', 48)]);
    expect(result.series[0].points.map((point) => point.y)).toEqual([48]);
    expect(result.otherUnitCount).toBe(1);
  });

  it('shows change from the first result', () => {
    const graph = { ...sheet.graphs[0], view: 'change' as const };
    const result = buildRecordPlot(sheet, graph, [entry(sheet, '2026-01-01', 50), entry(sheet, '2026-01-08', 44)]);
    expect(result.series[0].points.map((point) => point.y)).toEqual([0, -6]);
  });

  it('waits for enough results before a trend', () => {
    const entries = [1, 8, 15, 22, 29].map((day, i) => entry(sheet, `2026-01-${String(day).padStart(2, '0')}`, 60 - i));
    expect(plot(entries.slice(0, 2)).series[0].trend).toBeNull();
    expect(plot(entries.slice(0, 3)).series[0].trend?.early).toBe(true);
    expect(plot(entries).series[0].trend).toMatchObject({ early: false, from: { y: 60 }, to: { y: 56 } });
  });

  it('uses the best try in the right direction', () => {
    const best = definition({ visitValue: 'best' });
    const result = buildRecordPlot(best, best.graphs[0], [entry(best, '2026-01-01', 50), entry(best, '2026-01-01', 42)]);
    expect(result.series[0].points[0].y).toBe(42);
  });
});

describe('hints', () => {
  it('reads improvement from the sheet', () => {
    const [time] = definition().fields;
    expect(recordChange(time, 50, 40)).toBe('better');
    expect(recordChange({ ...time, better: 'none' }, 50, 40)).toBe('changed');
  });
  it('flags likely typing mistakes only with enough history', () => {
    expect(isUnusualRecordValue([48, 50, 52], 480)).toBe(true);
    expect(isUnusualRecordValue([48, 50, 52], 45)).toBe(false);
    expect(isUnusualRecordValue([48, 50], 480)).toBe(false);
  });
  it('knows when a test is due', () => {
    expect(recordOverdueDays('2026-01-01', 7, '2026-01-07')).toBeNull();
    expect(recordOverdueDays('2026-01-01', 7, '2026-01-10')).toBe(2);
    expect(recordOverdueDays('2026-01-01', null, '2026-03-01')).toBeNull();
  });
});
