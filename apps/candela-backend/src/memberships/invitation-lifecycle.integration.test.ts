import { randomUUID } from 'crypto';
import { ForbiddenException, GoneException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { DoctorOrganizationInvitation } from '../entities/doctor-organization-invitation.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { OrganizationAuditLog } from '../entities/organization-audit-log.entity';
import { Organization } from '../entities/organization.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User } from '../entities/user.entity';
import { OrganizationAuditService } from '../historical-records/organization-audit.service';
import type { MailService } from '../mail/mail.service';
import { MembershipsService } from './memberships.service';

let db: DataSource;

beforeAll(async () => { db = await createIntegrationTestDataSource(); });
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

async function createUser(role: User['role'], organizationId: string | null = null): Promise<User> {
  return db.getRepository(User).save({
    id: randomUUID(), email: `${randomUUID()}@invitation.invalid`, passwordHash: null,
    name: role, phone: null, googleId: null, role, organizationId,
  } as User);
}

async function createDoctor(): Promise<User> {
  const user = await createUser('doctor');
  await db.getRepository(DoctorProfile).save({
    userId: user.id, referralCode: user.id.replaceAll('-', '').slice(0, 6).toUpperCase(),
  } as DoctorProfile);
  return user;
}

async function createFixture() {
  const id = randomUUID();
  const organization = await db.getRepository(Organization).save({
    id, name: `Org ${id}`, code: id.slice(0, 12),
  } as Organization);
  const admin = await createUser('admin', id);
  const doctor = await createDoctor();
  const sent: string[] = [];
  const service = new MembershipsService(
    db.getRepository(DoctorOrganizationMembership),
    db.getRepository(DoctorOrganizationInvitation),
    db.getRepository(DoctorProfile),
    db.getRepository(Organization),
    db.getRepository(User),
    db.getRepository(PatientProfile),
    db,
    { send: async (message: { text: string }) => { sent.push(message.text); return true; } } as unknown as MailService,
    { get: () => undefined } as unknown as ConfigService,
    new OrganizationAuditService(),
  );
  const invite = async () => {
    const { invitation } = await service.inviteDoctor(admin, id, { doctorId: doctor.id });
    const token = /token=([0-9a-f]+)/.exec(sent[sent.length - 1])?.[1];
    if (!token) throw new Error('Invitation email did not contain a token');
    return { id: invitation.id, token };
  };
  const memberships = () => db.getRepository(DoctorOrganizationMembership)
    .findBy({ doctorId: doctor.id, organizationId: id });
  const audits = () => db.getRepository(OrganizationAuditLog)
    .findBy({ organizationId: id, action: 'doctor_membership_created' });
  const invitation = (invitationId: string) => db.getRepository(DoctorOrganizationInvitation)
    .findOneByOrFail({ id: invitationId });
  return { organization, doctor, service, invite, memberships, audits, invitation };
}

/** Resolves once `count` backends of this database are waiting on a users row lock. */
async function waitForBlockedUserLocks(count: number): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const [row] = await db.query(
      `SELECT COUNT(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%"users"%FOR UPDATE%'`,
    );
    if (row.n >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error(`Fewer than ${count} transactions waited on the doctor user anchor`);
}

describe('PostgreSQL doctor organization invitation lifecycle', () => {
  it('accepts an invitation, creating one active membership and one audit record', async () => {
    const f = await createFixture();
    const { id, token } = await f.invite();
    const view = await f.service.acceptInvitationByToken(f.doctor, token);
    expect(view).toMatchObject({
      doctorId: f.doctor.id, organizationId: f.organization.id, organizationName: f.organization.name,
      membershipStatus: 'active', isPrimary: true,
    });
    const memberships = await f.memberships();
    expect(memberships.map((row) => row.id)).toEqual([view.id]);
    expect(await f.audits()).toEqual([
      expect.objectContaining({ actorId: f.doctor.id, targetEntityId: view.id, outcome: 'success' }),
    ]);
    expect(await f.invitation(id)).toMatchObject({ status: 'accepted', resolvedAt: expect.any(Date) });
  });

  it('declines an invitation without creating a membership or audit record', async () => {
    const f = await createFixture();
    const { id, token } = await f.invite();
    const view = await f.service.declineInvitationByToken(f.doctor, token);
    expect(view).toMatchObject({
      id, status: 'declined', doctorName: f.doctor.name, organizationName: f.organization.name,
    });
    expect(await f.memberships()).toEqual([]);
    expect(await f.audits()).toEqual([]);
    expect(await f.invitation(id)).toMatchObject({ status: 'declined', resolvedAt: expect.any(Date) });
  });

  it('serializes concurrent acceptance into one membership, with the loser receiving the same membership', async () => {
    const f = await createFixture();
    const { id, token } = await f.invite();
    const holder = db.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    let outcomes;
    try {
      // Hold the doctor anchor until both requests are demonstrably in flight.
      await holder.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [f.doctor.id]);
      const attempts = Promise.allSettled([
        f.service.acceptInvitationByToken(f.doctor, token),
        f.service.acceptInvitationByToken(f.doctor, token),
      ]);
      await waitForBlockedUserLocks(2);
      await holder.commitTransaction();
      outcomes = await attempts;
    } finally {
      if (holder.isTransactionActive) await holder.rollbackTransaction();
      await holder.release();
    }
    const memberships = await f.memberships();
    expect(memberships).toHaveLength(1);
    expect(memberships[0].membershipStatus).toBe('active');
    expect(await f.audits()).toHaveLength(1);
    // An already-accepted invitation is an idempotent success, not an error.
    for (const outcome of outcomes) {
      expect(outcome).toMatchObject({ status: 'fulfilled', value: { id: memberships[0].id, membershipStatus: 'active' } });
    }
    expect((await f.invitation(id)).status).toBe('accepted');
  });

  it('refuses a different doctor and a revoked link without changing state', async () => {
    const f = await createFixture();
    const first = await f.invite();
    const otherDoctor = await createDoctor();
    await expect(f.service.acceptInvitationByToken(otherDoctor, first.token)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(f.service.declineInvitationByToken(otherDoctor, first.token)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await f.invitation(first.id)).status).toBe('pending');

    const second = await f.invite();
    await expect(f.service.acceptInvitationByToken(f.doctor, first.token)).rejects.toBeInstanceOf(GoneException);
    await expect(f.service.declineInvitationByToken(f.doctor, first.token)).rejects.toBeInstanceOf(GoneException);
    expect((await f.invitation(first.id)).status).toBe('revoked');
    expect((await f.invitation(second.id)).status).toBe('pending');
    expect(await f.memberships()).toEqual([]);
    expect(await f.audits()).toEqual([]);
  });
});
