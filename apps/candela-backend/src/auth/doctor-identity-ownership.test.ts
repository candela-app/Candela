import type { Request } from 'express';
import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { EmergencyAuditService } from '../audit/emergency-audit.service';
import type { User } from '../entities/user.entity';
import type { MembershipsService } from '../memberships/memberships.service';
import { AuthService } from './auth.service';
import type { UpdateDoctorDto } from './dto';
import { AdminController } from './role.controllers';

const hospitalAdmin = { id: 'admin-1', role: 'admin', organizationId: 'org-a' } as User;
const superAdmin = { id: 'super-1', role: 'super_admin', organizationId: null } as User;
const request = { headers: { 'x-emergency-reason': 'support request' } } as unknown as Request;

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
  const record = vi.fn(async () => undefined);
  const controller = new AdminController(
    auth,
    {} as MembershipsService,
    { record } as unknown as EmergencyAuditService,
  );
  return { controller, users, record };
}

describe('PATCH /api/admin/doctors/:id', () => {
  it.each(payloads)('refuses a Hospital Admin changing %s', async (_field, dto) => {
    const { controller, users, record } = setup();
    await expect(controller.updateDoctor(hospitalAdmin, request, 'doctor-1', dto)).rejects.toBeInstanceOf(ForbiddenException);
    expect(users.save).not.toHaveBeenCalled();
    expect(users.update).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it.each(payloads)('refuses a Super Admin changing %s and logs the attempt', async (_field, dto) => {
    const { controller, users, record } = setup();
    await expect(controller.updateDoctor(superAdmin, request, 'doctor-1', dto)).rejects.toBeInstanceOf(ForbiddenException);
    expect(users.save).not.toHaveBeenCalled();
    expect(users.update).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledOnce();
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'update_doctor', resourceId: 'doctor-1', outcome: 'failure',
    }));
    // Submitted identity values must never reach the log.
    expect(JSON.stringify(record.mock.calls)).not.toMatch(/placeholder-value|changed@example/);
  });
});
