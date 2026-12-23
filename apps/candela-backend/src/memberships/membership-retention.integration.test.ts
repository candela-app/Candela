import { randomUUID } from 'crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, QueryRunner } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../auth/auth.service';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { DoctorOrganizationInvitation } from '../entities/doctor-organization-invitation.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { Organization } from '../entities/organization.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User } from '../entities/user.entity';
import { OrganizationAuditService } from '../historical-records/organization-audit.service';
import { PatientAssignmentHistoryService } from '../historical-records/patient-assignment-history.service';
import type { MailService } from '../mail/mail.service';
import { PreserveMembershipHistory1807000000000 } from '../migrations/1807000000000-PreserveMembershipHistory';
import { PlatformAuditService } from '../platform-audit/platform-audit.service';
import { MembershipsService } from './memberships.service';

let db: DataSource;

beforeAll(async () => { db = await createIntegrationTestDataSource(); });
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

function membershipService(): MembershipsService {
  return new MembershipsService(
    db.getRepository(DoctorOrganizationMembership),
    db.getRepository(DoctorOrganizationInvitation),
    db.getRepository(DoctorProfile),
    db.getRepository(Organization),
    db.getRepository(User),
    db.getRepository(PatientProfile),
    db,
    { send: async () => true } as unknown as MailService,
    { get: () => undefined } as unknown as ConfigService,
    new OrganizationAuditService(),
  );
}

function authService(): AuthService {
  return Object.assign(Object.create(AuthService.prototype), {
    users: db.getRepository(User),
    dataSource: db,
    assignmentHistory: new PatientAssignmentHistoryService(),
    organizationAudit: new OrganizationAuditService(),
    platformAudit: new PlatformAuditService(),
  }) as AuthService;
}

async function createUser(role: User['role'], organizationId: string | null = null): Promise<User> {
  return db.getRepository(User).save({
    id: randomUUID(), email: `${randomUUID()}@retention.invalid`, passwordHash: null,
    name: role, phone: null, googleId: null, role, organizationId,
  } as User);
}

async function createOrganization(): Promise<Organization> {
  const id = randomUUID();
  return db.getRepository(Organization).save({ id, name: `Org ${id}`, code: id.slice(0, 12) } as Organization);
}

async function createDoctor(): Promise<User> {
  const user = await createUser('doctor');
  await db.getRepository(DoctorProfile).save({
    userId: user.id, referralCode: user.id.replaceAll('-', '').slice(0, 6).toUpperCase(),
  } as DoctorProfile);
  return user;
}

async function addMembership(
  doctorId: string,
  organizationId: string,
  status: 'active' | 'suspended' | 'ended',
): Promise<string> {
  const row = await db.getRepository(DoctorOrganizationMembership).save({
    doctorId, organizationId, membershipStatus: status, isPrimary: status === 'active',
    joinedAt: new Date('2024-01-02T03:04:05.000Z'),
    endedAt: status === 'ended' ? new Date('2024-06-07T08:09:10.000Z') : null,
  } as DoctorOrganizationMembership);
  return row.id;
}

const rawMembership = async (id: string) =>
  (await db.query('SELECT * FROM doctor_organization_memberships WHERE id = $1', [id]))[0];

async function waitForBlockedUserLock(): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const [row] = await db.query(
      `SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%"users"%FOR UPDATE%' LIMIT 1`,
    );
    if (row) return;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error('No transaction waited on the doctor user anchor');
}

