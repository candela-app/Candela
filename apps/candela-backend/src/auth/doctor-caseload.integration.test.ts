import { randomUUID } from 'crypto';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { GameSession } from '../entities/game-session.entity';
import { Organization } from '../entities/organization.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { Prescription } from '../entities/prescription.entity';
import { User, type UserRole } from '../entities/user.entity';
import { AuthService } from './auth.service';
import { DoctorCaseloadService } from './doctor-caseload.service';

let db: DataSource;
let service: DoctorCaseloadService;
let sessionNumber = 0;

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
  service = new DoctorCaseloadService(db);
});
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

const code = () => randomUUID().slice(0, 6).toUpperCase();
const hospital = () => db.getRepository(Organization).save({ name: 'Hospital', code: code() });
const person = (role: UserRole, name = 'Test Person') =>
  db.getRepository(User).save({ email: `${randomUUID()}@example.test`, name, role });

async function doctorAt(...links: Array<[string, 'active' | 'ended']>): Promise<string> {
  const { id } = await person('doctor');
  await db.getRepository(DoctorProfile).save({ userId: id, referralCode: code() });
  for (const [organizationId, membershipStatus] of links) {
    await db.getRepository(DoctorOrganizationMembership).save({
      doctorId: id, organizationId, membershipStatus, isPrimary: membershipStatus === 'active',
      joinedAt: new Date(), endedAt: membershipStatus === 'ended' ? new Date() : null,
    });
  }
  return id;
}

async function patientOf(doctorId: string, organizationId: string, name?: string): Promise<string> {
  const { id } = await person('patient', name);
  await db.getRepository(PatientProfile).save({
    userId: id, origin: 'doctor_created', doctorId, organizationId, accountActivatedAt: new Date(),
  });
  return id;
}

function play(patientId: string, gameId: string, daysAgo: number, accuracy = 90, metricsVersion = 1) {
  sessionNumber += 1;
  return db.getRepository(GameSession).insert({
    patientId, gameId, recordedAt: new Date(Date.now() - daysAgo * 86_400_000), sessionNumber,
    clientEventId: randomUUID(), gameName: gameId, levelId: 'uppercase', durationSec: 60, correct: 1, wrongTaps: 0,
    misses: 0, timeouts: 0, accuracy, avgReactionSec: 1, medianReactionSec: 1, efficiencyIndex: 1, reactionMs: [],
    stimuliCount: 1, metricsVersion,
  });
}

it('covers only the doctor’s own patients at a hospital where they still work', async () => {
  const [here, left] = [await hospital(), await hospital()];
  const doctorId = await doctorAt([here.id, 'active'], [left.id, 'ended']);
  const other = await doctorAt([here.id, 'active']);
  const mine = await patientOf(doctorId, here.id, 'Mine');
  const others = [await patientOf(doctorId, left.id), await patientOf(other, here.id)];
  for (const id of [mine, ...others]) await play(id, 'sorting', 0.01);

  const { patients, days } = await service.caseload(doctorId, 'Asia/Kolkata');
  expect(patients.map((row) => row.name)).toEqual(['Mine']);
  expect(days).toHaveLength(30);
  expect(days.reduce((sum, day) => sum + day.sessions, 0)).toBe(1);
  const recent = await service.recentPractice(doctorId, '7', 'Asia/Kolkata');
  expect(recent.patients.map((row) => row.id)).toEqual([mine]);
  expect(recent.withoutPractice).toBe(0);
  expect(await service.patientPractice(doctorId, mine, '7', 'Asia/Kolkata')).toHaveLength(1);
  for (const id of others) expect(await service.patientPractice(doctorId, id, '7', 'Asia/Kolkata')).toEqual([]);
  await expect(service.caseload(doctorId, 'Nowhere')).rejects.toThrow('Unknown time zone');
});

it('draws only the doctor’s own patients, without scores', async () => {
  const org = await hospital();
  const [doctorId, other] = [await doctorAt([org.id, 'active']), await doctorAt([org.id, 'active'])];
  const [mine, theirs] = [await patientOf(doctorId, org.id), await patientOf(other, org.id)];
  await db.getRepository(Prescription).save([
    { patientId: mine, moduleId: 'sorting', levels: ['uppercase'] },
    { patientId: theirs, moduleId: 'sorting', levels: ['uppercase'] },
  ]);
  for (const day of [0, 1, 8]) await play(mine, 'sorting', day);
  await play(theirs, 'pursuit', 0);

  const data = await service.insights(doctorId, 'UTC');
  expect(data).toMatchObject({ sessions: { now: 2, before: 1 }, practising: { now: 1, before: 1 } });
  expect(data.games.find((game) => game.gameId === 'sorting')).toEqual({
    gameId: 'sorting', sessions: 3, patients: 1, prescribedTo: 1, prescribedPlayed: 1,
  });
  expect(data.games.find((game) => game.gameId === 'pursuit')).toMatchObject({ sessions: 0, prescribedTo: 0 });
  expect(data.dayParts.reduce((sum, sessions) => sum + sessions, 0)).toBe(3);
  expect(JSON.stringify(data)).not.toContain('"accuracy"');

  // A doctor without patients must not see everyone's totals.
  const empty = await service.insights(await doctorAt([org.id, 'active']), 'UTC');
  expect(empty).toMatchObject({ patients: [], sessions: { now: 0, before: 0 }, weekdays: [0, 0, 0, 0, 0, 0, 0] });
  expect(empty.games.every((game) => game.sessions === 0 && game.prescribedTo === 0)).toBe(true);
});

