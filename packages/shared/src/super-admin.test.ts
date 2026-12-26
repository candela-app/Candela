import { describe, expect, it } from 'vitest';
import { auditActionLabel, trialFilterMatches } from './super-admin';
import { resolveAllowedModuleIds } from './auth-types';
import { ALL_MODULE_IDS } from './game-registry';

describe('trial filters', () => {
  const now = new Date('2026-12-26T10:00:00Z');
  const matches = (endsAt: string) =>
    (['ending_soon', 'active', 'ended'] as const).filter((filter) => trialFilterMatches({ endsAt }, filter, now));

  it('treats a trial ending soon as active too, and ends it on the exact moment', () => {
    expect(matches('2026-12-28T10:00:00Z')).toEqual(['ending_soon', 'active']);
    expect(matches('2026-12-30T10:00:00Z')).toEqual(['active']);
    expect(matches('2026-12-26T10:00:00Z')).toEqual(['ended']);
  });
});

describe('games turned off', () => {
  const session = (patient: object, allowedModuleIds: string[]) => ({
    user: { role: 'patient' }, patient, allowedModuleIds, disabledModuleIds: ['sorting'],
  });

  it('hides a turned-off game from direct and hospital patients', () => {
    const direct = resolveAllowedModuleIds(session({ origin: 'self_signup', doctorId: null }, ['rotatory']));
    expect(direct).toEqual(expect.arrayContaining(ALL_MODULE_IDS.filter((id) => id !== 'sorting')));
    expect(direct).not.toContain('sorting');
    expect(resolveAllowedModuleIds(session({ origin: 'doctor_created', doctorId: 'd' }, ['sorting', 'pursuit']))).toEqual(['pursuit']);
  });
});

it('labels unknown audit actions readably', () => {
  expect(auditActionLabel('pause_organization')).toBe('Paused a hospital');
  expect(auditActionLabel('some_new_action')).toBe('Some new action');
});
