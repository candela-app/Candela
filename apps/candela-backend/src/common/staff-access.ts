import { readPermissions, type StaffAccess } from '@candela/shared';
import type { EntityManager } from 'typeorm';
import type { User } from '../entities/user.entity';

export const EMPLOYEE_INACTIVE_MESSAGE = 'This account is no longer active. Contact Kandela if you think this is a mistake.';

/** Super Admin or an employee. Which pages an employee may use is checked before the request gets this far. */
export const isKandelaStaff = (user: Pick<User, 'role'>): boolean => user.role === 'super_admin' || user.role === 'employee';

/** Phone numbers and email addresses. */
export const maySeeContact = (actor: Pick<User, 'role' | 'access'>): boolean =>
  actor.role !== 'employee' || actor.access?.showContact === true;

/** Null when the person has no role or is inactive, which means no access at all. */
export async function loadStaffAccess(manager: EntityManager, userId: string): Promise<StaffAccess | null> {
  const [row]: Array<{ name: string; permissions: unknown; show_contact: boolean; open_test_app: boolean }> = await manager.query(
    `SELECT r.name, r.permissions, r.show_contact, r.open_test_app
     FROM employees e JOIN staff_roles r ON r.id = e.role_id
     WHERE e.user_id = $1 AND e.inactive_at IS NULL`,
    [userId],
  );
  if (!row) return null;
  return {
    roleName: row.name,
    permissions: readPermissions(row.permissions),
    showContact: row.show_contact,
    openTestApp: row.open_test_app,
  };
}

/** Also true for an inactive employee who was a Super Admin. */
export async function isInactiveEmployee(manager: EntityManager, user: Pick<User, 'id' | 'role'>): Promise<boolean> {
  if (!isKandelaStaff(user)) return false;
  const rows: unknown[] = await manager.query('SELECT 1 FROM employees WHERE user_id = $1 AND inactive_at IS NOT NULL', [user.id]);
  return rows.length > 0;
}
