/** Pages of the doctor area that have a menu item, by the `section` value in the address. */
export const DOCTOR_SECTIONS = [
  'overview',
  'patients',
  'invitations',
  'prescriptions',
  'transfers',
  'review',
  'sessions',
  'records',
  'insights',
  'analytics',
  'games',
  'clinics',
  'announcements',
  'account',
  'help',
] as const;

export type DoctorSection = (typeof DOCTOR_SECTIONS)[number];

export const doctorPath = (section: DoctorSection) =>
  section === 'overview' ? '/doctor' : `/doctor?section=${section}`;

/** An older link used `settings`. */
export function readDoctorSection(param: string | null): DoctorSection {
  if (param === 'settings') return 'account';
  return DOCTOR_SECTIONS.find((section) => section === param) ?? 'overview';
}
