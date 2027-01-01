import type { GameTotals, WeekComparison } from './practice-totals';
import type { UserRole } from './auth-types';
import { DAY_MS, TRIAL_ENDING_SOON_DAYS, type CareReason } from './patient-follow-up';

/**
 * What Super Admin may see. Nothing here says which hospital a doctor works at,
 * how many doctors or patients one hospital has, or what happens inside it.
 */
export interface OrganizationSummary {
  id: string;
  name: string;
  code: string;
  contactEmail: string | null;
  adminName: string | null;
  adminEmail: string | null;
  adminPhone: string | null;
  /** The administrator has not opened their invitation yet. */
  adminInvitationPending: boolean;
  pausedAt: string | null;
  createdAt: string;
}

export interface CreateOrganizationResponse extends OrganizationSummary {
  invitation: { emailSent: boolean; expiresAt: string } | null;
}

export interface SuperAdminMetrics {
  totalOrganizations: number;
  totalPatients: number;
  trials: TrialTotals;
}

/** Every patient is in exactly one group, except that `endingSoon` is part of `active`. */
export interface TrialTotals {
  notStarted: number;
  active: number;
  /** Ends within TRIAL_ENDING_SOON_DAYS. */
  endingSoon: number;
  ended: number;
  /** Ended trials with practice after the end. */
  practisedAfterEnd: number;
}

export interface PatientTrialRow {
  id: string;
  name: string;
  /** Null when the employee’s role hides contact details. */
  email: string | null;
  startedAt: string;
  endsAt: string;
  lastPracticeAt: string | null;
}

export type TrialFilter = 'ending_soon' | 'active' | 'ended';

export function trialFilterMatches(row: Pick<PatientTrialRow, 'endsAt'>, filter: TrialFilter, now = new Date()): boolean {
  const left = Date.parse(row.endsAt) - now.getTime();
  if (filter === 'ended') return left <= 0;
  return left > 0 && (filter === 'active' || left <= TRIAL_ENDING_SOON_DAYS * DAY_MS);
}

/** A person's account. Hospital and patient assignments are left out on purpose. */
export interface PlatformAccount {
  id: string;
  name: string;
  /** Null when the employee’s role hides contact details. */
  email: string | null;
  role: UserRole;
  hasPassword: boolean;
  hasGoogle: boolean;
  /** Invited, and has not set a password or signed in with Google. */
  invitationPending: boolean;
  /** The last time a device signed in or renewed its session. */
  lastSeenAt: string | null;
  createdAt: string;
}

export const ACCOUNT_SEARCH_MIN = 3;
export const ACCOUNT_SEARCH_LIMIT = 50;

export interface PlatformActivity {
  timeZone: string;
  /** Oldest first, one entry for each of the last 30 days. */
  days: Array<{ day: string; sessions: number; patients: number }>;
  /** Every patient with an active account is in exactly one group. */
  groups: { last7Days: number; last30Days: number; longer: number; never: number };
  sessionsLast7Days: number;
  /** Newest week first. A week that has not finished for the whole group is null. */
  retention: Array<{ weekStart: string; patients: number; returned: Array<number | null> }>;
}

/** `retention[].returned` covers the weeks after the first: week 2, 3 and 4. */
export const RETENTION_WEEKS = [2, 3, 4] as const;

/** Totals for the whole platform. No names, and nothing about one hospital or doctor. */
export interface PlatformInsights {
  /** The last 7 days next to the 7 days before. */
  sessions: WeekComparison;
  patients: WeekComparison;
  newPatients: WeekComparison;
  /** Patients who may need attention, counted once each. */
  care: Record<CareReason, number>;
  /** Every game. Practice covers the last 30 days; `prescribedTo` is the plans in use now. */
  games: GameTotals[];
  /** Most patients first. */
  places: Array<{ name: string; patients: number; practising: number }>;
  otherPlaces: number;
  placeNotGiven: number;
  ages: Array<{ label: string; patients: number }>;
  /** Oldest first, one entry for each of the last 8 weeks. */
  joined: Array<{ weekStart: string; hospital: number; direct: number }>;
  /** Monday first, over the last 30 days. */
  weekdays: number[];
  /** Sessions over the last 30 days: morning, afternoon, evening, night. */
  dayParts: number[];
}

export const AUDIT_ACTIONS: Record<string, string> = {
  create_organization: 'Added a hospital',
  resend_admin_invitation: 'Sent the hospital invitation again',
  add_organization_admin: 'Added an administrator to a hospital',
  pause_organization: 'Paused a hospital',
  resume_organization: 'Made a hospital active again',
  view_organization_detail: 'Opened hospital details',
  list_patients: 'Opened the Spark call list',
  list_self_users: 'Opened the direct user list',
  list_trials: 'Opened the trial list',
  search_accounts: 'Searched accounts',
  send_password_reset: 'Sent a password reset link',
  resend_account_invitation: 'Sent an account invitation again',
  sign_out_account: 'Signed an account out everywhere',
  delete_doctor: 'Deleted a doctor account',
  global_doctor_deleted: 'Deleted a doctor account',
  create_doctor: 'Added a doctor',
  update_doctor: 'Tried to change a doctor',
  list_doctors: 'Opened the doctor list',
  resend_doctor_invitation: 'Sent a doctor invitation again',
  resend_patient_invitation: 'Sent a Spark invitation again',
  repair_patient_organization: 'Corrected a Spark’s hospital',
  cross_organization_transfer_request: 'Asked to transfer a Spark',
  turn_off_game: 'Turned a game off',
  turn_on_game: 'Turned a game on',
  create_announcement: 'Published an announcement',
  update_announcement: 'Changed an announcement',
  delete_announcement: 'Deleted an announcement',
  add_employee: 'Added an employee',
  change_employee_role: 'Changed an employee’s role',
  resend_employee_invitation: 'Sent an employee invitation again',
  make_employee_inactive: 'Made an employee inactive',
  make_employee_active: 'Made an employee active again',
  create_staff_role: 'Added a role',
  update_staff_role: 'Changed a role',
  delete_staff_role: 'Deleted a role',
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTIONS[action] ?? action.replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
}

export interface AuditLogEntry {
  id: string;
  actorName: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  /** Null when the record was deleted, or the action covered a whole list. */
  resourceName: string | null;
  outcome: 'success' | 'failure';
  /** Null for routine actions, which do not ask for one. */
  reason: string | null;
  createdAt: string;
}

export interface AuditLogPage {
  entries: AuditLogEntry[];
  /** Pass as `before` to get older entries. Null at the end. */
  nextBefore: string | null;
}

export interface PlatformSettings {
  email: { on: boolean; senderSet: boolean };
  contactInbox: boolean;
  errorAlerts: boolean;
  googleSignIn: boolean;
  photoStorage: boolean;
  trialDays: number;
  invitationHours: number;
  passwordResetHours: number;
}
