import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { RolesGuard } from '../common/roles.guard';
import type { UserRole } from '../entities/user.entity';
import { OrganizationMembershipsController } from './memberships.controller';

function requestAs(role: UserRole, headers: Record<string, string> = {}): ExecutionContext {
  return {
    getHandler: () => OrganizationMembershipsController.prototype.list,
    getClass: () => OrganizationMembershipsController,
    switchToHttp: () => ({ getRequest: () => ({ user: { id: 'actor', role }, headers }) }),
  } as unknown as ExecutionContext;
}

describe('GET /api/organizations/:id/memberships authorization', () => {
  const guard = new RolesGuard(new Reflector());

  it('forbids Super Admin, with or without an emergency reason', () => {
    expect(() => guard.canActivate(requestAs('super_admin'))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(requestAs('super_admin', { 'x-emergency-reason': 'incident' })))
      .toThrow(ForbiddenException);
  });

  it('admits Hospital Admin only', () => {
    expect(guard.canActivate(requestAs('admin'))).toBe(true);
    for (const role of ['doctor', 'patient'] as const) {
      expect(() => guard.canActivate(requestAs(role))).toThrow(ForbiddenException);
    }
  });
});
