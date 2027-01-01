import { describe, expect, it } from 'vitest';
import { careReason, daysWithoutPractice, isCallBackDue, sortForFollowUp, trialState, type PlatformPatient } from './patient-follow-up';

const now = new Date('2026-12-26T12:00:00Z');
const today = '2026-12-26';

function patient(id: string, extra: Partial<PlatformPatient> = {}): PlatformPatient {
  return {
    id, name: id, email: `${id}@example.test`, organizationId: null, organizationName: null,
    accountActivated: true, createdAt: '2026-12-01T12:00:00Z', trialStartedAt: null, trialEndsAt: null,
    prescribedGames: 0, sessionCount: 0, lastPracticeAt: null, sessionsLast7Days: 0, sessionsPrevious7Days: 0, callsOff: false, call: null, followUps: [], ...extra,
  };
}
const callBack = (callBackOn: string) => ({ id: 'f', outcome: 'call_back' as const, note: null, callBackOn, callerName: null, callBackBy: null, createdAt: '' });

describe('patient follow-up', () => {
  it('knows the trial state', () => {
    expect(trialState(patient('a'), now)).toBe('not_started');
    expect(trialState(patient('a', { trialEndsAt: '2026-12-26T12:00:01Z' }), now)).toBe('active');
    expect(trialState(patient('a', { trialEndsAt: '2026-12-26T12:00:00Z' }), now)).toBe('ended');
  });

  it('counts from the last practice, or from the start when there was none', () => {
    expect(daysWithoutPractice(patient('a', { lastPracticeAt: '2026-12-19T12:00:00Z' }), now)).toBe(7);
    expect(daysWithoutPractice(patient('a', { trialStartedAt: '2026-12-20T12:00:00Z' }), now)).toBe(6);
    expect(daysWithoutPractice(patient('a'), now)).toBe(25);
  });

  it('puts due call-backs first and ignores a promise replaced by a newer call', () => {
    const due = patient('due', { lastPracticeAt: '2026-12-25T12:00:00Z', followUps: [callBack(today)] });
    const later = patient('later', { lastPracticeAt: '2026-12-24T12:00:00Z', followUps: [callBack('2026-12-27')] });
    const old = patient('old');
    const answered = { ...callBack(today), outcome: 'reached' as const, callBackOn: null };
    expect(isCallBackDue(patient('x', { followUps: [answered, callBack(today)] }), today)).toBe(false);
    expect(sortForFollowUp([later, old, due], today, now).map((row) => row.id)).toEqual(['due', 'old', 'later']);
  });
});

describe('who needs attention', () => {
  const reason = (extra: Partial<PlatformPatient>) => careReason(patient('a', extra), now);
  const played = (daysAgo: number, last7 = 0, previous7 = 0) => ({
    lastPracticeAt: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(),
    sessionsLast7Days: last7, sessionsPrevious7Days: previous7,
  });

  it('follows how long ago they practised', () => {
    expect(reason(played(6.9, 1))).toBeNull();
    expect(reason(played(7))).toBe('stopped');
    expect(reason(played(30))).toBe('stopped');
    expect(reason(played(31))).toBe('gone');
  });

  it('sees a slow-down only when there was enough practice before', () => {
    expect(reason(played(1, 2, 4))).toBe('slowing');
    expect(reason(played(1, 3, 4))).toBeNull();
    expect(reason(played(1, 1, 3))).toBeNull();
  });

  it('puts an ending trial before a slow-down, but not after the trial ended', () => {
    expect(reason({ ...played(1, 1, 8), trialEndsAt: '2026-12-28T12:00:00Z' })).toBe('trial_ending');
    expect(reason({ ...played(1, 5, 5), trialEndsAt: '2026-12-30T12:00:00Z' })).toBeNull();
    expect(reason({ ...played(1, 1, 8), trialEndsAt: '2026-12-25T12:00:00Z' })).toBe('slowing');
  });

  it('separates why someone never played', () => {
    expect(reason({ accountActivated: false })).toBe('not_joined');
    expect(reason({ accountActivated: false, createdAt: '2026-12-25T12:00:00Z' })).toBeNull();
    expect(reason({ organizationId: 'h' })).toBe('no_games');
    expect(reason({ organizationId: 'h', prescribedGames: 2 })).toBe('not_started');
    expect(reason({ createdAt: '2026-12-25T12:00:00Z' })).toBeNull();
  });
});
