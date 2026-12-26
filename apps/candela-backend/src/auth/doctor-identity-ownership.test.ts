import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { EmergencyAuditService } from '../audit/emergency-audit.service';
import type { User } from '../entities/user.entity';
import type { MembershipsService } from '../memberships/memberships.service';
import { AuthService } from './auth.service';
import type { UpdateDoctorDto } from './dto';
import { AdminController } from './role.controllers';


const payloads: Array<[string, UpdateDoctorDto]> = [
  ['name', { name: 'Changed' }],
  ['phone', { phone: '+919999999999' }],
  ['email', { email: 'changed@example.invalid' }],
  ['password', { password: 'placeholder-value' }],
  ['mixed', { name: 'Changed', phone: '+919999999999', email: 'changed@example.invalid', password: 'placeholder-value' }],
  ['empty', {}],
];

function setup() {
  const doctor = { id: 'doctor-1', role: 'doctor', name: 'Doctor', email: 'doctor@example.invalid' } as User;
  const users = { findOne: vi.fn(async () => doctor), save: vi.fn(), update: vi.fn() };
  const auth = Object.assign(Object.create(AuthService.prototype), {
    users,
    doctors: { findOne: vi.fn(async () => ({ userId: doctor.id, referralCode: 'ABC123' })) },
    memberships: { assertAdminManagesDoctor: vi.fn(async () => undefined) },
  }) as AuthService;
  const controller = new AdminController(
    auth,
    {} as MembershipsService,
    {} as EmergencyAuditService,
  );
  return { controller, users };
}

describe('PATCH /api/admin/doctors/:id', () => {
  it.each(payloads)('refuses a change of %s', async (_field, dto) => {
    const { controller, users } = setup();
    await expect(controller.updateDoctor('doctor-1', dto)).rejects.toBeInstanceOf(ForbiddenException);
    expect(users.save).not.toHaveBeenCalled();
    expect(users.update).not.toHaveBeenCalled();
  });
});
