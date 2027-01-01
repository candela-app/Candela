const SECTIONS = [
  'overview',
  'insights',
  'hospitals',
  'patients',
  'accounts',
  'subscriptions',
  'games',
  'activity',
  'audit',
  'announcements',
  'team',
  'settings',
] as const;

export type SuperAdminSection = (typeof SECTIONS)[number];

export const superAdminPath = (section: SuperAdminSection) =>
  section === 'overview' ? '/super-admin' : `/super-admin?tab=${section}`;

/** Older links used other names, such as `orgs` and `self_users`. */
export function readSuperAdminSection(param: string | null): SuperAdminSection {
  const tab = param?.trim().toLowerCase() ?? '';
  const exact = SECTIONS.find((section) => section === tab);
  if (exact) return exact;
  if (tab.startsWith('org')) return 'hospitals';
  if (tab.startsWith('self') || tab === 'users') return 'patients';
  return 'overview';
}
