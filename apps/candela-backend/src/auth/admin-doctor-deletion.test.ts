import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import type { User } from '../entities/user.entity';
import { User as UserEntity } from '../entities/user.entity';
import { Organization } from '../entities/organization.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { DocIdRequest } from '../entities/docid-request.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';

describe('AuthService.deleteDoctor', () => {
  it('does not allow a Hospital Admin to delete a global doctor account', async () => {
    const service = Object.create(AuthService.prototype) as AuthService;
    const actor = { id: 'admin-1', role: 'admin', organizationId: 'org-a' } as User;
    await expect(service.deleteDoctor(actor, 'doctor-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('writes unassignment history and both audit records inside the deletion transaction', async () => {
    const actor = { id: '00000000-0000-4000-8000-000000000001', role: 'super_admin' } as User;
    const doctorId = '00000000-0000-4000-8000-000000000002';
    const orgId = '00000000-0000-4000-8000-000000000003';
    const patientId = '00000000-0000-4000-8000-000000000004';
    const membershipId = '00000000-0000-4000-8000-000000000005';
    const doctorUser = { id: doctorId, role: 'doctor' };
    const patient = { userId: patientId, doctorId, organizationId: orgId };
    const membership = { id: membershipId, doctorId, organizationId: orgId, membershipStatus: 'active', isPrimary: true, endedAt: null };
    const endedMembership = {
      id: '00000000-0000-4000-8000-000000000006', doctorId, organizationId: orgId,
      membershipStatus: 'ended', isPrimary: false, endedAt: new Date('2025-01-01T00:00:00.000Z'),
    };
    const saveMemberships = vi.fn(async (values) => values);
    const inserted: Array<{ entity: unknown; manager: unknown; values: unknown }> = [];
    const deleted: unknown[] = [];
    const save = vi.fn(async (values) => values);
    const repos = new Map<unknown, Record<string, (...args: never[]) => unknown>>([
      [UserEntity, { findOne: vi.fn(async ({ where }: { where: { id: string } }) => where.id === actor.id ? actor : doctorUser), delete: vi.fn(async (criteria) => { deleted.push([UserEntity, criteria]); }) }],
      [Organization, { findOne: vi.fn(async () => ({ id: orgId })) }],
      [DoctorOrganizationMembership, { find: vi.fn(async () => [membership, endedMembership]), save: saveMemberships }],
      [PatientProfile, { find: vi.fn(async () => [patient]), findOne: vi.fn(async () => patient), save }],
      [DocIdRequest, { find: vi.fn(async () => []), save }],
      [RefreshToken, { delete: vi.fn(async (criteria) => { deleted.push([RefreshToken, criteria]); }) }],
      [DoctorProfile, { delete: vi.fn(async (criteria) => { deleted.push([DoctorProfile, criteria]); }) }],
    ]);
    const manager = {
      getRepository(entity: unknown) {
        if (entity === DoctorOrganizationMembership) {
          return { ...repos.get(entity), createQueryBuilder: undefined };
        }
        return repos.get(entity);
      },
    };
    const dataSource = { transaction: (callback: (manager: unknown) => unknown) => callback(manager) };
    const service = Object.create(AuthService.prototype) as AuthService & Record<string, unknown>;
    Object.assign(service, {
      users: { findOne: vi.fn(async () => doctorUser) },
      dataSource,
      assignmentHistory: { record: vi.fn(async (txManager, values) => { inserted.push({ entity: 'history', manager: txManager, values }); }) },
      organizationAudit: { record: vi.fn(async (txManager, values) => { inserted.push({ entity: 'organization_audit', manager: txManager, values }); }) },
      platformAudit: { record: vi.fn(async (txManager, values) => { inserted.push({ entity: 'platform_audit', manager: txManager, values }); }) },
    });

    await expect(service.deleteDoctor(actor, doctorId)).resolves.toEqual({ success: true, id: doctorId });
    expect(inserted.map((row) => row.entity)).toEqual(['history', 'organization_audit', 'platform_audit']);
    expect(inserted.every((row) => row.manager === manager)).toBe(true);
    expect(inserted[0].values).toMatchObject({
      patientId, organizationId: orgId, previousDoctorId: doctorId, newDoctorId: null,
      actorId: actor.id, operationType: 'bulk_unassignment',
    });
    expect(inserted[1].values).toMatchObject({
      organizationId: orgId, actorId: actor.id, action: 'doctor_membership_ended', targetEntityId: membershipId,
    });
    expect(inserted[2].values).toMatchObject({
      actorId: actor.id, targetEntityId: doctorId, action: 'global_doctor_deleted',
      metadata: { affected_patient_count: 1 },
    });
    expect(deleted).toHaveLength(3);
    expect(saveMemberships).toHaveBeenCalledOnce();
    expect(saveMemberships).toHaveBeenCalledWith([membership]);
    expect(membership).toMatchObject({ doctorId, membershipStatus: 'ended', isPrimary: false, endedAt: expect.any(Date) });
    expect(endedMembership.endedAt.toISOString()).toBe('2025-01-01T00:00:00.000Z');
  });

  it('does not delete the doctor when the platform audit insert fails', async () => {
    const actor = { id: '00000000-0000-4000-8000-000000000011', role: 'super_admin' } as User;
    const doctorId = '00000000-0000-4000-8000-000000000012';
    const service = Object.create(AuthService.prototype) as AuthService & Record<string, unknown>;
    const transactionError = new Error('audit insert failed');
    const deleteDoctor = vi.fn(async () => undefined);
    const manager = {
      getRepository: (entity: unknown) => entity === UserEntity
        ? { findOne: vi.fn(async ({ where }: { where: { id: string } }) => where.id === actor.id ? actor : { id: doctorId, role: 'doctor' }), delete: deleteDoctor }
        : { find: vi.fn(async () => []), findOne: vi.fn(async () => null), save: vi.fn(), delete: vi.fn() },
    };
    Object.assign(service, {
      users: { findOne: vi.fn(async () => ({ id: doctorId, role: 'doctor' })) },
      dataSource: { transaction: async (callback: (manager: unknown) => unknown) => callback(manager) },
      assignmentHistory: { record: vi.fn(async () => undefined) },
      organizationAudit: { record: vi.fn(async () => { throw transactionError; }) },
      platformAudit: { record: vi.fn(async () => { throw transactionError; }) },
    });

    await expect(service.deleteDoctor(actor, doctorId)).rejects.toBe(transactionError);
    expect(deleteDoctor).not.toHaveBeenCalled();
  });
});
