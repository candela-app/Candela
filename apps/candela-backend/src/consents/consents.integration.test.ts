import { randomUUID } from 'crypto';
import { CONSENT_VERSION } from '@candela/shared';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { PatientProfile } from '../entities/patient-profile.entity';
import { RecordAccessLog } from '../entities/record-access-log.entity';
import { UserConsent } from '../entities/user-consent.entity';
import { User, type UserRole } from '../entities/user.entity';
import { RecordAccessService } from '../record-access/record-access.service';
import { ConsentsService } from './consents.service';

let db: DataSource;
let consents: ConsentsService;
const version = CONSENT_VERSION;

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
  consents = new ConsentsService(db.getRepository(UserConsent), db.getRepository(PatientProfile));
});
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

async function person(role: UserRole, dateOfBirth: string | null = '1980-01-01'): Promise<User> {
  const user = await db.getRepository(User).save({ email: `${randomUUID()}@example.test`, name: 'Test Person', role });
  if (role === 'patient') await db.getRepository(PatientProfile).save({ userId: user.id, origin: 'self_signup', dateOfBirth });
  return user;
}

describe('consent', () => {
  it('is asked once, and the first agreement is kept', async () => {
    const user = await person('patient');
    expect((await consents.status(user)).required).toBe(true);
    await consents.give(user, { version, givenBy: 'guardian', guardianName: 'Asha Rao', guardianRelationship: 'parent' });
    await consents.give(user, { version, givenBy: 'self' });
    expect((await consents.status(user)).required).toBe(false);
    const rows = await db.getRepository(UserConsent).find({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ givenBy: 'guardian', guardianName: 'Asha Rao', guardianRelationship: 'parent' });
  });

  it('needs a guardian when the date of birth is under 18', async () => {
    const child = await person('patient', '2020-01-01');
    await expect(consents.give(child, { version, givenBy: 'self' })).rejects.toThrow('under 18');
    const adult = await person('patient', '1980-01-01');
    await expect(consents.give(adult, { version, givenBy: 'self' })).resolves.toMatchObject({ required: false });
  });

  it('asks for the date of birth first, because it decides who may agree', async () => {
    const [patient, doctor] = [await person('patient', null), await person('doctor')];
    expect((await consents.status(patient)).birthDateRequired).toBe(true);
    expect((await consents.status(doctor)).birthDateRequired).toBe(false);
    for (const givenBy of ['self', 'guardian'] as const) {
      await expect(consents.give(patient, { version, givenBy })).rejects.toThrow('date of birth first');
    }
  });

  it('asks a guardian when someone who agreed as an adult turns out to be under 18', async () => {
    const user = await person('patient');
    await consents.give(user, { version, givenBy: 'self' });
    await db.getRepository(PatientProfile).update({ userId: user.id }, { dateOfBirth: '2015-01-01' });
    expect(await consents.status(user)).toMatchObject({ required: true, guardianRequired: true });
    await expect(consents.give(user, { version, givenBy: 'self' })).rejects.toThrow('under 18');
    const guardian = { version, givenBy: 'guardian' as const, guardianName: 'Asha Rao', guardianRelationship: 'parent' };
    expect(await consents.give(user, guardian)).toMatchObject({ required: false });
    const rows = await db.getRepository(UserConsent).find({ where: { userId: user.id }, order: { createdAt: 'ASC' } });
    expect(rows.map((row) => row.givenBy)).toEqual(['self', 'guardian']);
  });

  it('keeps patient and staff agreements apart, and skips Super Admin', async () => {
    const [patient, doctor, owner] = [await person('patient'), await person('doctor'), await person('super_admin')];
    await expect(consents.give(patient, { version, givenBy: 'staff' })).rejects.toThrow();
    await expect(consents.give(doctor, { version, givenBy: 'self' })).rejects.toThrow();
    await expect(consents.give(doctor, { version: 'old', givenBy: 'staff' })).rejects.toThrow('changed');
    await consents.give(doctor, { version, givenBy: 'staff' });
    expect((await consents.status(owner)).required).toBe(false);
  });
});

describe('phone number', () => {
  it('is asked for only when a patient has none', async () => {
    const [patient, doctor] = [await person('patient'), await person('doctor')];
    expect((await consents.give(patient, { version, givenBy: 'self' })).phoneRequired).toBe(true);
    expect((await consents.status(doctor)).phoneRequired).toBe(false);
    patient.phone = '+919876543210';
    expect(await consents.status(patient)).toMatchObject({ required: false, phoneRequired: false });
  });
});

describe('record access list', () => {
  it('shows only this patient, newest first, and survives doctor deletion', async () => {
    const [doctor, patient, other] = [await person('doctor'), await person('patient'), await person('patient')];
    const access = new RecordAccessService(db.getRepository(RecordAccessLog), db.getRepository(User));
    await access.record(doctor.id, patient.id, 'profile');
    await access.record(doctor.id, patient.id, 'results');
    await access.record(doctor.id, other.id, 'profile');
    expect((await access.listForPatient(patient.id)).map((row) => [row.viewerName, row.area])).toEqual([
      ['Test Person', 'results'],
      ['Test Person', 'profile'],
    ]);
    await db.getRepository(User).delete(doctor.id);
    expect((await access.listForPatient(patient.id))[0].viewerName).toBe('Deleted doctor');
  });

  it('blocks direct outside access to both tables', async () => {
    const rows = await db.query(
      `SELECT relname FROM pg_class WHERE relrowsecurity AND relname IN ('user_consents', 'record_access_logs')`,
    );
    expect(rows).toHaveLength(2);
  });
});