describe('PostgreSQL membership history retention', () => {
  it('has no membership foreign keys, and schema synchronization would not add any', async () => {
    const constraints = await db.query(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'doctor_organization_memberships'::regclass AND contype = 'f'`,
    );
    expect(constraints).toEqual([]);
    const pending = await db.driver.createSchemaBuilder().log();
    expect(pending.upQueries.map((item) => item.query)
      .filter((query) => /doctor_organization_memberships/.test(query) && /FOREIGN KEY/.test(query))).toEqual([]);
  });

  it('retains membership history through global doctor deletion and hides it from Super Admin', async () => {
    const [orgA, orgB, orgC] = [await createOrganization(), await createOrganization(), await createOrganization()];
    const doctor = await createDoctor();
    const otherDoctor = await createDoctor();
    const superAdmin = await createUser('super_admin');
    const endedId = await addMembership(doctor.id, orgA.id, 'ended');
    const activeId = await addMembership(doctor.id, orgA.id, 'active');
    const suspendedId = await addMembership(doctor.id, orgB.id, 'suspended');
    const endedOnlyId = await addMembership(doctor.id, orgC.id, 'ended');
    const liveId = await addMembership(otherDoctor.id, orgA.id, 'active');
    const endedBefore = await rawMembership(endedId);
    const endedOnlyBefore = await rawMembership(endedOnlyId);

    await authService().deleteDoctor(superAdmin, doctor.id);

    expect(await db.getRepository(DoctorProfile).findOneBy({ userId: doctor.id })).toBeNull();
    expect(await db.getRepository(User).findOneBy({ id: doctor.id })).toBeNull();
    // Already-ended periods are untouched, including updated_at.
    expect(await rawMembership(endedId)).toEqual(endedBefore);
    expect(await rawMembership(endedOnlyId)).toEqual(endedOnlyBefore);
    for (const id of [activeId, suspendedId]) {
      const row = await rawMembership(id);
      expect(row).toMatchObject({ doctor_id: doctor.id, membership_status: 'ended', is_primary: false });
      expect(row.ended_at).toBeInstanceOf(Date);
      expect(row.joined_at.toISOString()).toBe('2024-01-02T03:04:05.000Z');
    }

    const service = membershipService();
    await expect(service.listOrganizationMemberships(superAdmin, orgA.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.updateMembershipStatus(superAdmin, orgA.id, doctor.id, { status: 'ended' }))
      .rejects.toBeInstanceOf(NotFoundException);

    const orgAdmin = await createUser('admin', orgA.id);
    const history = await service.listOrganizationMemberships(orgAdmin, orgA.id);
    expect(history.filter((row) => row.doctorId === doctor.id).map((row) => row.id).sort())
      .toEqual([endedId, activeId].sort());
    expect(history.find((row) => row.id === endedId)?.deletedDoctorLabel).toBe(`Deleted doctor · ${doctor.id}`);
    expect(history.find((row) => row.id === liveId)).not.toHaveProperty('deletedDoctorLabel');
  });

  it('retains membership rows unchanged when their organization is deleted', async () => {
    const organization = await createOrganization();
    const doctor = await createDoctor();
    const id = await addMembership(doctor.id, organization.id, 'ended');
    const before = await rawMembership(id);
    await db.query('DELETE FROM organizations WHERE id = $1', [organization.id]);
    expect(await rawMembership(id)).toEqual(before);
    const [view] = await membershipService().listMyOrganizations(doctor.id);
    expect(view).toMatchObject({ id, organizationId: organization.id, organizationName: `Deleted organization · ${organization.id}` });
  });

  it('does not create a membership for a doctor deleted while the creator waits for the lock', async () => {
    const organization = await createOrganization();
    const doctor = await createDoctor();
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await runner.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [doctor.id]);
      const creating = membershipService()
        .ensureActiveMembership(doctor.id, organization.id, { actorId: randomUUID() })
        .then(() => null, (error: unknown) => error);
      await waitForBlockedUserLock();
      await runner.query('DELETE FROM users WHERE id = $1', [doctor.id]);
      await runner.commitTransaction();
      expect(await creating).toBeInstanceOf(NotFoundException);
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
    expect(await db.getRepository(DoctorOrganizationMembership).countBy({ doctorId: doctor.id })).toBe(0);
  });

  it('migrates up and down losslessly and refuses rollback once a referenced row is gone', async () => {
    const runner: QueryRunner = db.createQueryRunner();
    const schema = `membership_history_${randomUUID().replaceAll('-', '')}`;
    await runner.connect();
    await runner.startTransaction();
    try {
      await runner.query(`CREATE SCHEMA ${schema}`);
      await runner.query(`SET LOCAL search_path TO ${schema}, public`);
      await runner.query(`
        CREATE TABLE organizations (id uuid PRIMARY KEY);
        CREATE TABLE doctors (user_id uuid PRIMARY KEY);
        CREATE TABLE doctor_organization_memberships (
          id uuid PRIMARY KEY,
          doctor_id uuid NOT NULL REFERENCES doctors(user_id) ON DELETE CASCADE,
          organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          membership_status varchar(16) NOT NULL
        );
      `);
      const foreignKeys = async () => runner.query(`
        SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE conrelid = 'doctor_organization_memberships'::regclass AND contype = 'f' ORDER BY conname
      `);
      const [doctorId, organizationId, id] = [randomUUID(), randomUUID(), randomUUID()];
      await runner.query('INSERT INTO doctors VALUES ($1)', [doctorId]);
      await runner.query('INSERT INTO organizations VALUES ($1)', [organizationId]);
      await runner.query(`INSERT INTO doctor_organization_memberships VALUES ($1, $2, $3, 'ended')`, [id, doctorId, organizationId]);

      const migration = new PreserveMembershipHistory1807000000000();
      const original = await foreignKeys();
      expect(original).toHaveLength(2);
      await migration.up(runner);
      expect(await foreignKeys()).toEqual([]);
      await migration.down(runner);
      expect(await foreignKeys()).toEqual(original);
      await migration.up(runner);

      await runner.query('DELETE FROM doctors');
      await expect(migration.down(runner)).rejects.toThrow(/missing_doctors=1/);
      await runner.query('INSERT INTO doctors VALUES ($1)', [doctorId]);
      await runner.query('DELETE FROM organizations');
      await expect(migration.down(runner)).rejects.toThrow(/missing_organizations=1/);
      expect(await runner.query('SELECT * FROM doctor_organization_memberships')).toEqual([
        { id, doctor_id: doctorId, organization_id: organizationId, membership_status: 'ended' },
      ]);

      await runner.query(`INSERT INTO organizations VALUES ($1)`, [organizationId]);
      await runner.query(`ALTER TABLE doctor_organization_memberships
        ADD CONSTRAINT "FK_custom" FOREIGN KEY (doctor_id) REFERENCES doctors(user_id) ON DELETE CASCADE`);
      await expect(migration.up(runner)).rejects.toThrow(/FK_custom/);
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  });
});
