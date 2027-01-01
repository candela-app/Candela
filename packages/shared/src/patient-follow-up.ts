export const FOLLOW_UP_OUTCOMES = [
  { value: 'reached', label: 'Reached' },
  { value: 'no_answer', label: 'No answer' },
  { value: 'call_back', label: 'Call back later' },
  { value: 'technical_problem', label: 'Technical problem' },
  { value: 'stopped', label: 'Stopped using Kandela' },
  { value: 'do_not_call', label: 'Do not call again' },
] as const;

export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number]['value'];

export interface PatientFollowUp {
  id: string;
  outcome: FollowUpOutcome;
  note: string | null;
  /** YYYY-MM-DD, only for `call_back`. */
  callBackOn: string | null;
  /** Who made the call. Null when the account was deleted. */
  callerName: string | null;
  /** Who promised to call back, or took it over. Null means anyone may. */
  callBackBy: string | null;
  createdAt: string;
}

export interface CreateFollowUpRequest {
  outcome: FollowUpOutcome;
  note?: string;
  callBackOn?: string;
}

export interface PlatformPatient {
  id: string;
  name: string;
  /** Null when the employee’s role hides contact details. */
  email: string | null;
  /** Null for a direct user. */
  organizationId: string | null;
  organizationName: string | null;
  /** False while a hospital invitation has not been accepted. */
  accountActivated: boolean;
  createdAt: string;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  prescribedGames: number;
  sessionCount: number;
  lastPracticeAt: string | null;
  sessionsLast7Days: number;
  /** The 7 days before those. */
  sessionsPrevious7Days: number;
  /** The patient asked not to be called. */
  callsOff: boolean;
  /** Null when calls are off, without a number, or when the employee’s role hides contact details. */
  call: { name: string; phone: string; isGuardian: boolean } | null;
  /** Newest first. */
  followUps: PatientFollowUp[];
}

/** Why a patient may need attention, most urgent first. A patient counts under the first one that fits. */
export const CARE_REASONS = [
  { value: 'trial_ending', label: 'Practising, and the trial ends soon', help: 'Played this week. Call before the trial ends.' },
  { value: 'slowing', label: 'Slowing down', help: 'Half as many sessions as the week before, or fewer.' },
  { value: 'stopped', label: 'Stopped in the last month', help: 'No practice for 7 to 30 days.' },
  { value: 'no_games', label: 'Waiting for games', help: 'At a hospital, but no games prescribed yet.' },
  { value: 'not_started', label: 'Joined, but never played', help: 'Has had an account for 3 days or more.' },
  { value: 'not_joined', label: 'Invitation not accepted', help: 'Invited 3 days ago or more.' },
  { value: 'gone', label: 'Gone for over a month', help: 'No practice for more than 30 days.' },
] as const;

export type CareReason = (typeof CARE_REASONS)[number]['value'];

export const TRIAL_ENDING_SOON_DAYS = 3;
export const SETTLING_IN_DAYS = 3;
/** Fewer sessions than this in a week say little about a change. */
const SLOWING_FROM_SESSIONS = 4;

export function isSlowingDown(patient: Pick<PlatformPatient, 'sessionsLast7Days' | 'sessionsPrevious7Days'>): boolean {
  const before = patient.sessionsPrevious7Days;
  return before >= SLOWING_FROM_SESSIONS && patient.sessionsLast7Days * 2 <= before;
}

export function careReason(
  patient: Pick<
    PlatformPatient,
    | 'accountActivated'
    | 'createdAt'
    | 'lastPracticeAt'
    | 'organizationId'
    | 'prescribedGames'
    | 'sessionsLast7Days'
    | 'sessionsPrevious7Days'
    | 'trialEndsAt'
    | 'trialStartedAt'
  >,
  now = new Date(),
): CareReason | null {
  const days = daysWithoutPractice(patient, now);
  if (patient.lastPracticeAt) {
    if (days > 30) return 'gone';
    if (days >= 7) return 'stopped';
    const trialLeft = patient.trialEndsAt ? Date.parse(patient.trialEndsAt) - now.getTime() : 0;
    if (trialLeft > 0 && trialLeft <= TRIAL_ENDING_SOON_DAYS * DAY_MS) return 'trial_ending';
    return isSlowingDown(patient) ? 'slowing' : null;
  }
  if (!patient.accountActivated) return days >= SETTLING_IN_DAYS ? 'not_joined' : null;
  if (patient.organizationId && patient.prescribedGames === 0) return 'no_games';
  return days >= SETTLING_IN_DAYS ? 'not_started' : null;
}

export type TrialState = 'not_started' | 'active' | 'ended';

export function trialState(patient: Pick<PlatformPatient, 'trialEndsAt'>, now = new Date()): TrialState {
  if (!patient.trialEndsAt) return 'not_started';
  return Date.parse(patient.trialEndsAt) > now.getTime() ? 'active' : 'ended';
}

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days since the last practice, or since the account was ready to use if there was none. */
export function daysWithoutPractice(
  patient: Pick<PlatformPatient, 'lastPracticeAt' | 'trialStartedAt' | 'createdAt'>,
  now = new Date(),
): number {
  const since = patient.lastPracticeAt ?? patient.trialStartedAt ?? patient.createdAt;
  return Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / DAY_MS));
}

/** Only the newest call counts: a later call replaces an earlier promise to call back. */
export function isCallBackDue(patient: Pick<PlatformPatient, 'followUps'>, today: string): boolean {
  const last = patient.followUps[0];
  return last?.outcome === 'call_back' && last.callBackOn != null && last.callBackOn <= today;
}

/** Due call-backs first, then the longest without practice. */
export function sortForFollowUp(patients: readonly PlatformPatient[], today: string, now = new Date()): PlatformPatient[] {
  return patients.slice().sort(
    (a, b) =>
      Number(isCallBackDue(b, today)) - Number(isCallBackDue(a, today)) ||
      daysWithoutPractice(b, now) - daysWithoutPractice(a, now) ||
      a.name.localeCompare(b.name),
  );
}
