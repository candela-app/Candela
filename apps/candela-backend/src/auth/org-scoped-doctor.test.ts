/**
 * Mocked ownership tests for Wave 0 org-scoped doctor delete.
 * Does not open PostgreSQL.
 */
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import { assertSameOrganization } from '../common/org-scope';
import type { User } from '../entities/user.entity';

function actor(partial: Partial<User>): User {
  return {
    id: 'admin-1',
    email: 'admin@example.com',
    passwordHash: 'x',
    name: 'Admin',
    phone: null,
    googleId: null,
    role: 'admin',
    organizationId: 'org-a',
    createdAt: new Date(),
    ...partial,
  } as User;
}

function doctorUser(partial: Partial<User> = {}): User {
  return {
    id: 'doctor-1',
    email: 'doc@example.com',
    passwordHash: 'x',
    name: 'Doc',
    phone: '9999999999',
    googleId: null,
    role: 'doctor',
    organizationId: 'org-a',
    createdAt: new Date(),
    ...partial,
  } as User;
}

/**
 * Mirrors AuthService.deleteDoctor org checks without Nest DI.
 * Keeps the production assertSameOrganization helper as the source of truth.
 */
async function deleteDoctorScoped(
  actorUser: User,
  doctorUserId: string,
  deps: {
    findUser: (id: string) => Promise<User | null>;
    unlinkPatients: (doctorId: string) => Promise<void>;
    deleteDoctorRow: (doctorId: string) => Promise<void>;
    deleteUser: (id: string) => Promise<void>;
  },
) {
  const user = await deps.findUser(doctorUserId);
  if (!user || user.role !== 'doctor') {
    throw new NotFoundException('Doctor not found');
  }
  assertSameOrganization(actorUser, user.organizationId, 'You cannot manage doctors outside your organisation');
  await deps.unlinkPatients(doctorUserId);
  await deps.deleteDoctorRow(doctorUserId);
  await deps.deleteUser(doctorUserId);
  return { success: true, id: doctorUserId };
}

describe('org-scoped doctor management', () => {
  it('unlinks patients on delete but does not invent reassignment', async () => {
    const doc = doctorUser({ organizationId: 'org-a' });
    const unlinkPatients = vi.fn(async () => undefined);
    const deleteDoctorRow = vi.fn(async () => undefined);
    const deleteUser = vi.fn(async () => undefined);
    await deleteDoctorScoped(actor({ organizationId: 'org-a' }), doc.id, {
      findUser: async () => doc,
      unlinkPatients,
      deleteDoctorRow,
      deleteUser,
    });
    expect(unlinkPatients).toHaveBeenCalledWith(doc.id);
    expect(deleteDoctorRow).toHaveBeenCalledWith(doc.id);
    expect(deleteUser).toHaveBeenCalledWith(doc.id);
  });

  it('rejects cross-org delete', async () => {
    const doc = doctorUser({ organizationId: 'org-b' });
    await expect(
      deleteDoctorScoped(actor({ organizationId: 'org-a' }), doc.id, {
        findUser: async () => doc,
        unlinkPatients: async () => undefined,
        deleteDoctorRow: async () => undefined,
        deleteUser: async () => undefined,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

// Keep Repository import referenced for future full AuthService DI tests.
void (0 as unknown as Repository<User>);
