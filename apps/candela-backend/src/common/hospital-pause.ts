import type { EntityManager } from 'typeorm';
import type { User } from '../entities/user.entity';

export const HOSPITAL_PAUSED_MESSAGE = 'This hospital’s Kandela account is paused. Contact Kandela support.';

/** Administrators of a paused hospital, and doctors with no active link to a hospital that is running. */
const PAUSED_STAFF = `
  (u.role = 'admin' AND EXISTS (
    SELECT 1 FROM organizations o WHERE o.id = u.organization_id AND o.paused_at IS NOT NULL
  )) OR (u.role = 'doctor' AND (
    SELECT bool_and(o.paused_at IS NOT NULL)
    FROM doctor_organization_memberships m
    JOIN organizations o ON o.id = m.organization_id
    WHERE m.doctor_id = u.id AND m.membership_status = 'active'
  ))`;

export async function isStaffOfPausedHospital(manager: EntityManager, user: Pick<User, 'id' | 'role'>): Promise<boolean> {
  if (user.role !== 'admin' && user.role !== 'doctor') return false;
  const rows: unknown[] = await manager.query(`SELECT 1 FROM users u WHERE u.id = $1 AND (${PAUSED_STAFF})`, [user.id]);
  return rows.length > 0;
}

/** Ends the open sessions of everyone the pause locks out. */
export async function signOutPausedStaff(manager: EntityManager, organizationId: string): Promise<void> {
  await manager.query(
    `UPDATE users u SET session_version = u.session_version + 1
     WHERE (${PAUSED_STAFF}) AND (u.organization_id = $1 OR EXISTS (
       SELECT 1 FROM doctor_organization_memberships m
       WHERE m.doctor_id = u.id AND m.organization_id = $1 AND m.membership_status = 'active'
     ))`,
    [organizationId],
  );
}
