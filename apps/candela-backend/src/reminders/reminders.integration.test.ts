import { randomUUID } from 'crypto';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { GameSession } from '../entities/game-session.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { Prescription } from '../entities/prescription.entity';
import { User } from '../entities/user.entity';
import type { MailPayload, MailService } from '../mail/mail.service';
import { RemindersService } from './reminders.service';

let db: DataSource;
let service: RemindersService;
let sent: MailPayload[] = [];

const DAY = 86_400_000;
/** 6 in the evening in India. */
const EVENING = new Date('2026-12-20T12:30:00Z');
const daysBefore = (days: number) => new Date(EVENING.getTime() - days * DAY);
const after = (days: number) => new Date(EVENING.getTime() + days * DAY);

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
  const config = { get: () => undefined } as unknown as ConfigService;
  const mail = { send: async (payload: MailPayload) => sent.push(payload) > 0 } as unknown as MailService;
  service = new RemindersService(db, config, mail);
});
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });
beforeEach(async () => {
  sent = [];
  await db.getRepository(PatientProfile).createQueryBuilder().update().set({ remindersOnAt: null }).execute();
});

async function patient({ on = 10, practised, extra = {}, plan = true }: {
  on?: number | null; practised?: number; extra?: Partial<PatientProfile>; plan?: boolean;
} = {}): Promise<User> {
  const user = await db.getRepository(User).save({ email: `${randomUUID()}@example.test`, name: 'Asha', role: 'patient' as const });
  await db.getRepository(PatientProfile).save({
    userId: user.id, origin: 'self_signup' as const, accountActivatedAt: daysBefore(60),
    remindersOnAt: on == null ? null : daysBefore(on), reminderTimeZone: 'Asia/Kolkata', ...extra,
  });
  if (plan) await db.getRepository(Prescription).save({ patientId: user.id, moduleId: 'rotatory', allowedLevelIds: [] });
  if (practised != null) {
    await db.getRepository(GameSession).save({
      patientId: user.id, gameId: 'rotatory', gameName: 'Rotatory', levelId: null, sessionNumber: 1, clientEventId: randomUUID(),
      durationSec: 60, correct: 1, wrongTaps: 0, misses: 0, timeouts: 0, accuracy: 100, avgReactionSec: 1, medianReactionSec: 1,
      efficiencyIndex: 1, reactionMs: [], stimuliCount: 1, recordedAt: daysBefore(practised),
    });
  }
  return user;
}
const sentTo = async (now = EVENING) => { sent = []; await service.sendDue(now); return sent.map((mail) => mail.to); };

describe('practice reminders', () => {
  it('writes only to people who are due', async () => {
    const due = await patient({ practised: 2 });
    await patient({ practised: 1 });
    await patient({ practised: 31, on: 40 });
    await patient({ practised: 5, on: null });
    await patient({ practised: 5, plan: false });
    await patient({ practised: 5, on: 1 });
    await patient({ practised: 5, extra: { accountActivatedAt: null } });
    await patient({ practised: 5, extra: { reminderTimeZone: 'America/New_York' } });
    const never = await patient({ on: 3 });
    expect((await sentTo()).sort()).toEqual([due.email, never.email].sort());
    expect(sent[0].text).toContain('/dashboard?page=settings');
  });

  it('sends at most two in a week, even when switched off and on or run twice', async () => {
    const user = await patient({ practised: 2 });
    const both = await Promise.all([service.sendDue(EVENING), service.sendDue(EVENING)]);
    expect(both[0] + both[1]).toBe(1);
    await service.set(user, { on: false, timeZone: 'Asia/Kolkata' });
    await db.getRepository(PatientProfile).update({ userId: user.id }, { remindersOnAt: daysBefore(10) });
    const days: number[] = [];
    for (let day = 1; day <= 8; day += 1) if ((await sentTo(after(day))).length > 0) days.push(day);
    expect(days).toEqual([4, 8]);
  });

  it('can be switched on and off', async () => {
    const user = await patient({ on: null });
    expect(await service.read(user)).toEqual({ on: false });
    await service.set(user, { on: true, timeZone: 'Asia/Kolkata' });
    expect(await service.read(user)).toEqual({ on: true });
    await expect(service.set(user, { on: true, timeZone: 'Nowhere' })).rejects.toThrow('Unknown time zone');
    await service.set(user, { on: false, timeZone: 'Asia/Kolkata' });
    expect(await service.read(user)).toEqual({ on: false });
  });
});
