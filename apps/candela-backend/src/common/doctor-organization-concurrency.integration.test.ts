import { randomUUID } from 'crypto';
import { ConflictException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { lockDoctorOrganizationAnchors, lockDoctorOrganizationMemberships, lockDocIdRequests, lockPatientRows } from './doctor-organization-lock';
import { createIntegrationTestDataSource } from './integration-test-database';
import { User } from '../entities/user.entity';
import { Organization } from '../entities/organization.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorOrganizationInvitation } from '../entities/doctor-organization-invitation.entity';
import { DocIdRequest } from '../entities/docid-request.entity';
import { DocIdHistory } from '../entities/docid-history.entity';
import { MembershipsService } from '../memberships/memberships.service';
import { DocIdService } from '../docid/docid.service';
import type { MailService } from '../mail/mail.service';
import type { ConfigService } from '@nestjs/config';
import { OrganizationAuditService } from '../historical-records/organization-audit.service';

type Fixture = {
  organizationId: string;
  doctorA: string;
  doctorB: string;
  patientId: string;
};

type Gate = { reached: Promise<void>; release: () => void };
function gate(): Gate & { wait: () => Promise<void> } {
  let markReached!: () => void;
  let release!: () => void;
  const reached = new Promise<void>((resolve) => { markReached = resolve; });
  const released = new Promise<void>((resolve) => { release = resolve; });
  return { reached, release, wait: async () => { markReached(); await released; } };
}

let db: DataSource;
const fixtures: Fixture[] = [];
const requiredScenarios = new Set([
  'serializes assignment before termination and persists the lifecycle conflict',
  'serializes assignment before suspension and suspends while patients remain assigned',
  'DocID acceptance preserves a competing administrative-style assignment through the shared protocol',
  'allows only one of two concurrent assignment attempts for the same patient',
  'serializes concurrent creation when the membership row is missing',
  'rolls back patient and related writes after a failure occurring after lock acquisition',
  'surfaces PostgreSQL lock timeout without retry and leaves the assignment unchanged',
  'rolls back membership lifecycle mutation when its audit insert fails',
]);
const executedScenarios = new Set<string>();

function requiredScenario(name: string, run: () => Promise<void>): void {
  it(name, async () => {
    executedScenarios.add(name);
    await run();
  });
}

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
});

async function cleanFixtures(): Promise<void> {
  if (!db?.isInitialized) {
    fixtures.length = 0;
    return;
  }
  const pending = fixtures.splice(0);
  const failures: unknown[] = [];
  for (const fixture of pending) {
    try {
      await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[fixture.patientId, fixture.doctorA, fixture.doctorB]]);
    } catch (error) { failures.push(error); }
    try {
      await db.query('DELETE FROM organizations WHERE id = $1', [fixture.organizationId]);
    } catch (error) { failures.push(error); }
  }
  if (failures.length) throw new AggregateError(failures, 'Integration-test fixture cleanup failed');
}

afterEach(cleanFixtures);

afterAll(async () => {
  const failures: unknown[] = [];
  try { await cleanFixtures(); } catch (error) { failures.push(error); }
  try { if (db?.isInitialized) await db.destroy(); } catch (error) { failures.push(error); }
  const missing = [...requiredScenarios].filter((scenario) => !executedScenarios.has(scenario));
  if (missing.length) failures.push(new Error(`Required PostgreSQL scenarios did not execute: ${missing.join('; ')}`));
  if (failures.length) throw new AggregateError(failures, 'PostgreSQL integration suite teardown/coverage failed');
});

