import { randomUUID } from 'crypto';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { GameSession } from '../entities/game-session.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { PrescriptionRevision } from '../entities/prescription-revision.entity';
import { Prescription } from '../entities/prescription.entity';
import { User } from '../entities/user.entity';
import { DoctorAnalyticsService } from './doctor-analytics.service';

let db: DataSource;
let service: DoctorAnalyticsService;

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
  service = new DoctorAnalyticsService(
    db.getRepository(PatientProfile),
    db.getRepository(GameSession),
    db.getRepository(Prescription),
    db.getRepository(PrescriptionRevision),
    db.getRepository(DoctorProfile),
    { assertDoctorCanAccessPatient: async () => undefined } as never,
  );
});
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

async function patient(): Promise<string> {
  const user = await db.getRepository(User).save({ email: `${randomUUID()}@example.test`, name: 'Test Person', role: 'patient' });
  await db.getRepository(PatientProfile).save({ userId: user.id, origin: 'self_signup' });
  return user.id;
}

let sessionNumber = 0;
async function session(patientId: string, gameId: string, recordedAt: string): Promise<void> {
  sessionNumber += 1;
  await db.getRepository(GameSession).insert({
    patientId, gameId, recordedAt: new Date(recordedAt), sessionNumber, clientEventId: randomUUID(), gameName: gameId,
    levelId: null, durationSec: 60, correct: 1, wrongTaps: 0, misses: 0, timeouts: 0, accuracy: 100, avgReactionSec: 1,
    medianReactionSec: 1, efficiencyIndex: 1, reactionMs: [], stimuliCount: 1,
  });
}

describe('prescription history practice counts', () => {
  it('counts only this patient’s prescribed games, in the revision that was in use', async () => {
    const [patientId, otherId] = [await patient(), await patient()];
    const change = '2026-11-10T00:00:00.000Z';
    await db.getRepository(PrescriptionRevision).insert([
      { patientId, actorDoctorId: null, effectiveFrom: new Date('2026-11-01T00:00:00.000Z'), effectiveTo: new Date(change), assignments: [{ moduleId: 'sorting', levels: ['uppercase'] }] },
      { patientId, actorDoctorId: null, effectiveFrom: new Date(change), effectiveTo: null, assignments: [{ moduleId: 'pursuit', levels: [] }] },
    ]);
    await session(patientId, 'sorting', '2026-10-31T00:00:00.000Z'); // before any prescription
    await session(patientId, 'sorting', '2026-11-02T00:00:00.000Z');
    await session(patientId, 'sorting', '2026-11-03T00:00:00.000Z');
    await session(patientId, 'pursuit', '2026-11-04T00:00:00.000Z'); // not prescribed yet
    await session(patientId, 'pursuit', change); // the moment of change belongs to the new one
    await session(otherId, 'pursuit', '2026-11-12T00:00:00.000Z');

    const { revisions } = await service.getPatientAssignments('doctor', patientId);
    expect(revisions.map((row) => [row.sessionCount, row.lastSessionAt])).toEqual([
      [2, '2026-11-03T00:00:00.000Z'],
      [1, change],
    ]);
  });
});
