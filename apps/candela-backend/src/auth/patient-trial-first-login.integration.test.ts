import { randomUUID } from 'crypto';
import type { Response } from 'express';
import bcrypt from 'bcrypt';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { PatientProfile } from '../entities/patient-profile.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { User } from '../entities/user.entity';
import { AuthService } from './auth.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const password = 'placeholder-password';

let db: DataSource;

beforeAll(async () => { db = await createIntegrationTestDataSource(); });
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

const response = { cookie: () => undefined } as unknown as Response;

function service(): AuthService {
  return Object.assign(Object.create(AuthService.prototype), {
    users: db.getRepository(User),
    patients: db.getRepository(PatientProfile),
    refreshTokens: db.getRepository(RefreshToken),
    jwtService: { signAsync: async () => 'placeholder-access-token' },
    docid: { getPendingForPatient: async () => null, listHistoryCodes: async () => [] },
    dataSource: db,
  }) as AuthService;
}

async function createPatient(trial: { trialStartedAt: Date; trialEndsAt: Date } | null = null): Promise<User> {
  const user = await db.getRepository(User).save({
    id: randomUUID(), email: `${randomUUID()}@trial.invalid`, passwordHash: await bcrypt.hash(password, 4),
    name: 'Patient', phone: null, googleId: null, role: 'patient', organizationId: null,
  } as User);
  await db.getRepository(PatientProfile).save({
    userId: user.id, doctorId: null, organizationId: null, origin: 'self_signup',
    accountActivatedAt: new Date(), ...trial,
  } as PatientProfile);
  return user;
}

async function savedTrial(userId: string): Promise<{ start: Date; end: Date }> {
  const [row] = await db.query('SELECT trial_started_at, trial_ends_at FROM patients WHERE user_id = $1', [userId]);
  return { start: row.trial_started_at, end: row.trial_ends_at };
}

describe('PostgreSQL patient trial on first sign-in', () => {
  it('signs a patient in on the first attempt and starts a 7-day trial', async () => {
    const user = await createPatient();

    const session = await service().login({ email: user.email, password }, response);

    const saved = await savedTrial(user.id);
    expect(saved.end.getTime() - saved.start.getTime()).toBe(7 * DAY_MS);
    expect(session.patient?.trial).toMatchObject({
      startedAt: saved.start.toISOString(), endsAt: saved.end.toISOString(), active: true,
    });
  });

  it('completes signup and starts the trial', async () => {
    const email = `${randomUUID()}@trial.invalid`;

    const session = await service().signup({ email, password, name: 'New Patient', phone: '+919999999999' }, response);

    expect(session.user.email).toBe(email);
    const saved = await savedTrial(session.user.id);
    expect(session.patient?.trial).toMatchObject({ startedAt: saved.start.toISOString(), active: true });
  });

  it('gives simultaneous first sign-ins the same trial window', async () => {
    const user = await createPatient();

    // Load every profile before any trial starts, so all three attempt the update.
    const profiles = await Promise.all([1, 2, 3].map(() =>
      db.getRepository(PatientProfile).findOneByOrFail({ userId: user.id })));
    const started = await Promise.all(profiles.map((profile) => service().ensurePatientTrialStarted(profile)));

    const saved = await savedTrial(user.id);
    for (const profile of started) {
      expect(profile.trialStartedAt).toEqual(saved.start);
      expect(profile.trialEndsAt).toEqual(saved.end);
    }
  });

  it('never restarts an existing trial', async () => {
    const trialStartedAt = new Date('2026-01-01T00:00:00.000Z');
    const trialEndsAt = new Date(trialStartedAt.getTime() + 7 * DAY_MS);
    const user = await createPatient({ trialStartedAt, trialEndsAt });

    const session = await service().login({ email: user.email, password }, response);

    expect(await savedTrial(user.id)).toEqual({ start: trialStartedAt, end: trialEndsAt });
    expect(session.patient?.trial).toMatchObject({ startedAt: trialStartedAt.toISOString(), active: false });
  });
});