async function seedFixture(options: { membership?: 'active' | 'suspended' | 'ended' | 'missing' } = {}): Promise<Fixture> {
  const f: Fixture = { organizationId: randomUUID(), doctorA: randomUUID(), doctorB: randomUUID(), patientId: randomUUID() };
  fixtures.push(f);
  await db.getRepository(Organization).save({ id: f.organizationId, name: `Test ${f.organizationId}`, code: f.organizationId.slice(0, 12), contactEmail: null } as Organization);
  for (const [id, role, email] of [
    [f.doctorA, 'doctor', `a-${f.doctorA}@test.invalid`],
    [f.doctorB, 'doctor', `b-${f.doctorB}@test.invalid`],
    [f.patientId, 'patient', `p-${f.patientId}@test.invalid`],
  ] as const) {
    await db.getRepository(User).save({ id, organizationId: null, email, passwordHash: 'test-only-hash', name: role, phone: '+10000000000', googleId: null, role } as User);
  }
  for (const id of [f.doctorA, f.doctorB]) {
    await db.getRepository(DoctorProfile).save({ userId: id, referralCode: `D${id.replaceAll('-', '').slice(0, 5).toUpperCase()}` } as DoctorProfile);
  }
  await db.getRepository(PatientProfile).save({ userId: f.patientId, doctorId: null, organizationId: f.organizationId, origin: 'self_signup' } as PatientProfile);

  if (options.membership !== 'missing') {
    await db.getRepository(DoctorOrganizationMembership).save({
      doctorId: f.doctorA,
      organizationId: f.organizationId,
      membershipStatus: options.membership ?? 'active',
      isPrimary: options.membership !== 'suspended',
      joinedAt: new Date(),
      endedAt: options.membership === 'ended' ? new Date() : null,
    } as DoctorOrganizationMembership);
  }
  if (options.membership !== 'missing') {
    await db.getRepository(DoctorOrganizationMembership).save({
      doctorId: f.doctorB,
      organizationId: f.organizationId,
      membershipStatus: 'active', isPrimary: false, joinedAt: new Date(), endedAt: null,
    } as DoctorOrganizationMembership);
  }
  return f;
}

function membershipService(audit = new OrganizationAuditService()): MembershipsService {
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
    audit,
  );
}

async function assignPatient(f: Fixture, doctorId: string, options: { appName?: string; afterPatientLock?: () => Promise<void> } = {}) {
  return db.transaction(async (manager) => {
    if (options.appName) await manager.query('SELECT set_config($1, $2, true)', ['application_name', options.appName]);
    await lockDoctorOrganizationAnchors(manager, { doctorIds: [doctorId], organizationIds: [f.organizationId] });
    await lockDoctorOrganizationMemberships(manager, [{ doctorId, organizationId: f.organizationId }]);
    const member = await manager.getRepository(DoctorOrganizationMembership).findOne({ where: { doctorId, organizationId: f.organizationId, membershipStatus: 'active' } });
    if (!member) throw new ConflictException('Doctor is not actively affiliated with this organization');
    const [patient] = await lockPatientRows(manager, [f.patientId]);
    if (!patient) throw new Error('Patient missing');
    if (options.afterPatientLock) await options.afterPatientLock();
    if (patient.doctorId) throw new ConflictException('Patient assignment changed');
    patient.doctorId = doctorId;
    await manager.getRepository(PatientProfile).save(patient);
  });
}

async function waitForLockWait(queryFragment: string, applicationName?: string): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const [row] = await db.query(
      'SELECT 1 FROM pg_stat_activity WHERE wait_event_type = \'Lock\' AND (query ILIKE $1 OR ($2 <> \'\' AND application_name = $2)) LIMIT 1',
      [`%${queryFragment}%`, applicationName ?? ''],
    );
    if (row) return;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error(`No PostgreSQL transaction entered a lock wait in query ${queryFragment}`);
}

