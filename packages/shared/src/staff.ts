/**
 * Kandela's own employees and what their role lets them open. Hospitals and their staff are not part of this.
 * Team, audit log and settings are not listed: only Super Admin can open them, whatever the role says.
 */
export type StaffLevel = 'none' | 'view' | 'manage';

export const STAFF_PAGES = [
  {
    id: 'patients',
    label: 'Spark calls',
    view: 'See the Spark list, practice dates and earlier calls',
    manage: 'Also save calls',
  },
  {
    id: 'hospitals',
    label: 'Hospitals',
    view: 'See hospitals and their administrators',
    manage: 'Also add, invite and pause hospitals',
  },
  {
    id: 'accounts',
    label: 'Users and access',
    view: 'Look up a person’s account',
    manage: 'Also send invitations and reset links, and sign people out',
  },
  { id: 'subscriptions', label: 'Subscriptions', view: 'See trial totals and the trial list', manage: null },
  { id: 'insights', label: 'Insights', view: 'See totals, with no names', manage: null },
  { id: 'activity', label: 'Platform activity', view: 'See totals, with no names', manage: null },
  { id: 'games', label: 'Games', view: 'See every game and its levels', manage: 'Also turn games on and off for everyone' },
  {
    id: 'announcements',
    label: 'Announcements',
    view: 'See announcements, and the names of people chosen for them',
    manage: 'Also publish, change and delete them, and search people by name',
  },
] as const;

export type StaffPage = (typeof STAFF_PAGES)[number]['id'];
export type StaffPermissions = Record<StaffPage, StaffLevel>;

export const NO_PERMISSIONS = Object.fromEntries(STAFF_PAGES.map(({ id }) => [id, 'none'])) as StaffPermissions;

/** What the signed-in employee may do. Super Admin has no such record, because nothing is closed to them. */
export interface StaffAccess {
  roleName: string;
  permissions: StaffPermissions;
  /** When false the server leaves out phone numbers and email addresses. */
  showContact: boolean;
  openTestApp: boolean;
}

/** Anything unknown or missing counts as no access. */
export function readPermissions(saved: unknown): StaffPermissions {
  const given = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const permissions = { ...NO_PERMISSIONS };
  for (const { id, manage } of STAFF_PAGES) {
    const level = Object.prototype.hasOwnProperty.call(given, id) ? given[id] : 'none';
    if (level === 'view' || level === 'manage') permissions[id] = level === 'manage' && manage === null ? 'view' : level;
  }
  return permissions;
}

export function staffCan(
  access: Pick<StaffAccess, 'permissions'> | null | undefined,
  page: StaffPage,
  level: 'view' | 'manage' = 'view',
): boolean {
  const given = access?.permissions[page] ?? 'none';
  return given === 'manage' || (given === 'view' && level === 'view');
}

/** The id used for the one role that is not stored, cannot be changed and opens everything. */
export const SUPER_ADMIN_ROLE_ID = 'super_admin';
export const SUPER_ADMIN_ROLE_NAME = 'Super Admin';
export const STAFF_ROLE_NAME_MAX = 60;

export interface StaffRoleInput {
  name: string;
  permissions: StaffPermissions;
  showContact: boolean;
  openTestApp: boolean;
}

export interface StaffRole extends StaffRoleInput {
  id: string;
}

export interface Employee {
  id: string;
  name: string;
  email: string;
  /** SUPER_ADMIN_ROLE_ID, or the id of a role in the list. */
  roleId: string;
  isYou: boolean;
  /** False for a Super Admin set up on the server, who cannot be changed here. */
  canChange: boolean;
  invitationPending: boolean;
  inactiveAt: string | null;
  /** Calls this person promised to make and has not made yet. */
  waitingCallBacks: number;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface Team {
  roles: StaffRole[];
  employees: Employee[];
}

export interface AddEmployeeRequest {
  name: string;
  email: string;
  roleId: string;
}

export interface EmployeeInvitationResponse {
  emailSent: boolean;
  expiresAt: string;
}

export interface MakeEmployeeInactiveRequest {
  /** Who makes the waiting call-backs. Left out means anyone. */
  callBacksTo?: string;
}

/** People who may save calls, so a call-back can be given to them. */
export function canTakeCallBacks(employee: Pick<Employee, 'roleId' | 'inactiveAt'>, roles: StaffRole[]): boolean {
  if (employee.inactiveAt) return false;
  if (employee.roleId === SUPER_ADMIN_ROLE_ID) return true;
  return staffCan(roles.find((role) => role.id === employee.roleId), 'patients', 'manage');
}
