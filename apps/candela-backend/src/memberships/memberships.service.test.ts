import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import type { ConfigService } from '@nestjs/config';
import { DoctorOrganizationInvitation } from '../entities/doctor-organization-invitation.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import type { DoctorProfile } from '../entities/doctor-profile.entity';
import type { Organization } from '../entities/organization.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User } from '../entities/user.entity';
import type { MailService } from '../mail/mail.service';
import { MembershipsService } from './memberships.service';
import { readOrganizationScopeHeader, requireOrganizationScopeHeader } from './organization-scope';
import type { Request } from 'express';

function admin(orgId: string): User {
  return {
    id: 'admin-1',
    role: 'admin',
    organizationId: orgId,
    email: 'a@example.com',
    name: 'Admin',
    phone: null,
    passwordHash: 'x',
    googleId: null,
    createdAt: new Date(),
  } as User;
}

function membership(partial: Partial<DoctorOrganizationMembership>): DoctorOrganizationMembership {
  return {
    id: 'm1',
    doctorId: 'doctor-1',
    organizationId: 'org-a',
    membershipStatus: 'active',
    isPrimary: true,
    joinedAt: new Date('2026-01-01T00:00:00.000Z'),
    endedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    organization: { id: 'org-a', name: 'Org A', code: 'A' } as Organization,
    ...partial,
  } as DoctorOrganizationMembership;
}

function serviceFor(
  membershipsRepo: Partial<Repository<DoctorOrganizationMembership>>,
  patientRepo: Partial<Repository<PatientProfile>> = { find: async () => [] },
  audit = { record: vi.fn().mockResolvedValue(undefined) },
) {
  return new MembershipsService(
    membershipsRepo as Repository<DoctorOrganizationMembership>,
    {} as Repository<DoctorOrganizationInvitation>,
    {} as Repository<DoctorProfile>,
    {} as Repository<Organization>,
    {} as Repository<User>,
    {} as Repository<import('../entities/patient-profile.entity').PatientProfile>,
    {
      transaction: async (fn: (m: unknown) => Promise<unknown>) =>
        fn({
          getRepository: (entity: unknown) => entity === PatientProfile ? patientRepo : membershipsRepo,
        }),
    } as unknown as DataSource,
    { send: async () => false } as unknown as MailService,
    { get: () => undefined } as unknown as ConfigService,
    audit as never,
  );
}

