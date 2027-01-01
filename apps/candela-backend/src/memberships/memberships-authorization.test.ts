import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { DataSource } from 'typeorm';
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
  const guard = new RolesGuard(new Reflector(), {} as DataSource);

  it('forbids Super Admin, with or without an emergency reason', async () => {
    await expect(guard.canActivate(requestAs('super_admin'))).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(requestAs('super_admin', { 'x-emergency-reason': 'incident' })))
      .rejects.toThrow(ForbiddenException);
  });

  it('admits Hospital Admin only', async () => {
    expect(await guard.canActivate(requestAs('admin'))).toBe(true);
    for (const role of ['doctor', 'patient'] as const) {
      await expect(guard.canActivate(requestAs(role))).rejects.toThrow(ForbiddenException);
    }
  });
});
