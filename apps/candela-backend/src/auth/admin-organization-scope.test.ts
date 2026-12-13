import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AdminController } from './role.controllers';
import { ROLES_KEY } from '../common/decorators';
import type { User } from '../entities/user.entity';

const controller = Object.create(AdminController.prototype) as AdminController;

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
    expect(() => controller.createDoctor(admin(null), { headers: {} } as never, {} as never))
      .toThrow(UnauthorizedException);
  });

  it('fails closed on listDoctors without an organization', () => {
    expect(() => controller.listDoctors(admin(null), { headers: {} } as never))
      .toThrow(UnauthorizedException);
  });

  it('fails closed on listPatients without an organization', () => {
    expect(() => controller.listPatients(admin(null), { headers: {} } as never))
      .toThrow(UnauthorizedException);
  });

  it('restricts global doctor deletion to Super Admin at the route level', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminController.prototype.deleteDoctor)).toEqual(['super_admin']);
  });
});
