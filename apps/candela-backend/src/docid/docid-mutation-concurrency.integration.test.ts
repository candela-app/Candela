import { randomInt, randomUUID, createHash } from 'crypto';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { AuthService } from '../auth/auth.service';
import { DocIdService } from './docid.service';
import { DocIdRequest } from '../entities/docid-request.entity';
import { DocIdHistory } from '../entities/docid-history.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { Organization } from '../entities/organization.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { User } from '../entities/user.entity';
import { PatientAssignmentHistoryService } from '../historical-records/patient-assignment-history.service';
import { OrganizationAuditService } from '../historical-records/organization-audit.service';
import { PlatformAuditService } from '../platform-audit/platform-audit.service';

let db: DataSource;

type Deferred = { promise: Promise<void>; resolve: () => void };
function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

type LockGatePhase = 'before' | 'after';
type LockGate = (entity: unknown, method: string, args: unknown[], result: unknown, phase: LockGatePhase) => Promise<void> | void;

function gatedDataSource(gate: LockGate): DataSource {
  return {
    transaction: (callback: (manager: unknown) => unknown) => db.transaction(async (manager) => {
      const wrappedManager = new Proxy(manager, {
        get(target, property, receiver) {
          if (property === 'getRepository') {
            return (entity: unknown) => {
              const repository = target.getRepository(entity as never);
              return new Proxy(repository, {
                get(repoTarget, repoProperty, repoReceiver) {
                  const value = Reflect.get(repoTarget, repoProperty, repoReceiver);
                  if (typeof value !== 'function') return value;
                  return (...args: unknown[]) => {
                    if (repoProperty !== 'createQueryBuilder') {
                      void gate(entity, String(repoProperty), args, undefined, 'before');
                    }
                    const result = value.apply(repoTarget, args);
                    if (repoProperty === 'createQueryBuilder') {
                      void gate(entity, String(repoProperty), args, result, 'after');
                      return result;
                    }
                    if (result && typeof (result as Promise<unknown>).then === 'function') {
                      return (result as Promise<unknown>).then(async (resolved) => {
                        await gate(entity, String(repoProperty), args, resolved, 'after');
                        return resolved;
                      });
                    }
                    return result;
                  };
                },
              });
            };
          }
          return Reflect.get(target, property, receiver);
        },
      });
      return callback(wrappedManager);
    }),
  } as unknown as DataSource;
}

function gateUserLock(userId: string, pause: Deferred, entered: Deferred): LockGate {
  let paused = false;
  return (entity, method, args, _result, phase) => {
    if (entity !== User || method !== 'findOne' || phase !== 'after' || paused) return;
    const options = args[0] as { where?: { id?: string }; lock?: { mode?: string } };
    if (options.where?.id !== userId || options.lock?.mode !== 'pessimistic_write') return;
    paused = true;
    entered.resolve();
    return pause.promise;
  };
}

/**
 * Wait until PostgreSQL itself reports a transaction blocked on a User anchor.
 * User locks are taken in sorted UUID order, so which contested row blocks first
 * varies per run; waiting for one particular row would hang on some orderings.
 */
async function waitForBlockedUserLock(): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const [row] = await db.query(
      `SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0
          AND query ILIKE '%FROM "users"%FOR UPDATE%' LIMIT 1`,
    );
    if (row) return;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error('No competing transaction blocked on a User anchor lock');
}

function gateRequestLock(requestId: string, pause: Deferred, entered: Deferred): LockGate {
  let paused = false;
  return (entity: unknown, method: string, args: unknown[], result: unknown, phase) => {
    if (entity !== DocIdRequest || method !== 'createQueryBuilder' || phase !== 'after' || paused) return;
    const queryBuilder = result as { getMany?: () => Promise<unknown[]> };
    if (!queryBuilder?.getMany) return;
    // Request-row locks are obtained through QueryBuilder.getMany; wrapping the
    // repository result here pauses after the SELECT FOR UPDATE has returned.
    const originalGetMany = queryBuilder.getMany.bind(queryBuilder);
    queryBuilder.getMany = async () => {
      const rows = await originalGetMany();
      if (rows.some((row) => (row as DocIdRequest).id === requestId)) {
        paused = true;
        entered.resolve();
        await pause.promise;
      }
      return rows;
    };
  };
}

async function createUser(role: User['role'], suffix: string, organizationId: string | null = null): Promise<User> {
  return db.getRepository(User).save(db.getRepository(User).create({
    id: randomUUID(), email: `${suffix}-${randomUUID()}@integration.invalid`, passwordHash: 'test-hash',
    name: suffix, phone: '', role, organizationId,
  }));
}

