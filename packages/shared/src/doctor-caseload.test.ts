import { describe, expect, it } from 'vitest';
import { invitationState, reviewReason, type CaseloadPatient } from './doctor-caseload';

const now = new Date('2026-12-26T12:00:00.000Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

const patient = (over: Partial<CaseloadPatient> = {}): CaseloadPatient => ({
  id: 'p', name: 'Test', email: 'p@example.test', organizationName: 'Clinic', accountActivated: true,
  createdAt: daysAgo(40), trialStartedAt: daysAgo(40), invitationExpiresAt: null, prescribedGameIds: ['sorting'],
  gamesPerDay: null, planChangedAt: null, lastPracticeAt: daysAgo(1), sessionsLast7Days: 5, sessionsPrevious7Days: 5,
  planGamesPlayedLast7Days: 1, accuracyDrop: null, hospitalResults: 0, lastHospitalResultOn: null, ...over,
});

describe('reviewReason', () => {
  it.each([
    ['practising as usual', {}, null],
    ['no games', { prescribedGameIds: [] }, 'no_games'],
    ['a week without practice', { lastPracticeAt: daysAgo(7), sessionsLast7Days: 0 }, 'stopped'],
    ['half as many sessions', { sessionsLast7Days: 2 }, 'slowing'],
    ['lower accuracy', { accuracyDrop: { gameId: 'sorting', levelId: null, now: 60, before: 90 } }, 'accuracy'],
    ['never played', { lastPracticeAt: null }, 'not_started'],
    ['joined yesterday', { lastPracticeAt: null, trialStartedAt: daysAgo(1) }, null],
    ['invitation not accepted', { lastPracticeAt: null, accountActivated: false, prescribedGameIds: [] }, null],
  ] as const)('%s', (_name, over, expected) => {
    expect(reviewReason(patient(over as Partial<CaseloadPatient>), now)).toBe(expected);
  });
});

it('tells when an invitation link stops working', () => {
  expect(invitationState(null, now)).toBe('expired');
  expect(invitationState(daysAgo(1), now)).toBe('expired');
  expect(invitationState(daysAgo(-0.5), now)).toBe('expiring');
  expect(invitationState(daysAgo(-3), now)).toBe('waiting');
});
