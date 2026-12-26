import { DAY_MS, SETTLING_IN_DAYS, daysWithoutPractice, isSlowingDown } from './patient-follow-up';
import type { GameTotals, PracticeDayTotals, PracticeTimes, PracticeWeek, WeekComparison } from './practice-totals';

/** One of the doctor's own patients, with practice facts but no scores. */
export interface CaseloadPatient {
  id: string;
  name: string;
  email: string;
  organizationName: string;
  accountActivated: boolean;
  createdAt: string;
  trialStartedAt: string | null;
  /** When the newest unused invitation link stops working. */
  invitationExpiresAt: string | null;
  prescribedGameIds: string[];
  /** Null = the patient's home page suggests the usual number. */
  gamesPerDay: number | null;
  planChangedAt: string | null;
  lastPracticeAt: string | null;
  sessionsLast7Days: number;
  /** The 7 days before those. */
  sessionsPrevious7Days: number;
  /** Prescribed games finished at least once in the last 7 days. */
  planGamesPlayedLast7Days: number;
  accuracyDrop: AccuracyDrop | null;
  hospitalResults: number;
  lastHospitalResultOn: string | null;
}

/** Same game and same level, the last 14 days compared with the 14 before. In percent. */
export interface AccuracyDrop {
  gameId: string;
  levelId: string | null;
  now: number;
  before: number;
}

export interface DoctorCaseload {
  patients: CaseloadPatient[];
  /** The last 30 days, oldest first. */
  days: PracticeDayTotals[];
}

/** The doctor's own patients as graphs. Scores are not part of it. */
export interface DoctorInsights extends DoctorCaseload, PracticeTimes {
  /** The last 7 days next to the 7 days before. */
  sessions: WeekComparison;
  practising: WeekComparison;
  /** The last 8 weeks, oldest first. */
  weeks: PracticeWeek[];
  games: GameTotals[];
}

/** How many days, today included, the recent practice page can show. */
export const PRACTICE_DAYS = [1, 7, 30] as const;
export type PracticeDays = (typeof PRACTICE_DAYS)[number];

/** The most sessions listed under one patient. The rest are on the patient's own page. */
export const PRACTICE_SESSIONS_SHOWN = 15;

export interface PatientPractice {
  id: string;
  name: string;
  organizationName: string;
  lastPracticeAt: string;
  sessions: number;
  daysPractised: number;
  gameIds: string[];
}

export interface RecentPractice {
  /** Patients who practised in the period, latest first. */
  patients: PatientPractice[];
  /** Patients with an open account who did not. */
  withoutPractice: number;
}

/** A finished game without its scores. */
export interface CaseloadSession {
  id: string;
  gameId: string;
  levelId: string | null;
  recordedAt: string;
  durationSec: number;
}

/** Why a doctor may want to look at a patient, most urgent first. These are not medical conclusions. */
export const REVIEW_REASONS = [
  { value: 'no_games', label: 'Waiting for games', help: 'No games in their plan yet.' },
  { value: 'stopped', label: 'Stopped practising', help: 'No practice for 7 days or more.' },
  { value: 'slowing', label: 'Slowing down', help: 'Half as many sessions as the week before, or fewer.' },
  { value: 'accuracy', label: 'Accuracy is lower', help: 'Lower in one game and level than two weeks before. Open the results to see why.' },
  { value: 'not_started', label: 'Never played', help: 'Has had an account for 3 days or more.' },
] as const;

export type ReviewReason = (typeof REVIEW_REASONS)[number]['value'];

export function reviewReason(patient: CaseloadPatient, now = new Date()): ReviewReason | null {
  // Someone who has not accepted the invitation is on the Invitations page.
  if (!patient.accountActivated && !patient.lastPracticeAt) return null;
  if (patient.prescribedGameIds.length === 0) return 'no_games';
  const days = daysWithoutPractice(patient, now);
  if (!patient.lastPracticeAt) return days >= SETTLING_IN_DAYS ? 'not_started' : null;
  if (days >= 7) return 'stopped';
  if (isSlowingDown(patient)) return 'slowing';
  return patient.accuracyDrop ? 'accuracy' : null;
}

export type InvitationState = 'waiting' | 'expiring' | 'expired';

export function invitationState(expiresAt: string | null, now = new Date()): InvitationState {
  const left = expiresAt ? Date.parse(expiresAt) - now.getTime() : 0;
  if (left <= 0) return 'expired';
  return left <= DAY_MS ? 'expiring' : 'waiting';
}
