import { describe, expect, it } from 'vitest';
import type { PatientAssignmentItem, PatientAssignmentRevision } from './auth-types';
import { MODULE_LEVELS } from './game-registry';
import { assignmentLevelNames, buildPrescriptionTimeline, comparePrescriptions, hasEveryLevel } from './prescription-timeline';

const [upper, lower, numeric] = MODULE_LEVELS.sorting;
const sorting = (...levels: { id: string }[]): PatientAssignmentItem => ({
  moduleId: 'sorting',
  levels: levels.map((level) => level.id),
});
const pursuit: PatientAssignmentItem = { moduleId: 'pursuit', levels: [] };

function revision(
  id: string,
  from: string,
  to: string | null,
  assignments: PatientAssignmentItem[],
  extra: Partial<PatientAssignmentRevision> = {},
): PatientAssignmentRevision {
  return {
    id,
    effectiveFrom: `2026-12-${from}:00.000Z`,
    effectiveTo: to ? `2026-12-${to}:00.000Z` : null,
    actorDoctorId: 'a',
    actorLabel: 'Dr A',
    assignments,
    sessionCount: 0,
    lastSessionAt: null,
    ...extra,
  };
}

describe('comparePrescriptions', () => {
  it('names what was added, changed and removed', () => {
    expect(comparePrescriptions([sorting(upper, lower), pursuit], [sorting(lower, numeric), { moduleId: 'rotatory', levels: [] }])).toEqual([
      { moduleId: 'rotatory', kind: 'added', levelsAdded: [], levelsRemoved: [] },
      { moduleId: 'sorting', kind: 'changed', levelsAdded: [numeric.name], levelsRemoved: [upper.name] },
      { moduleId: 'pursuit', kind: 'removed', levelsAdded: [], levelsRemoved: [] },
    ]);
  });

  it('ignores level order and renamed level ids', () => {
    expect(comparePrescriptions([sorting(upper, lower)], [sorting(lower, upper)])).toEqual([]);
    expect(
      comparePrescriptions(
        [{ moduleId: 'direction_sense', levels: ['mixed'] }],
        [{ moduleId: 'direction_sense', levels: ['straighten'] }],
      ),
    ).toEqual([]);
  });
});

describe('level names', () => {
  it('uses catalogue order and knows when every level is set', () => {
    const names = assignmentLevelNames('sorting', [numeric.id, upper.id]);
    expect(names).toEqual([upper.name, numeric.name]);
    expect(hasEveryLevel('sorting', names)).toBe(false);
    expect(hasEveryLevel('sorting', [upper.name, lower.name, numeric.name])).toBe(true);
  });
});

describe('buildPrescriptionTimeline', () => {
  it('returns nothing when no prescription was saved', () => {
    expect(buildPrescriptionTimeline([])).toEqual([]);
    expect(buildPrescriptionTimeline([revision('1', '01T10:00', null, [])])).toEqual([]);
  });

  it('shows ticks made together as one change and adds up their sessions', () => {
    const [entry, ...rest] = buildPrescriptionTimeline([
      revision('1', '01T10:00', '01T10:01', [sorting()]),
      revision('2', '01T10:01', '01T10:20', [sorting(upper)], { sessionCount: 1, lastSessionAt: '2026-12-01T10:10:00.000Z' }),
      revision('3', '01T10:20', null, [sorting(upper, lower)], { sessionCount: 4, lastSessionAt: '2026-12-05T10:00:00.000Z' }),
    ]);
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({
      id: '3',
      from: '2026-12-01T10:00:00.000Z',
      to: null,
      isFirst: true,
      sessionCount: 5,
      lastSessionAt: '2026-12-05T10:00:00.000Z',
    });
    expect(entry.changes).toEqual([
      { moduleId: 'sorting', kind: 'added', levelsAdded: [upper.name, lower.name], levelsRemoved: [] },
    ]);
  });

  it('keeps another doctor and a later visit apart, newest first', () => {
    const entries = buildPrescriptionTimeline([
      revision('1', '01T10:00', '01T10:05', [sorting(upper)]),
      revision('2', '01T10:05', '03T10:00', [sorting(upper), pursuit], { actorDoctorId: 'b', actorLabel: 'Dr B' }),
      revision('3', '03T10:00', null, [pursuit], { actorDoctorId: 'b', actorLabel: 'Dr B' }),
    ]);
    expect(entries.map((e) => [e.id, e.actorLabel, e.isFirst])).toEqual([
      ['3', 'Dr B', false],
      ['2', 'Dr B', false],
      ['1', 'Dr A', true],
    ]);
  });

  it('hides a change that was undone, and keeps its practice with the prescription in use', () => {
    const entries = buildPrescriptionTimeline([
      revision('1', '01T10:00', '03T10:00', [sorting(upper)], { sessionCount: 2, lastSessionAt: '2026-12-02T10:00:00.000Z' }),
      revision('2', '03T10:00', '03T10:01', [sorting(upper), pursuit]),
      revision('3', '03T10:01', null, [sorting(upper)], { sessionCount: 1, lastSessionAt: '2026-12-04T10:00:00.000Z' }),
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ id: '1', to: null, sessionCount: 3, lastSessionAt: '2026-12-04T10:00:00.000Z' });
  });
});
