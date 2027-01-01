import { describe, expect, it } from 'vitest';
import { NO_PERMISSIONS, canTakeCallBacks, readPermissions, staffCan, type StaffRole } from './staff';

describe('role permissions', () => {
  it('counts anything unknown or missing as no access', () => {
    expect(readPermissions(null)).toEqual(NO_PERMISSIONS);
    expect(readPermissions({ patients: 'everything', team: 'manage', toString: 'manage' })).toEqual(NO_PERMISSIONS);
    expect(readPermissions({ patients: 'manage', games: 'view' })).toEqual({ ...NO_PERMISSIONS, patients: 'manage', games: 'view' });
  });

  it('never gives more than viewing on a page that has nothing to change', () => {
    expect(readPermissions({ insights: 'manage' }).insights).toBe('view');
  });

  it('lets manage include view, and not the other way round', () => {
    const access = { permissions: readPermissions({ patients: 'manage', games: 'view' }) };
    expect(staffCan(access, 'patients')).toBe(true);
    expect(staffCan(access, 'games')).toBe(true);
    expect(staffCan(access, 'games', 'manage')).toBe(false);
    expect(staffCan(access, 'hospitals')).toBe(false);
    expect(staffCan(null, 'patients')).toBe(false);
  });

  it('offers call-backs only to active people who may save calls', () => {
    const role = (id: string, patients: 'view' | 'manage'): StaffRole => ({
      id, name: id, permissions: { ...NO_PERMISSIONS, patients }, showContact: true, openTestApp: false,
    });
    const roles = [role('support', 'manage'), role('reader', 'view')];
    expect(canTakeCallBacks({ roleId: 'support', inactiveAt: null }, roles)).toBe(true);
    expect(canTakeCallBacks({ roleId: 'super_admin', inactiveAt: null }, roles)).toBe(true);
    expect(canTakeCallBacks({ roleId: 'reader', inactiveAt: null }, roles)).toBe(false);
    expect(canTakeCallBacks({ roleId: 'support', inactiveAt: '2027-01-01T00:00:00Z' }, roles)).toBe(false);
  });
});