it('gives one row for each patient who practised in the period', async () => {
  const org = await hospital();
  const doctorId = await doctorAt([org.id, 'active']);
  const [often, once, earlier] = [
    await patientOf(doctorId, org.id, 'Often'),
    await patientOf(doctorId, org.id, 'Once'),
    await patientOf(doctorId, org.id, 'Earlier'),
  ];
  for (let i = 0; i < 32; i += 1) await play(often, i % 2 ? 'sorting' : 'pursuit', 1);
  await play(often, 'sorting', 3);
  await play(once, 'sorting', 2);
  await play(earlier, 'sorting', 20);

  const week = await service.recentPractice(doctorId, '7', 'UTC');
  expect(week.withoutPractice).toBe(1);
  expect(week.patients).toMatchObject([
    { name: 'Often', sessions: 33, daysPractised: 2, gameIds: ['pursuit', 'sorting'] },
    { name: 'Once', sessions: 1, daysPractised: 1 },
  ]);
  expect((await service.recentPractice(doctorId, '30', 'UTC')).patients).toHaveLength(3);
  expect(await service.recentPractice(doctorId, '1', 'UTC')).toEqual({ patients: [], withoutPractice: 3 });

  const sessions = await service.patientPractice(doctorId, often, '7', 'UTC');
  expect(sessions).toHaveLength(15);
  expect(sessions[0]).not.toHaveProperty('accuracy');
  expect(await service.patientPractice(doctorId, earlier, '7', 'UTC')).toEqual([]);
  await expect(service.recentPractice(doctorId, '9', 'UTC')).rejects.toThrow('Choose a period');
});

it('counts practice, the plan and a fall in accuracy', async () => {
  const org = await hospital();
  const doctorId = await doctorAt([org.id, 'active']);
  const patientId = await patientOf(doctorId, org.id);
  await db.getRepository(Prescription).save([
    { patientId, moduleId: 'sorting', levels: ['uppercase'] },
    { patientId, moduleId: 'pursuit', levels: [] },
  ]);
  for (const day of [1, 2, 3]) await play(patientId, 'sorting', day, 60);
  for (const day of [8, 15, 16, 17]) await play(patientId, 'sorting', day, 90);
  await play(patientId, 'rotatory', 1); // not prescribed

  const [row] = (await service.caseload(doctorId, 'UTC')).patients;
  expect(row).toMatchObject({
    prescribedGameIds: ['pursuit', 'sorting'], sessionsLast7Days: 4, sessionsPrevious7Days: 1,
    planGamesPlayedLast7Days: 1, gamesPerDay: null, hospitalResults: 0,
    accuracyDrop: { gameId: 'sorting', levelId: 'uppercase', now: 68, before: 90 },
  });
});

it('does not compare corrected scores with earlier ones', async () => {
  const org = await hospital();
  const doctorId = await doctorAt([org.id, 'active']);
  const patientId = await patientOf(doctorId, org.id);
  for (const day of [15, 16, 17]) await play(patientId, 'bee_tracing', day, 100, 1);
  for (const day of [1, 2, 3]) await play(patientId, 'bee_tracing', day, 60, 2);
  expect((await service.caseload(doctorId, 'UTC')).patients[0].accuracyDrop).toBeNull();

  for (const day of [18, 19, 20]) await play(patientId, 'bee_tracing', day, 90, 2);
  expect((await service.caseload(doctorId, 'UTC')).patients[0].accuracyDrop).toMatchObject({ now: 60, before: 90 });
});

it('lets only the patient’s own doctor set the games per day', async () => {
  const org = await hospital();
  const [doctorId, stranger] = [await doctorAt([org.id, 'active']), await doctorAt([org.id, 'active'])];
  const patientId = await patientOf(doctorId, org.id);
  const auth = Object.assign(Object.create(AuthService.prototype), {
    patients: db.getRepository(PatientProfile),
    memberships: { doctorCanAccessPatient: async (id: string) => id === doctorId },
    docid: { listHistoryCodes: async () => [] },
    attachDocIdMeta: async (rows: unknown[]) => rows,
  }) as AuthService;

  expect(await auth.setGamesPerDay(stranger, patientId, 9)).toBeNull();
  expect(await auth.setGamesPerDay(doctorId, patientId, 2)).toMatchObject({ gamesPerDay: 2 });
  const [row] = (await service.caseload(doctorId, 'UTC')).patients;
  expect(row.gamesPerDay).toBe(2);
});
