import { describe, expect, it } from 'vitest';
import { hospitalLogLabel, practiceStatus } from './hospital-admin';

describe('hospital admin', () => {
  it('sorts patients by how long ago they practised', () => {
    const on = (lastPracticeOn: string | null, accountActivated = true) =>
      practiceStatus({ lastPracticeOn, accountActivated }, '2026-12-27');
    expect(on('2026-12-27')).toBe('Practised this week');
    expect(on('2026-12-21')).toBe('Practised this week');
    expect(on('2026-12-20')).toBe('Stopped for a week or more');
    expect(on('2026-11-27')).toBe('Stopped for a month or more');
    expect(on(null)).toBe('Never practised');
    expect(on(null, false)).toBe('Invitation not accepted');
  });

  it('names log entries in plain words', () => {
    expect(hospitalLogLabel('patient_moved')).toBe('Patient moved to another doctor');
    expect(hospitalLogLabel('blocked_membership_change')).toBe('Blocked membership change');
  });
});
