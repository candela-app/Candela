import { randomUUID } from 'crypto';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { GameSession } from '../entities/game-session.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { Prescription } from '../entities/prescription.entity';
import { User } from '../entities/user.entity';
import type { MembershipsService } from '../memberships/memberships.service';
import { PatientInsightsService } from './patient-insights.service';

let db: DataSource;
beforeAll(async () => { db = await createIntegrationTestDataSource(); });
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

const serviceFor = (allowed: string) =>
  new PatientInsightsService(db, { doctorCanAccessPatient: async (id: string) => id === allowed } as unknown as MembershipsService);

async function patientWithPractice(): Promise<string> {
  const { id } = await db.getRepository(User).save({ email: `${randomUUID()}@example.test`, name: 'Test Person', role: 'patient' });
  await db.getRepository(PatientProfile).save({ userId: id, origin: 'self_registered', accountActivatedAt: new Date(Date.now() - 90 * 86_400_000) });
  await db.getRepository(Prescription).save([{ patientId: id, moduleId: 'sorting', levels: ['uppercase'] }, { patientId: id, moduleId: 'pursuit', levels: [] }]);
  const days = [1, 2, 3, 4, 5, 31, 32, 33, 34, 35, 80];
  await db.getRepository(GameSession).insert(days.map((day, index) => ({
    patientId: id, gameId: 'sorting', levelId: 'uppercase', gameName: 'Sorting', recordedAt: new Date(Date.now() - day * 86_400_000),
    sessionNumber: index + 1, clientEventId: randomUUID(), durationSec: 120, correct: day < 30 ? 9 : 7, wrongTaps: day < 30 ? 1 : 3, misses: 0,
    timeouts: 0, accuracy: day < 30 ? 90 : 70, avgReactionSec: 1, medianReactionSec: 1, efficiencyIndex: 1, reactionMs: [], stimuliCount: 10,
    detail: { status: 'ok', trials: [{ secret: 'large' }] },
  })));
  return id;
}

it('gives the insights of a patient to their doctor only', async () => {
  const [doctorId, patientId] = [randomUUID(), await patientWithPractice()];
  const service = serviceFor(doctorId);
  expect(await service.forDoctor(randomUUID(), patientId, '30', 'UTC')).toBeNull();

  const result = (await service.forDoctor(doctorId, patientId, '30', 'UTC'))!;
  expect(result).toMatchObject({ days: 30, daysPractised: 5, sessions: { now: 5, before: 5 }, comparable: true });
  expect(result.progress).toMatchObject([{ gameId: 'sorting', verdict: 'better', before: { accuracy: 70 }, now: { accuracy: 90 } }]);
  expect(result.plan.map(({ gameId, daysPlayed }) => [gameId, daysPlayed])).toEqual([['sorting', 5], ['pursuit', 0]]);
  expect(JSON.stringify(result)).not.toContain('secret');
});

it('refuses another period or time zone', async () => {
  const doctorId = randomUUID();
  await expect(serviceFor(doctorId).forDoctor(doctorId, randomUUID(), '12', 'UTC')).rejects.toThrow('Choose a period');
  await expect(serviceFor(doctorId).forDoctor(doctorId, randomUUID(), '30', 'Nowhere')).rejects.toThrow('Unknown time zone');
});

it('gives one game to the doctor of the patient only, and starts with the game played last', async () => {
  const [doctorId, patientId] = [randomUUID(), await patientWithPractice()];
  const service = serviceFor(doctorId);
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  const period = { from: day(29), to: day(0), timeZone: 'UTC' };
  expect(await service.forGame(randomUUID(), patientId, period)).toBeNull();

  const result = (await service.forGame(doctorId, patientId, period))!;
  expect(result).toMatchObject({ gameId: 'sorting', games: [{ gameId: 'sorting', sessions: 5 }] });
  expect(result.levels).toMatchObject([{ levelId: 'uppercase', verdict: 'better', before: { sessions: 5 }, now: { sessions: 5 } }]);
  expect(result.levels[0].sessions).toHaveLength(5);
  expect(JSON.stringify(result)).not.toContain('secret');

  expect(await service.forGame(doctorId, patientId, { ...period, game: 'pursuit' })).toMatchObject({ gameId: 'pursuit', levels: [] });
  await expect(service.forGame(doctorId, patientId, { ...period, game: 'chess' })).rejects.toThrow('Unknown game');
  await expect(service.forGame(doctorId, patientId, { ...period, from: '2026-13-01' })).rejects.toThrow('valid period');
});
