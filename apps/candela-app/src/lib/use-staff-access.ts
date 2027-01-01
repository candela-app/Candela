import { staffCan, type StaffPage } from '@candela/shared';
import { useAuth } from './auth-context';

/** What the signed-in Super Admin or employee may see. Only decides what is shown: the server checks every request itself. */
export function useStaffAccess() {
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'super_admin';
  const access = session?.staff ?? null;
  return {
    isSuperAdmin,
    access,
    /** Phone numbers and email addresses. */
    showContact: isSuperAdmin || access?.showContact === true,
    can: (page: StaffPage, level: 'view' | 'manage' = 'view') => isSuperAdmin || staffCan(access, page, level),
  };
}