async function createFixture(options: { assigned?: boolean; twoTargets?: boolean } = {}) {
  const organization = await db.getRepository(Organization).save(db.getRepository(Organization).create({
    name: `Org ${randomUUID()}`, code: randomUUID().replaceAll('-', '').slice(0, 12),
  }));
  const source = await createUser('doctor', 'source', organization.id);
  const target = await createUser('doctor', 'target', organization.id);
  const secondTarget = options.twoTargets ? await createUser('doctor', 'second-target', organization.id) : undefined;
  const doctorRepo = db.getRepository(DoctorProfile);
  const sourceDoctor = await doctorRepo.save(doctorRepo.create({ userId: source.id, referralCode: `SRC${randomInt(100, 1000)}` }));
  const targetDoctor = await doctorRepo.save(doctorRepo.create({ userId: target.id, referralCode: `TGT${randomInt(100, 1000)}` }));
  const secondDoctor = secondTarget
    ? await doctorRepo.save(doctorRepo.create({ userId: secondTarget.id, referralCode: `SEC${randomInt(100, 1000)}` }))
    : undefined;
  const membershipRepo = db.getRepository(DoctorOrganizationMembership);
  for (const doctor of [sourceDoctor, targetDoctor, secondDoctor].filter((item): item is DoctorProfile => Boolean(item))) {
    await membershipRepo.save(membershipRepo.create({
      doctorId: doctor.userId, organizationId: organization.id, membershipStatus: 'active',
      isPrimary: true, joinedAt: new Date(), endedAt: null,
    }));
  }
  const patientUser = await createUser('patient', 'patient');
  const superAdmin = await createUser('super_admin', 'super-admin');
  const patientRepo = db.getRepository(PatientProfile);
  const patient = await patientRepo.save(patientRepo.create({
    userId: patientUser.id,
    organizationId: organization.id,
    doctorId: options.assigned ? source.id : null,
    origin: options.assigned ? 'doctor_created' : 'self_signup',
  }));
  const sent = vi.fn(async () => true);
  const service = new DocIdService(
    db.getRepository(DocIdRequest), db.getRepository(DocIdHistory), doctorRepo,
    patientRepo, db.getRepository(User), { send: sent } as never,
    { get: (key: string) => key === 'FRONTEND_URL' ? 'https://app.invalid' : 'true' } as never,
    {} as never, db,
  );
  const requestRepo = db.getRepository(DocIdRequest);
  const addRequest = async (values: Partial<DocIdRequest> = {}) => requestRepo.save(requestRepo.create({
    patientId: patient.userId,
    fromDoctorId: options.assigned ? source.id : null,
    fromReferralCode: options.assigned ? sourceDoctor.referralCode : null,
    toDoctorId: target.id,
    targetOrganizationId: organization.id,
    source: options.assigned ? 'change' : 'self',
    status: 'pending',
    tokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
    recipientUserId: target.id,
    expiresAt: new Date(Date.now() + 120_000),
    resolvedAt: null,
    resolutionReason: null,
    ...values,
  }));
  const cleanup = async () => {
    await db.getRepository(User).delete([patientUser.id, superAdmin.id, source.id, target.id, ...(secondTarget ? [secondTarget.id] : [])]);
    await db.getRepository(Organization).delete({ id: organization.id });
  };
  return { organization, source, sourceDoctor, target, targetDoctor, secondTarget, secondDoctor, patientUser, superAdmin, patient, service, requestRepo, addRequest, sent, cleanup };
}

async function createAuthService(dataSource: DataSource): Promise<AuthService> {
  const auth = Object.create(AuthService.prototype) as AuthService;
  Object.assign(auth as unknown as Record<string, unknown>, {
    users: db.getRepository(User),
    dataSource,
    assignmentHistory: new PatientAssignmentHistoryService(),
    organizationAudit: new OrganizationAuditService(),
    platformAudit: new PlatformAuditService(),
  });
  return auth;
}

beforeAll(async () => { db = await createIntegrationTestDataSource(); });
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

