import { DAY_MS } from './patient-follow-up';
import type { PracticeDayTotals, PracticeWeek, WeekComparison } from './practice-totals';

/** Someone at the hospital who has not opened their account yet. */
export interface HospitalInvitation {
  id: string;
  kind: 'doctor' | 'patient';
  name: string;
  email: string;
  /** Who the patient is assigned to. Null for doctors. */
  doctorName: string | null;
  createdAt: string;
  /** When the newest unused link stops working. */
  expiresAt: string | null;
}

/** Practice dates only. Hospital administrators do not see results. */
export interface HospitalPatientActivity {
  id: string;
  name: string;
  doctorId: string | null;
  doctorName: string | null;
  accountActivated: boolean;
  /** The day of the last finished game, such as "2026-12-26". */
  lastPracticeOn: string | null;
  daysPractisedLast30: number;
}

/** The hospital as graphs. Totals and dates only: no games, times of day or results. */
export interface HospitalInsights {
  patients: number;
  /** The last 7 days next to the 7 days before. */
  practising: WeekComparison;
  /** Patients in each practice status, in the order of `PRACTICE_STATUSES`. */
  statuses: number[];
  /** Patients by days with practice in the last 30, in the order of `PRACTICE_REGULARITY`. */
  regularity: number[];
  /** Everyone who works here now, the most patients first. */
  doctors: Array<{ id: string; name: string; patients: number; practising: number }>;
  withoutDoctor: number;
  /** The last 30 days, oldest first. */
  days: PracticeDayTotals[];
  /** The last 8 weeks, oldest first. */
  weeks: PracticeWeek[];
  /** Sessions in the last 30 days, Monday first. */
  weekdays: number[];
}

/** Days with practice in the last 30, from few to many. */
export const PRACTICE_REGULARITY = [
  { label: 'No days', upTo: 0 },
  { label: '1 to 5', upTo: 5 },
  { label: '6 to 10', upTo: 10 },
  { label: '11 to 20', upTo: 20 },
  { label: 'Over 20', upTo: Infinity },
] as const;

export interface HospitalReportMonth {
  /** The first day of the month. */
  month: string;
  newPatients: number;
  patientsPractised: number;
  sessions: number;
  /** Days with practice, added up over all patients. */
  practiceDays: number;
}

export interface HospitalAdministrator {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  invitationPending: boolean;
  isYou: boolean;
  createdAt: string;
}

export interface AddAdministratorRequest {
  name: string;
  email: string;
  phone: string;
}

export interface AddAdministratorResponse {
  email: string;
  /** Null when the person already has a password and can sign in straight away. */
  invitation: { emailSent: boolean; expiresAt: string } | null;
}

export interface HospitalLogEntry {
  id: string;
  action: string;
  /** Null when the account no longer exists. */
  actorName: string | null;
  /** True when Kandela did it, not someone at the hospital. */
  byKandela: boolean;
  subjectName: string | null;
  /** The new doctor, when a patient moved. */
  doctorName: string | null;
  reason: string | null;
  createdAt: string;
}

export interface HospitalLogPage {
  entries: HospitalLogEntry[];
  nextBefore: string | null;
}

/** From the most active to the least. */
export const PRACTICE_STATUSES = [
  'Practised this week',
  'Stopped for a week or more',
  'Stopped for a month or more',
  'Never practised',
  'Invitation not accepted',
] as const;
export type PracticeStatus = (typeof PRACTICE_STATUSES)[number];

/** `today` is a day such as "2026-12-27". */
export function practiceStatus(
  patient: Pick<HospitalPatientActivity, 'lastPracticeOn' | 'accountActivated'>,
  today: string,
): PracticeStatus {
  if (!patient.lastPracticeOn) return patient.accountActivated ? 'Never practised' : 'Invitation not accepted';
  const days = (Date.parse(today) - Date.parse(patient.lastPracticeOn)) / DAY_MS;
  return days < 7 ? PRACTICE_STATUSES[0] : days < 30 ? PRACTICE_STATUSES[1] : PRACTICE_STATUSES[2];
}

const HOSPITAL_LOG_ACTIONS: Record<string, string> = {
  doctor_membership_created: 'Doctor joined',
  doctor_membership_suspended: 'Doctor suspended',
  doctor_membership_reactivated: 'Doctor reactivated',
  doctor_membership_ended: 'Doctor left',
  doctor_emergency_suspended: 'Doctor suspended urgently',
  patient_linked: 'Patient linked to a doctor',
  patient_moved: 'Patient moved to another doctor',
  admin_added: 'Administrator added',
  admin_removed: 'Administrator removed',
};

export function hospitalLogLabel(action: string): string {
  return HOSPITAL_LOG_ACTIONS[action] ?? action.replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
}
