import { STAFF_PAGES, SUPER_ADMIN_ROLE_ID, SUPER_ADMIN_ROLE_NAME, type StaffRole, type Team } from '@candela/shared';

export const TEAM_PATH = '/api/super-admin/team';

export const roleName = (roles: StaffRole[], id: string): string =>
  id === SUPER_ADMIN_ROLE_ID ? SUPER_ADMIN_ROLE_NAME : (roles.find((role) => role.id === id)?.name ?? 'No role');

export const peopleWith = ({ employees }: Team, roleId: string): number =>
  employees.filter((person) => person.roleId === roleId).length;

/** What a role opens, in one line. */
export function roleSummary(role: StaffRole): string {
  const pages = STAFF_PAGES.filter(({ id }) => role.permissions[id] !== 'none').map(
    ({ id, label }) => `${label} (${role.permissions[id]})`,
  );
  const parts = [
    ...pages,
    ...(role.showContact ? ['contact details'] : []),
    ...(role.openTestApp ? ['test app'] : []),
  ];
  const text = parts.join(', ');
  return text ? text[0].toUpperCase() + text.slice(1) : 'Nothing yet';
}