describe('MembershipsService + org header', () => {
  it('lists doctor organisations from memberships', async () => {
    const service = serviceFor({
      find: async () => [
        membership({ organizationId: 'org-a', isPrimary: true }),
        membership({
          id: 'm2',
          organizationId: 'org-b',
          isPrimary: false,
          organization: { id: 'org-b', name: 'Org B', code: 'B' } as Organization,
        }),
      ],
    });
    const rows = await service.listMyOrganizations('doctor-1');
    expect(rows).toHaveLength(2);
    expect(rows[0].organizationId).toBe('org-a');
    expect(rows[0].isPrimary).toBe(true);
  });

  it('assertActiveMembership rejects missing membership', async () => {
    const service = serviceFor({
      findOne: async () => null,
    });
    await expect(service.assertActiveMembership('doctor-1', 'org-x')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('assertActiveMembership accepts active membership', async () => {
    const service = serviceFor({
      findOne: async () => membership({}),
    });
    const row = await service.assertActiveMembership('doctor-1', 'org-a');
    expect(row.organizationId).toBe('org-a');
  });

  it('admin cannot list memberships for another organisation', async () => {
    const service = serviceFor({});
    await expect(service.listOrganizationMemberships(admin('org-a'), 'org-b')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('shows retained memberships to the organisation admin and never to Super Admin', async () => {
    const live = membership({ id: 'live', doctor: { userId: 'doctor-1' } as DoctorProfile });
    const retained = membership({
      id: 'retained', doctorId: 'deleted-doctor', doctor: null, membershipStatus: 'ended', endedAt: new Date(),
    });
    const find = vi.fn(async () => [live, retained]);
    const service = serviceFor({ find } as never);
    const superAdmin = { id: 'sa-1', role: 'super_admin' } as User;
    for (const actor of [superAdmin, { ...superAdmin, organizationId: 'org-a' } as User, { id: 'doctor-1', role: 'doctor' } as User]) {
      await expect(service.listOrganizationMemberships(actor, 'org-a')).rejects.toBeInstanceOf(ForbiddenException);
    }
    await expect(service.listOrganizationMemberships({ ...admin('org-a'), organizationId: null } as User, 'org-a'))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(find).not.toHaveBeenCalled();
    const history = await service.listOrganizationMemberships(admin('org-a'), 'org-a');
    expect(history.map((row) => row.doctorId)).toEqual(['doctor-1', 'deleted-doctor']);
    expect(history.map((row) => row.deletedDoctorLabel)).toEqual([undefined, 'Deleted doctor · deleted-doctor']);

    const retainedOnly = serviceFor({ find: async () => [retained] });
    await expect(retainedOnly.updateMembershipStatus(superAdmin, 'org-a', 'deleted-doctor', { status: 'ended' }))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('assertActiveMembership rejects a membership whose organisation no longer exists', async () => {
    const service = serviceFor({ findOne: async () => membership({ organization: null }) });
    await expect(service.assertActiveMembership('doctor-1', 'org-a')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('assertAdminManagesDoctor denies doctors outside admin organisation membership', async () => {
    const service = serviceFor({
      find: async () => [],
    });
    await expect(service.assertAdminManagesDoctor(admin('org-a'), 'doctor-other')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('lets patients move away from a suspended doctor but not to one', async () => {
    const service = serviceFor({ find: async () => [membership({ membershipStatus: 'suspended' })] });
    await expect(
      service.assertAdminManagesDoctor(admin('org-a'), 'doctor-1', { allowSuspended: true }),
    ).resolves.toBeUndefined();
    await expect(service.assertAdminManagesDoctor(admin('org-a'), 'doctor-1')).rejects.toThrow('is suspended');
  });

  it('says when the membership has ended, even for moving patients away', async () => {
    const service = serviceFor({ find: async () => [membership({ membershipStatus: 'ended' })] });
    await expect(
      service.assertAdminManagesDoctor(admin('org-a'), 'doctor-1', { allowSuspended: true }),
    ).rejects.toThrow('has ended');
  });

  it('blocks ending membership while assigned organization patients remain', async () => {
    const row = membership({});
    const service = serviceFor(
      { find: async () => [row] },
      { find: async () => [{ userId: 'patient-1', organizationId: 'org-a' } as PatientProfile] },
    );
    await expect(service.updateMembershipStatus(admin('org-a'), 'org-a', 'doctor-1', {
      status: 'ended',
    })).rejects.toBeInstanceOf(ConflictException);
    expect(row.membershipStatus).toBe('active');
  });

  it('blocks ending membership when assigned patients have null organization ownership', async () => {
    const row = membership({});
    const service = serviceFor(
      { find: async () => [row] },
      { find: async () => [{ userId: 'patient-1', organizationId: null } as PatientProfile] },
    );
    await expect(service.updateMembershipStatus(admin('org-a'), 'org-a', 'doctor-1', {
      status: 'ended',
    })).rejects.toBeInstanceOf(ConflictException);
    expect(row.membershipStatus).toBe('active');
  });

  it('suspends a membership at once even while assigned patients remain', async () => {
    const row = membership({});
    const service = serviceFor(
      { find: async () => [row], findOne: async () => row, save: async () => row, update: async () => undefined } as never,
      { find: async () => [{ userId: 'patient-1', organizationId: 'org-a' } as PatientProfile] },
    );
    await service.updateMembershipStatus(admin('org-a'), 'org-a', 'doctor-1', { status: 'suspended' });
    expect(row.membershipStatus).toBe('suspended');
    expect(row.isPrimary).toBe(false);
  });

  it('does not reactivate an ended membership through status update', async () => {
    const ended = membership({ membershipStatus: 'ended', isPrimary: false, endedAt: new Date() });
    const service = serviceFor({ find: async () => [ended] });
    await expect(service.updateMembershipStatus(admin('org-a'), 'org-a', 'doctor-1', {
      status: 'active',
    })).rejects.toBeInstanceOf(ConflictException);
    expect(ended.membershipStatus).toBe('ended');
  });

  it('creates a new membership period after an ended row when an invitation is accepted', async () => {
    const oldEnded = membership({
      id: 'old-ended',
      membershipStatus: 'ended',
      isPrimary: false,
      joinedAt: new Date('2024-01-01T00:00:00.000Z'),
      endedAt: new Date('2025-01-01T00:00:00.000Z'),
    });
    const invitation = {
      id: 'inv-new',
      doctorId: 'doctor-1',
      organizationId: 'org-a',
      status: 'pending' as const,
      expiresAt: new Date(Date.now() + 60_000),
      resolvedAt: null as Date | null,
      tokenHash: 'hash',
      organization: { id: 'org-a', name: 'Org A', code: 'A' } as Organization,
      doctor: { userId: 'doctor-1', user: { name: 'Doc' } as User } as DoctorProfile,
    };
    const newRows: DoctorOrganizationMembership[] = [];
    const newMembership = membership({
      id: 'new-period',
      membershipStatus: 'active',
      isPrimary: true,
      joinedAt: new Date('2026-05-01T00:00:00.000Z'),
      endedAt: null,
    });
    const invitationRepo = {
      findOne: async () => invitation,
      save: async (value: typeof invitation) => value,
    };
    const membershipRepo = {
      find: async () => [oldEnded],
      findOne: async (opts: { where?: { isPrimary?: boolean; id?: string } }) =>
        opts.where?.isPrimary ? null : opts.where?.id === newMembership.id ? newMembership : null,
      count: async () => 0,
      create: (value: Partial<DoctorOrganizationMembership>) => ({ ...newMembership, ...value }),
      save: async (value: DoctorOrganizationMembership) => {
        newRows.push(value);
        return newMembership;
      },
    };
    const userRepo = { update: async () => undefined };
    const service = new MembershipsService(
      membershipRepo as unknown as Repository<DoctorOrganizationMembership>,
      invitationRepo as unknown as Repository<DoctorOrganizationInvitation>,
      {} as Repository<DoctorProfile>,
      {} as Repository<Organization>,
      userRepo as unknown as Repository<User>,
      {} as Repository<PatientProfile>,
      {
        transaction: async (fn: (manager: { getRepository: (entity: unknown) => unknown }) => Promise<unknown>) =>
          fn({
            getRepository: (entity) => entity === DoctorOrganizationInvitation
              ? invitationRepo
              : entity === User
                ? userRepo
                : membershipRepo,
          }),
      } as unknown as DataSource,
      { send: async () => false } as unknown as MailService,
      { get: () => undefined } as unknown as ConfigService,
      { record: vi.fn().mockResolvedValue(undefined) } as never,
    );

    await service.acceptInvitationByToken({ id: 'doctor-1', role: 'doctor' } as User, 'raw-token');
    expect(newRows).toHaveLength(1);
    expect(newRows[0].id).toBe('new-period');
    expect(oldEnded.joinedAt.toISOString()).toBe('2024-01-01T00:00:00.000Z');
    expect(oldEnded.endedAt?.toISOString()).toBe('2025-01-01T00:00:00.000Z');
  });

  it('blocks invitation acceptance when a suspended membership exists', async () => {
    const suspended = membership({ membershipStatus: 'suspended', isPrimary: false });
    const invitation = {
      id: 'inv-1', doctorId: 'doctor-1', organizationId: 'org-a', status: 'pending' as const,
      expiresAt: new Date(Date.now() + 60_000), resolvedAt: null as Date | null, tokenHash: 'hash',
      organization: { id: 'org-a', name: 'Org A', code: 'A' } as Organization,
      doctor: { userId: 'doctor-1', user: { name: 'Doc' } as User } as DoctorProfile,
    };
    const invitationRepo = { findOne: async () => invitation, save: async () => invitation };
    const membershipRepo = { find: async () => [suspended], count: async () => 0, save: vi.fn() };
    const service = new MembershipsService(
      membershipRepo as unknown as Repository<DoctorOrganizationMembership>,
      invitationRepo as unknown as Repository<DoctorOrganizationInvitation>,
      {} as Repository<DoctorProfile>,
      {} as Repository<Organization>,
      {} as Repository<User>,
      {} as Repository<PatientProfile>,
      {
        transaction: async (fn: (manager: { getRepository: (entity: unknown) => unknown }) => Promise<unknown>) =>
          fn({ getRepository: (entity) => entity === DoctorOrganizationInvitation ? invitationRepo : membershipRepo }),
      } as unknown as DataSource,
      { send: async () => false } as unknown as MailService,
      { get: () => undefined } as unknown as ConfigService,
      { record: vi.fn().mockResolvedValue(undefined) } as never,
    );
    await expect(service.acceptInvitationByToken({ id: 'doctor-1', role: 'doctor' } as User, 'raw-token'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(membershipRepo.save).not.toHaveBeenCalled();
    expect(suspended.membershipStatus).toBe('suspended');
  });

  it('requires valid X-Organization-Id header', () => {
    expect(() =>
      requireOrganizationScopeHeader({ headers: {} } as Request),
    ).toThrow(BadRequestException);
    expect(() =>
      requireOrganizationScopeHeader({ headers: { 'x-organization-id': 'not-a-uuid' } } as Request),
    ).toThrow(BadRequestException);
    const id = readOrganizationScopeHeader({
      headers: { 'x-organization-id': '11111111-1111-4111-8111-111111111111' },
    } as Request);
    expect(id).toBe('11111111-1111-4111-8111-111111111111');
  });

  it('ensureActiveMembership is a no-op when already active', async () => {
    const find = vi.fn(async () => [membership({})]);
    const save = vi.fn();
    const service = serviceFor({
      find,
      save,
      count: async () => 1,
    } as never);
    await service.ensureActiveMembership('doctor-1', 'org-a', { actorId: 'admin-1' });
    expect(save).not.toHaveBeenCalled();
  });

  it('does not swallow an audit persistence error after membership creation', async () => {
    const persistenceError = { code: '23505', message: 'audit insert failed' };
    const audit = { record: vi.fn().mockRejectedValue(persistenceError) };
    const savedMembership = membership({ id: 'new-membership', membershipStatus: 'active' });
    const service = serviceFor({
      find: async () => [],
      findOne: async () => ({}),
      count: async () => 0,
      create: (value: Partial<DoctorOrganizationMembership>) => ({ ...savedMembership, ...value }),
      save: async () => savedMembership,
    } as never, { find: async () => [] }, audit);

    await expect(service.ensureActiveMembership('doctor-1', 'org-a', { actorId: 'admin-1' }))
      .rejects.toBe(persistenceError);
    expect(audit.record).toHaveBeenCalledOnce();
  });

  it('patient ownership remains separate from membership (documentation assertion)', () => {
    // Membership grants org workspace access only. patients.doctor_id is the ownership key.
    const m = membership({ doctorId: 'doctor-1', organizationId: 'org-a' });
    expect(m.organizationId).not.toBe('patient-access-grant');
    expect((m as { patientIds?: string[] }).patientIds).toBeUndefined();
  });

  it('accepting an expired invitation persists expired status then rejects', async () => {
    const { GoneException } = await import('@nestjs/common');
    const invitation = {
      id: 'inv-1',
      doctorId: 'doctor-1',
      organizationId: 'org-a',
      status: 'pending' as const,
      expiresAt: new Date(Date.now() - 60_000),
      resolvedAt: null as Date | null,
      tokenHash: 'abc',
      organization: { id: 'org-a', name: 'Org A' } as Organization,
      doctor: { userId: 'doctor-1', user: { name: 'Doc' } as User } as DoctorProfile,
    };
    const saved: Array<{ status: string; resolvedAt: Date | null }> = [];
    const inviteRepo = {
      findOne: async () => invitation,
      save: async (row: typeof invitation) => {
        saved.push({ status: row.status, resolvedAt: row.resolvedAt });
        return row;
      },
    };
    const service = new MembershipsService(
      {} as Repository<DoctorOrganizationMembership>,
      inviteRepo as unknown as Repository<DoctorOrganizationInvitation>,
      {} as Repository<DoctorProfile>,
      {} as Repository<Organization>,
      {} as Repository<User>,
      {} as Repository<import('../entities/patient-profile.entity').PatientProfile>,
      {
        transaction: async (fn: (manager: { getRepository: (entity: unknown) => unknown }) => Promise<unknown>) =>
          fn({
            getRepository: (entity) => {
              if (entity === DoctorOrganizationInvitation) return inviteRepo;
              return {
                findOne: async () => null,
                count: async () => 0,
                save: async () => null,
              };
            },
          }),
      } as unknown as DataSource,
      { send: async () => false } as unknown as MailService,
      { get: () => undefined } as unknown as ConfigService,
    );

    const actor = {
      id: 'doctor-1',
      role: 'doctor',
      email: 'd@example.com',
      name: 'Doc',
      organizationId: 'org-a',
    } as User;
    await expect(service.acceptInvitationByToken(actor, 'raw-token')).rejects.toBeInstanceOf(
      GoneException,
    );
    expect(saved.some((s) => s.status === 'expired' && s.resolvedAt != null)).toBe(true);
  });

  it('rejects acceptance from a different doctor account', async () => {
    const invitation = {
      id: 'inv-1',
      doctorId: 'doctor-1',
      organizationId: 'org-a',
      status: 'pending' as const,
      expiresAt: new Date(Date.now() + 60_000),
      resolvedAt: null as Date | null,
      tokenHash: 'abc',
      organization: { id: 'org-a', name: 'Org A' } as Organization,
      doctor: { userId: 'doctor-1', user: { name: 'Doc' } as User } as DoctorProfile,
    };
    const inviteRepo = {
      findOne: async () => invitation,
      save: async (row: typeof invitation) => row,
    };
    const service = new MembershipsService(
      {} as Repository<DoctorOrganizationMembership>,
      inviteRepo as unknown as Repository<DoctorOrganizationInvitation>,
      {} as Repository<DoctorProfile>,
      {} as Repository<Organization>,
      {} as Repository<User>,
      {} as Repository<import('../entities/patient-profile.entity').PatientProfile>,
      {
        transaction: async (fn: (manager: { getRepository: (entity: unknown) => unknown }) => Promise<unknown>) =>
          fn({
            getRepository: (entity) => {
              if (entity === DoctorOrganizationInvitation) return inviteRepo;
              return {
                findOne: async () => null,
                count: async () => 0,
                save: async () => null,
                update: async () => undefined,
              };
            },
          }),
      } as unknown as DataSource,
      { send: async () => false } as unknown as MailService,
      { get: () => undefined } as unknown as ConfigService,
    );

    await expect(
      service.acceptInvitationByToken(
        { id: 'doctor-other', role: 'doctor' } as User,
        'raw-token',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('clears legacy users.organization_id when primary membership ends', async () => {
    const updates: Array<{ organizationId: string | null }> = [];
    const membershipRow = membership({
      isPrimary: true,
      membershipStatus: 'active',
    });
    const membershipRepo = {
      find: async () => [membershipRow],
      findOne: async (opts: { where?: { isPrimary?: boolean; membershipStatus?: string } }) => {
        if (opts?.where?.isPrimary === true) return null;
        return membershipRow;
      },
      save: async (row: DoctorOrganizationMembership) => row,
    };
    const userRepo = {
      update: async (_where: unknown, patch: { organizationId: string | null }) => {
        updates.push(patch);
      },
    };
    const patientRepo = { find: async () => [] };
    const service = new MembershipsService(
      membershipRepo as unknown as Repository<DoctorOrganizationMembership>,
      {} as Repository<DoctorOrganizationInvitation>,
      {} as Repository<DoctorProfile>,
      {} as Repository<Organization>,
      userRepo as unknown as Repository<User>,
      patientRepo as unknown as Repository<PatientProfile>,
      {
        transaction: async (fn: (manager: { getRepository: (entity: unknown) => unknown }) => Promise<unknown>) =>
          fn({
            getRepository: (entity) => {
              if (entity === User) return userRepo;
              if (entity === PatientProfile) return patientRepo;
              if (entity === DoctorOrganizationMembership) return membershipRepo;
              return membershipRepo;
            },
          }),
      } as unknown as DataSource,
      { send: async () => false } as unknown as MailService,
      { get: () => undefined } as unknown as ConfigService,
      { record: vi.fn().mockResolvedValue(undefined) } as never,
    );

    await service.updateMembershipStatus(admin('org-a'), 'org-a', 'doctor-1', {
      status: 'ended',
    });
    expect(updates.some((u) => u.organizationId === null)).toBe(true);
  });
});

void NotFoundException;
void BadRequestException;
