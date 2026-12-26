import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AdminController } from './role.controllers';
import { ROLES_KEY } from '../common/decorators';
import { OrganizationMembershipsController } from '../memberships/memberships.controller';
import type { User } from '../entities/user.entity';

const controller = Object.assign(Object.create(AdminController.prototype), { auth: {} }) as AdminController;

function admin(organizationId: string | null): User {
  return {
    id: 'admin-1',
    role: 'admin',
    organizationId,
    email: 'admin@example.test',
    name: 'Admin',
  } as User;
}

describe('AdminController organization scope', () => {
  it('fails closed on createDoctor without an organization', () => {
    expect(() => controller.createDoctor(admin(null), {} as never))
      .toThrow(UnauthorizedException);
  });

  it('fails closed on listDoctors without an organization', () => {
    expect(() => controller.listDoctors(admin(null)))
      .toThrow(UnauthorizedException);
  });

  it('fails closed on listPatients without an organization', () => {
    expect(() => controller.listPatients(admin(null)))
      .toThrow(UnauthorizedException);
  });

  it('keeps Super Admin out of every hospital list and membership route', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminController)).toEqual(['admin']);
    for (const route of ['list', 'invite', 'updateStatus'] as const) {
      expect(Reflect.getMetadata(ROLES_KEY, OrganizationMembershipsController.prototype[route])).toEqual(['admin']);
    }
    const superAdmin = { ...admin(null), role: 'super_admin' } as User;
    expect(() => controller.listDoctors(superAdmin)).toThrow(ForbiddenException);
    expect(() => controller.listPatients(superAdmin)).toThrow(ForbiddenException);
  });

  it('restricts global doctor deletion to Super Admin at the route level', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminController.prototype.deleteDoctor)).toEqual(['super_admin']);
  });
});