describe('PostgreSQL doctor-organization concurrency protocol', () => {
  requiredScenario('serializes assignment before termination and persists the lifecycle conflict', async () => {
    const f = await seedFixture();
    const hold = gate();
    const assignment = assignPatient(f, f.doctorA, { afterPatientLock: () => hold.wait() });
    await hold.reached;
    const ending = membershipService().updateMembershipStatus(
      { id: randomUUID(), role: 'super_admin' } as User,
      f.organizationId, f.doctorA, { status: 'ended' },
    );
    try { await waitForLockWait('users'); } finally { hold.release(); }
    await assignment;
    await expect(ending).rejects.toBeInstanceOf(ConflictException);
    const patient = await db.getRepository(PatientProfile).findOneByOrFail({ userId: f.patientId });
    const member = await db.getRepository(DoctorOrganizationMembership).findOneByOrFail({ doctorId: f.doctorA, organizationId: f.organizationId });
    expect(patient.doctorId).toBe(f.doctorA);
    expect(member.membershipStatus).toBe('active');
  });

  requiredScenario('serializes assignment before suspension and suspends while patients remain assigned', async () => {
    const f = await seedFixture();
    const hold = gate();
    const assignment = assignPatient(f, f.doctorA, { afterPatientLock: () => hold.wait() });
    await hold.reached;
    const suspending = membershipService().updateMembershipStatus(
      { id: randomUUID(), role: 'super_admin' } as User,
      f.organizationId, f.doctorA, { status: 'suspended' },
    );
    try { await waitForLockWait('users'); } finally { hold.release(); }
    await assignment;
    await expect(suspending).resolves.toMatchObject({ membershipStatus: 'suspended' });
    const [patient, member] = await Promise.all([
      db.getRepository(PatientProfile).findOneByOrFail({ userId: f.patientId }),
      db.getRepository(DoctorOrganizationMembership).findOneByOrFail({ doctorId: f.doctorA, organizationId: f.organizationId }),
    ]);
    expect(patient.doctorId).toBe(f.doctorA);
    expect(member.membershipStatus).toBe('suspended');
  });

  // This is a shared-protocol competing transaction, not a production Hospital Admin reassignment endpoint.
  requiredScenario('DocID acceptance preserves a competing administrative-style assignment through the shared protocol', async () => {
    const f = await seedFixture();
    const request = await db.getRepository(DocIdRequest).save({
      patientId: f.patientId, fromDoctorId: null, fromReferralCode: null, toDoctorId: f.doctorB,
      targetOrganizationId: f.organizationId, source: 'self', status: 'pending',
      tokenHash: randomUUID().replaceAll('-', '').padEnd(64, 'a').slice(0, 64),
      recipientUserId: f.doctorB, expiresAt: new Date(Date.now() + 60_000), resolvedAt: null,
    } as DocIdRequest);
    const hold = gate();
    const administrativeAssignment = assignPatient(f, f.doctorA, { afterPatientLock: () => hold.wait() });
    await hold.reached;
    const docid = new DocIdService(
      db.getRepository(DocIdRequest), db.getRepository(DocIdHistory), db.getRepository(DoctorProfile),
      db.getRepository(PatientProfile), db.getRepository(User), { send: async () => true } as unknown as MailService,
      { get: () => undefined } as unknown as ConfigService, membershipService(), db,
    );
    const settlement = (docid as unknown as { settle: (row: DocIdRequest, accept: boolean) => Promise<void> }).settle(request, true);
    try { await waitForLockWait('organizations'); } finally { hold.release(); }
    await administrativeAssignment;
    await expect(settlement).rejects.toBeInstanceOf(ConflictException);
    const [patient, savedRequest] = await Promise.all([
      db.getRepository(PatientProfile).findOneByOrFail({ userId: f.patientId }),
      db.getRepository(DocIdRequest).findOneByOrFail({ id: request.id }),
    ]);
    expect(patient.doctorId).toBe(f.doctorA);
    expect(savedRequest.status).toBe('pending');
  });

  requiredScenario('allows only one of two concurrent assignment attempts for the same patient', async () => {
    const f = await seedFixture();
    const hold = gate();
    const first = assignPatient(f, f.doctorA, { afterPatientLock: () => hold.wait() });
    await hold.reached;
    const secondName = `candela-assignment-${randomUUID()}`;
    const second = assignPatient(f, f.doctorB, { appName: secondName });
    try { await waitForLockWait('', secondName); } finally { hold.release(); }
    await first;
    await expect(second).rejects.toBeInstanceOf(ConflictException);
    const patient = await db.getRepository(PatientProfile).findOneByOrFail({ userId: f.patientId });
    expect([f.doctorA, f.doctorB]).toContain(patient.doctorId);
    const histories = await db.getRepository(DocIdHistory).count({ where: { patientId: f.patientId } });
    expect(histories).toBe(0);
  });

  requiredScenario('serializes concurrent creation when the membership row is missing', async () => {
    const f = await seedFixture({ membership: 'missing' });
    const service = membershipService();
    await Promise.all([
      service.ensureActiveMembership(f.doctorA, f.organizationId, { primary: true, actorId: f.doctorB }),
      service.ensureActiveMembership(f.doctorA, f.organizationId, { actorId: f.doctorB }),
    ]);
    const rows = await db.getRepository(DoctorOrganizationMembership).find({ where: { doctorId: f.doctorA, organizationId: f.organizationId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.membershipStatus).toBe('active');
  });

  requiredScenario('rolls back patient and related writes after a failure occurring after lock acquisition', async () => {
    const f = await seedFixture();
    await expect(db.transaction(async (manager) => {
      await lockDoctorOrganizationAnchors(manager, { doctorIds: [f.doctorA], organizationIds: [f.organizationId] });
      await lockDoctorOrganizationMemberships(manager, [{ doctorId: f.doctorA, organizationId: f.organizationId }]);
      const [patient] = await lockPatientRows(manager, [f.patientId]);
      patient!.doctorId = f.doctorA;
      await manager.getRepository(PatientProfile).save(patient!);
      await manager.getRepository(DocIdHistory).save({ patientId: f.patientId, referralCode: 'ABC123', doctorId: f.doctorA, organizationId: f.organizationId, source: 'change' } as DocIdHistory);
      throw new Error('forced transaction failure');
    })).rejects.toThrow('forced transaction failure');
    const [patient, historyCount] = await Promise.all([
      db.getRepository(PatientProfile).findOneByOrFail({ userId: f.patientId }),
      db.getRepository(DocIdHistory).count({ where: { patientId: f.patientId } }),
    ]);
    expect(patient.doctorId).toBeNull();
    expect(historyCount).toBe(0);
  });

  requiredScenario('surfaces PostgreSQL lock timeout without retry and leaves the assignment unchanged', async () => {
    const f = await seedFixture();
    const hold = gate();
    const holder = db.transaction(async (manager) => {
      await lockPatientRows(manager, [f.patientId]);
      await hold.wait();
    });
    await hold.reached;
    const waiterName = `candela-timeout-${randomUUID()}`;
    const waiter = db.transaction(async (manager) => {
      await manager.query('SELECT set_config($1, $2, true)', ['application_name', waiterName]);
      await manager.query('SET LOCAL lock_timeout = \'300ms\'');
      await lockPatientRows(manager, [f.patientId]);
    });
    const waitResult = await Promise.allSettled([waiter]);
    hold.release();
    await holder;
    expect(waitResult[0]?.status).toBe('rejected');
    if (waitResult[0]?.status === 'rejected') {
      expect(waitResult[0].reason).toMatchObject({ driverError: { code: '55P03' } });
    }
    const patient = await db.getRepository(PatientProfile).findOneByOrFail({ userId: f.patientId });
    expect(patient.doctorId).toBeNull();
  });

  requiredScenario('rolls back membership lifecycle mutation when its audit insert fails', async () => {
    const f = await seedFixture();
    const failingAudit = {
      record: async () => { throw new Error('forced audit insert failure'); },
    } as unknown as OrganizationAuditService;
    const service = membershipService(failingAudit);

    await expect(service.updateMembershipStatus(
      { id: f.doctorB, role: 'admin', organizationId: f.organizationId } as User,
      f.organizationId,
      f.doctorA,
      { status: 'suspended', reason: 'test failure path' },
    )).rejects.toThrow('forced audit insert failure');

    const membership = await db.getRepository(DoctorOrganizationMembership).findOneByOrFail({
      doctorId: f.doctorA,
      organizationId: f.organizationId,
    });
    expect(membership.membershipStatus).toBe('active');
    expect(membership.isPrimary).toBe(true);
  });
});
