/** Pages of the patient area that have a menu item, by the `page` value in the address. */
export const PATIENT_PAGES = [
  'plan',
  'games',
  'calendar',
  'analytics',
  'history',
  'achievements',
  'records',
  'doctor',
  'photos',
  'announcements',
  'account',
  'privacy',
  'subscription',
  'help',
] as const;

export type PatientPage = (typeof PATIENT_PAGES)[number];

/** Older links used other names. */
const OLD_NAMES: Record<string, PatientPage> = { activities: 'plan', settings: 'doctor' };

export function readPatientPage(param: string | null): PatientPage | null {
  if (!param) return null;
  return PATIENT_PAGES.find((page) => page === param) ?? OLD_NAMES[param] ?? null;
}