describe('PostgreSQL DocID mutation serialization', () => {
  it('serializes request creation against global doctor deletion and leaves no actionable request', async () => {
    const f = await createFixture();
    const release = deferred();
    try {
      const completed = await f.addRequest({ status: 'accepted', resolvedAt: new Date(), resolutionReason: null });
      const acquired = deferred();
      const creator = new DocIdService(
        db.getRepository(DocIdRequest), db.getRepository(DocIdHistory), db.getRepository(DoctorProfile),
        db.getRepository(PatientProfile), db.getRepository(User), { send: f.sent } as never,
        { get: () => 'https://app.invalid' } as never, {} as never,
        gatedDataSource(gateUserLock(f.target.id, release, acquired)),
      );
      const creating = creator.requestByPatient(f.patientUser, f.targetDoctor.referralCode);
      await acquired.promise;
      const deleting = createAuthService(db).then((auth) => auth.deleteDoctor(f.superAdmin, f.target.id));
      await waitForBlockedUserLock();
      release.resolve();
      const createResult = await Promise.allSettled([creating]);
      const deleteResult = await Promise.allSettled([deleting]);
      expect(createResult[0].status).toBe('fulfilled');
      expect(deleteResult[0].status).toBe('fulfilled');
      const rows = await f.requestRepo.find({ where: { patientId: f.patient.userId } });
      expect(rows).toHaveLength(2);
      expect(rows.find((row) => row.status === 'rejected')).toMatchObject({ resolutionReason: 'global_doctor_deletion' });
      expect(rows.find((row) => row.id === completed.id)).toMatchObject({ status: 'accepted', resolutionReason: null });
      expect(await db.getRepository(DoctorProfile).findOneBy({ userId: f.target.id })).toBeNull();
    } finally {
      release.resolve();
      await f.cleanup();
    }
  });

  it('retains membership rows when a doctor profile is deleted', async () => {
    const f = await createFixture();
    try {
      expect(await db.getRepository(DoctorOrganizationMembership).countBy({ doctorId: f.target.id })).toBe(1);
      await db.getRepository(DoctorProfile).delete({ userId: f.target.id });
      expect(await db.getRepository(DoctorOrganizationMembership).countBy({ doctorId: f.target.id })).toBe(1);
    } finally { await f.cleanup(); }
  });

  it('cancels stale source-only pending requests, preserves completed requests, and leaves unrelated pending requests actionable', async () => {
    const f = await createFixture({ assigned: true, twoTargets: true });
    let otherPatientId: string | undefined;
    try {
      const stalePatient = await db.getRepository(PatientProfile).findOneByOrFail({ userId: f.patient.userId });
      stalePatient.doctorId = f.target.id;
      await db.getRepository(PatientProfile).save(stalePatient);
      const stale = await f.addRequest({
        fromDoctorId: f.source.id, toDoctorId: f.target.id, recipientUserId: f.target.id,
        source: 'change',
      });
      const completed = await f.addRequest({
        fromDoctorId: f.source.id, toDoctorId: f.target.id, recipientUserId: f.target.id,
        source: 'change', status: 'accepted', resolvedAt: new Date(), resolutionReason: null,
      });

      const otherPatientUser = await createUser('patient', 'unaffected-patient');
      otherPatientId = otherPatientUser.id;
      await db.getRepository(PatientProfile).save(db.getRepository(PatientProfile).create({
        userId: otherPatientUser.id, organizationId: f.organization.id, doctorId: f.target.id,
        origin: 'doctor_created',
      }));
      const unrelated = await f.requestRepo.save(f.requestRepo.create({
        patientId: otherPatientUser.id,
        fromDoctorId: f.target.id,
        fromReferralCode: f.targetDoctor.referralCode,
        toDoctorId: f.secondTarget!.id,
        targetOrganizationId: f.organization.id,
        source: 'change', status: 'pending',
        tokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
        recipientUserId: f.secondTarget!.id,
        expiresAt: new Date(Date.now() + 120_000), resolvedAt: null, resolutionReason: null,
      }));

      const auth = await createAuthService(db);
      await auth.deleteDoctor(f.superAdmin, f.source.id);

      expect(await f.requestRepo.findOneByOrFail({ id: stale.id })).toMatchObject({
        status: 'rejected', resolutionReason: 'global_doctor_deletion',
      });
      expect(await f.requestRepo.findOneByOrFail({ id: completed.id })).toMatchObject({
        status: 'accepted', resolutionReason: null,
      });
      expect(await f.requestRepo.findOneByOrFail({ id: unrelated.id })).toMatchObject({
        status: 'pending', resolutionReason: null,
      });
    } finally {
      if (otherPatientId) await db.getRepository(User).delete({ id: otherPatientId });
      await f.cleanup();
    }
  });

  it('aborts when refreshed requests contain a recipient without a locked user anchor', async () => {
    const f = await createFixture({ assigned: true });
    const entered = deferred();
    const release = deferred();
    let paused = false;
    let recipientId: string | undefined;
    try {
      const recipient = await createUser('doctor', 'late-recipient', f.organization.id);
      recipientId = recipient.id;
      const gate: LockGate = (entity, method, _args, _result, phase) => {
        if (entity !== DocIdRequest || method !== 'find' || phase !== 'after' || paused) return;
        paused = true;
        entered.resolve();
        return release.promise;
      };
      const auth = await createAuthService(gatedDataSource(gate));
      const deletion = auth.deleteDoctor(f.superAdmin, f.source.id);
      await entered.promise;
      const lateRequest = await f.addRequest({
        fromDoctorId: null,
        toDoctorId: f.source.id,
        recipientUserId: recipient.id,
        source: 'self',
      });
      release.resolve();
      await expect(deletion).rejects.toThrow(/request identities changed/);
      expect(await db.getRepository(DoctorProfile).findOneBy({ userId: f.source.id })).not.toBeNull();
      expect(await f.requestRepo.findOneByOrFail({ id: lateRequest.id })).toMatchObject({
        status: 'pending', resolutionReason: null,
      });
    } finally {
      release.resolve();
      if (recipientId) await db.getRepository(User).delete({ id: recipientId });
      await f.cleanup();
    }
  });

  it('cancels only pending requests in cancelPendingForDoctor and preserves completed requests', async () => {
    const f = await createFixture({ assigned: true });
    try {
      const pending = await f.addRequest();
      const completed = await f.addRequest({ status: 'accepted', resolvedAt: new Date(), resolutionReason: null });
      await f.service.cancelPendingForDoctor(f.target.id);
      expect(await f.requestRepo.findOneByOrFail({ id: pending.id })).toMatchObject({
        status: 'rejected', resolutionReason: 'global_doctor_deletion',
      });
      expect(await f.requestRepo.findOneByOrFail({ id: completed.id })).toMatchObject({
        status: 'accepted', resolutionReason: null,
      });
    } finally { await f.cleanup(); }
  });

  it.each([
    { name: 'doctor change', source: 'change', crossOrganization: false },
    { name: 'transfer within a hospital', source: 'internal', crossOrganization: false },
    { name: 'transfer to another hospital', source: 'internal', crossOrganization: true },
  ] as const)('persists the new doctor when a $name is accepted', async ({ source, crossOrganization }) => {
    const f = await createFixture({ assigned: true });
    let destinationId: string | undefined;
    try {
      if (crossOrganization) {
        const destination = await db.getRepository(Organization).save(db.getRepository(Organization).create({
          name: `Org ${randomUUID()}`, code: randomUUID().replaceAll('-', '').slice(0, 12),
        }));
        destinationId = destination.id;
        const memberships = db.getRepository(DoctorOrganizationMembership);
        await memberships.save(memberships.create({
          doctorId: f.target.id, organizationId: destination.id, membershipStatus: 'active',
          isPrimary: false, joinedAt: new Date(), endedAt: null,
        }));
      }
      const targetOrganizationId = destinationId ?? f.organization.id;
      const recipient = source === 'internal' ? f.patientUser : f.target;
      const request = await f.addRequest({ source, targetOrganizationId, recipientUserId: recipient.id });

      const preview = await f.service.settleAsRecipient(recipient, request.id, true);
      expect(preview.status).toBe('accepted');

      const [row] = await db.query('SELECT doctor_id, organization_id FROM patients WHERE user_id = $1', [f.patient.userId]);
      expect(row).toEqual({ doctor_id: f.target.id, organization_id: targetOrganizationId });
      const reloaded = await db.getRepository(PatientProfile).findOneOrFail({
        where: { userId: f.patient.userId }, relations: ['doctor'],
      });
      expect(reloaded.doctor?.userId).toBe(f.target.id);

      expect(await f.requestRepo.findOneByOrFail({ id: request.id })).toMatchObject({
        status: 'accepted', resolutionReason: null,
      });
      const history = await db.getRepository(DocIdHistory).find({ where: { patientId: f.patient.userId } });
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({
        doctorId: f.source.id, referralCode: f.sourceDoctor.referralCode, organizationId: f.organization.id, source,
      });
      // The previous doctor's own profile is untouched by the reassignment.
      expect(await db.getRepository(DoctorProfile).findOneByOrFail({ userId: f.source.id })).toMatchObject({
        referralCode: f.sourceDoctor.referralCode,
      });
    } finally {
      await f.cleanup();
      if (destinationId) await db.getRepository(Organization).delete({ id: destinationId });
    }
  });

  it('serializes patient cancellation against acceptance', async () => {
    const f = await createFixture({ assigned: true });
    const release = deferred();
    try {
      const request = await f.addRequest();
      const acquired = deferred();
      (f.service as unknown as { dataSource: DataSource }).dataSource = gatedDataSource(gateRequestLock(request.id, release, acquired));
      const accepting = f.service.settleAsRecipient(f.target, request.id, true);
      await acquired.promise;
      const cancelService = new DocIdService(
        db.getRepository(DocIdRequest), db.getRepository(DocIdHistory), db.getRepository(DoctorProfile),
        db.getRepository(PatientProfile), db.getRepository(User), { send: f.sent } as never,
        { get: () => 'https://app.invalid' } as never, {} as never,
        db,
      );
      const cancelling = cancelService.cancelByPatient(f.patientUser);
      await waitForBlockedUserLock();
      release.resolve();
      const settled = await Promise.allSettled([accepting, cancelling]);
      expect(settled.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
      const saved = await f.requestRepo.findOneByOrFail({ id: request.id });
      expect(saved.status).toBe('accepted');
      expect(saved.resolutionReason).toBeNull();
      expect((await db.getRepository(PatientProfile).findOneByOrFail({ userId: f.patient.userId })).doctorId).toBe(f.target.id);
    } finally {
      release.resolve();
      await f.cleanup();
    }
  });

  it('serializes expiry against acceptance and records exactly one expired outcome', async () => {
    const f = await createFixture({ assigned: true });
    const release = deferred();
    try {
      const token = randomUUID();
      const request = await f.addRequest({
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() - 1_000),
      });
      const acquired = deferred();
      (f.service as unknown as { dataSource: DataSource }).dataSource = gatedDataSource(gateRequestLock(request.id, release, acquired));
      const expiring = f.service.previewByToken(token);
      await acquired.promise;
      const acceptService = new DocIdService(
        db.getRepository(DocIdRequest), db.getRepository(DocIdHistory), db.getRepository(DoctorProfile),
        db.getRepository(PatientProfile), db.getRepository(User), { send: f.sent } as never,
        { get: () => 'https://app.invalid' } as never, {} as never,
        db,
      );
      const accepting = acceptService.settleAsRecipient(f.target, request.id, true);
      await waitForBlockedUserLock();
      release.resolve();
      await Promise.allSettled([expiring, accepting]);
      const saved = await f.requestRepo.findOneByOrFail({ id: request.id });
      expect(saved.status).toBe('rejected');
      expect(saved.resolutionReason).toBe('expired');
      expect((await db.getRepository(PatientProfile).findOneByOrFail({ userId: f.patient.userId })).doctorId).toBe(f.source.id);
    } finally {
      release.resolve();
      await f.cleanup();
    }
  });

  it('serializes resend against token settlement and rejects the rotated token snapshot', async () => {
    const f = await createFixture({ assigned: true });
    const release = deferred();
    try {
      const token = randomUUID();
      const originalTokenHash = createHash('sha256').update(token).digest('hex');
      const request = await f.addRequest({ tokenHash: originalTokenHash });
      const acquired = deferred();
      (f.service as unknown as { dataSource: DataSource }).dataSource = gatedDataSource(gateRequestLock(request.id, release, acquired));
      const resending = f.service.resendByPatient(f.patientUser);
      await acquired.promise;
      const acceptService = new DocIdService(
        db.getRepository(DocIdRequest), db.getRepository(DocIdHistory), db.getRepository(DoctorProfile),
        db.getRepository(PatientProfile), db.getRepository(User), { send: f.sent } as never,
        { get: () => 'https://app.invalid' } as never, {} as never,
        db,
      );
      const accepting = acceptService.settleByToken(token, true);
      await waitForBlockedUserLock();
      release.resolve();
      const outcomes = await Promise.allSettled([resending, accepting]);
      expect(outcomes.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
      const saved = await f.requestRepo.findOneByOrFail({ id: request.id });
      expect(saved.status).toBe('pending');
      expect(saved.tokenHash).not.toBe(originalTokenHash);
      expect(saved.resolutionReason).toBeNull();
      expect((await db.getRepository(PatientProfile).findOneByOrFail({ userId: f.patient.userId })).doctorId).toBe(f.source.id);
    } finally {
      release.resolve();
      await f.cleanup();
    }
  });

  it('allows concurrent replacement requests to leave one pending row and supersedes each prior pending row', async () => {
    const f = await createFixture({ assigned: true, twoTargets: true });
    const release = deferred();
    try {
      const first = await f.addRequest();
      const acquired = deferred();
      const createA = new DocIdService(
        db.getRepository(DocIdRequest), db.getRepository(DocIdHistory), db.getRepository(DoctorProfile),
        db.getRepository(PatientProfile), db.getRepository(User), { send: f.sent } as never,
        { get: () => 'https://app.invalid' } as never, {} as never,
        gatedDataSource(gateUserLock(f.patient.userId, release, acquired)),
      );
      const createB = new DocIdService(
        db.getRepository(DocIdRequest), db.getRepository(DocIdHistory), db.getRepository(DoctorProfile),
        db.getRepository(PatientProfile), db.getRepository(User), { send: f.sent } as never,
        { get: () => 'https://app.invalid' } as never, {} as never, db,
      );
      const a = createA.requestByPatient(f.patientUser, f.targetDoctor.referralCode);
      await acquired.promise;
      const b = createB.requestByPatient(f.patientUser, f.secondDoctor!.referralCode);
      await waitForBlockedUserLock();
      release.resolve();
      await Promise.all([a, b]);
      const rows = await f.requestRepo.find({ where: { patientId: f.patient.userId } });
      expect(rows.filter((row) => row.status === 'pending')).toHaveLength(1);
      expect(rows.filter((row) => row.resolutionReason === 'superseded')).toHaveLength(2);
      expect(rows.find((row) => row.id === first.id)?.status).toBe('rejected');
    } finally {
      release.resolve();
      await f.cleanup();
    }
  });

  it('allows only one of two concurrent expiry workers to resolve the same candidate', async () => {
    const f = await createFixture({ assigned: true });
    const release = deferred();
    try {
      const token = randomUUID();
      const request = await f.addRequest({ tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() - 500) });
      const acquired = deferred();
      const workerA = new DocIdService(
        db.getRepository(DocIdRequest), db.getRepository(DocIdHistory), db.getRepository(DoctorProfile),
        db.getRepository(PatientProfile), db.getRepository(User), { send: f.sent } as never,
        { get: () => 'https://app.invalid' } as never, {} as never,
        gatedDataSource(gateRequestLock(request.id, release, acquired)),
      );
      const workerB = new DocIdService(
        db.getRepository(DocIdRequest), db.getRepository(DocIdHistory), db.getRepository(DoctorProfile),
        db.getRepository(PatientProfile), db.getRepository(User), { send: f.sent } as never,
        { get: () => 'https://app.invalid' } as never, {} as never,
        db,
      );
      const a = workerA.previewByToken(token);
      await acquired.promise;
      const b = workerB.previewByToken(token);
      await waitForBlockedUserLock();
      release.resolve();
      const previews = await Promise.all([a, b]);
      expect(previews.every((preview) => preview.status === 'rejected')).toBe(true);
      const saved = await f.requestRepo.findOneByOrFail({ id: request.id });
      expect(saved.resolutionReason).toBe('expired');
      expect(saved.resolvedAt).toBeTruthy();
    } finally {
      release.resolve();
      await f.cleanup();
    }
  });

  it('rolls back superseding when replacement persistence fails and sends no email before commit', async () => {
    const f = await createFixture({ assigned: true });
    const triggerName = `docid_fail_${randomUUID().replaceAll('-', '')}`;
    const functionName = `${triggerName}_fn`;
    try {
      const original = await f.addRequest();
      await db.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.patient_id = '${f.patient.userId}'::uuid THEN RAISE EXCEPTION 'intentional test insert failure'; END IF;
          RETURN NEW;
        END $$`);
      await db.query(`CREATE TRIGGER ${triggerName} BEFORE INSERT ON docid_requests FOR EACH ROW EXECUTE FUNCTION ${functionName}()`);
      await expect(f.service.requestByPatient(f.patientUser, f.targetDoctor.referralCode)).rejects.toThrow(/intentional test insert failure/);
      const saved = await f.requestRepo.findOneByOrFail({ id: original.id });
      expect(saved.status).toBe('pending');
      expect(saved.resolutionReason).toBeNull();
      expect(f.sent).not.toHaveBeenCalled();
    } finally {
      await db.query(`DROP TRIGGER IF EXISTS ${triggerName} ON docid_requests`);
      await db.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await f.cleanup();
    }
  });
});
