import type { DoctorMembershipStatus, DoctorSummary } from '@candela/shared';

export type AdminDoctorSummary = DoctorSummary & {
  organizationMembershipStatus?: DoctorMembershipStatus;
  organizationMembershipJoinedAt?: string;
  organizationMembershipEndedAt?: string | null;
  organizationMembershipNeedsReview?: boolean;
  /** The doctor has not set a password or signed in with Google yet. */
  invitationPending?: boolean;
};

export const ADMIN_SECTIONS = [
  'overview',
  'doctors',
  'patients',
  'invitations',
  'transfers',
  'insights',
  'activity',
  'reports',
  'devices',
  'announcements',
  'organization',
  'administrators',
  'log',
  'help',
] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number];

export function initials(name: string): string {
  const parts = name.trim().replace(/^dr\.?\s+/i, '').split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Doctors are listed under their name, not under "D" for "Dr.". */
export const withoutTitle = (name: string) => name.trim().replace(/^dr\.?\s+/i, '');

/** Avoids "Dr. Dr. Name" when the stored name already has the title. */
export function doctorDisplayName(name: string): string {
  const cleaned = withoutTitle(name);
  return cleaned ? `Dr. ${cleaned}` : 'Doctor';
}

export function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
