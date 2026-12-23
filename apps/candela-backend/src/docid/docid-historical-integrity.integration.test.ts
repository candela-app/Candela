import { randomUUID } from 'crypto';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { PreserveDocIdRequestHistory1806000000000 } from '../migrations/1806000000000-PreserveDocIdRequestHistory';
import { CompleteDocIdHistoryPreservation1808000000000 } from '../migrations/1808000000000-CompleteDocIdHistoryPreservation';

let db: DataSource;

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
});

afterAll(async () => {
  if (db?.isInitialized) await db.destroy();
});

describe('PostgreSQL DocID historical integrity migration', () => {
  it('finishes a partly applied 1806 without touching history or the patient cascade', async () => {
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const foreignKeys = async () => (await runner.query(`
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'patient_docid_history'::regclass AND contype = 'f' ORDER BY conname
      `)).map((row: { conname: string }) => row.conname);
      expect(await foreignKeys()).toEqual(['patient_docid_history_patient_id_fkey']);

      const [patientId, doctorId, organizationId] = [randomUUID(), randomUUID(), randomUUID()];
      await runner.query(`INSERT INTO users (id, email, name, role) VALUES
        ($1::uuid, $1::text || '@history.invalid', 'Patient', 'patient'), ($2::uuid, $2::text || '@history.invalid', 'Doctor', 'doctor')`,
      [patientId, doctorId]);
      await runner.query('INSERT INTO organizations (id, name, code) VALUES ($1, $2, $3)', [organizationId, 'Org', organizationId.slice(0, 12)]);
      await runner.query('INSERT INTO doctors (user_id, referral_code) VALUES ($1, $2)', [doctorId, doctorId.slice(0, 6).toUpperCase()]);
      await runner.query(`INSERT INTO patients (user_id, origin) VALUES ($1, 'self_signup')`, [patientId]);
      await runner.query(`INSERT INTO patient_docid_history (patient_id, referral_code, doctor_id, organization_id, source)
        VALUES ($1, 'ABC123', $2, $3, 'change')`, [patientId, doctorId, organizationId]);
      const history = () => runner.query('SELECT * FROM patient_docid_history WHERE patient_id = $1', [patientId]);
      const before = await history();

      // Recreate the schema left behind by the earlier draft of 1806.
      await runner.query(`ALTER TABLE patient_docid_history
        ADD CONSTRAINT patient_docid_history_doctor_id_fkey
          FOREIGN KEY (doctor_id) REFERENCES doctors(user_id) ON DELETE SET NULL,
        ADD CONSTRAINT patient_docid_history_organization_id_fkey
          FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL`);
      const migration = new CompleteDocIdHistoryPreservation1808000000000();
      await migration.up(runner);
      await migration.up(runner);
      expect(await foreignKeys()).toEqual(['patient_docid_history_patient_id_fkey']);

      await runner.query('DELETE FROM users WHERE id = $1', [doctorId]);
      await runner.query('DELETE FROM organizations WHERE id = $1', [organizationId]);
      expect(await history()).toEqual(before);

      await runner.query('INSERT INTO organizations (id, name, code) VALUES ($1, $2, $3)', [organizationId, 'Org', organizationId.slice(0, 12)]);
      await runner.query(`ALTER TABLE patient_docid_history
        ADD CONSTRAINT "FK_custom" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL`);
      await expect(migration.up(runner)).rejects.toThrow(/FK_custom/);
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('preserves request UUIDs through account deletion, retains patient cascades, and safely guards rollback', async () => {
    const runner = db.createQueryRunner();
    const schema = `docid_history_${randomUUID().replaceAll('-', '')}`;
    await runner.connect();
    await runner.startTransaction();
    try {
      await runner.query(`CREATE SCHEMA ${schema}`);
      await runner.query(`SET LOCAL search_path TO ${schema}, public`);
      await runner.query(`
        CREATE TABLE users (id uuid PRIMARY KEY);
        CREATE TABLE organizations (id uuid PRIMARY KEY);
        CREATE TABLE doctors (
          user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
        );
        CREATE TABLE patients (
          user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
        );
        CREATE TABLE docid_requests (
          id uuid PRIMARY KEY,
          patient_id uuid NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE,
          from_doctor_id uuid NULL REFERENCES doctors(user_id) ON DELETE SET NULL,
          from_referral_code varchar(6) NULL,
          to_doctor_id uuid NOT NULL REFERENCES doctors(user_id) ON DELETE CASCADE,
          target_organization_id uuid NULL REFERENCES organizations(id) ON DELETE SET NULL,
          source varchar(16) NOT NULL,
          status varchar(16) NOT NULL,
          token_hash varchar(64) NOT NULL UNIQUE,
          recipient_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at timestamptz NOT NULL,
          resolved_at timestamptz NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE TABLE patient_docid_history (
          id uuid PRIMARY KEY,
          patient_id uuid NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE,
          referral_code varchar(6) NOT NULL,
          doctor_id uuid NULL REFERENCES doctors(user_id) ON DELETE SET NULL,
          organization_id uuid NULL REFERENCES organizations(id) ON DELETE SET NULL,
          source varchar(16) NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        );
      `);

      const patientId = randomUUID();
      const sourceDoctorId = randomUUID();
      const targetDoctorId = randomUUID();
      const recipientId = randomUUID();
      const organizationId = randomUUID();
      const requestId = randomUUID();
      const historyId = randomUUID();
      const createdAt = new Date('2024-02-03T04:05:06.000Z');
      const resolvedAt = new Date('2024-02-04T04:05:06.000Z');
      await runner.query('INSERT INTO users(id) VALUES ($1), ($2), ($3), ($4)', [patientId, sourceDoctorId, targetDoctorId, recipientId]);
      await runner.query('INSERT INTO doctors(user_id) VALUES ($1), ($2)', [sourceDoctorId, targetDoctorId]);
      await runner.query('INSERT INTO patients(user_id) VALUES ($1)', [patientId]);
      await runner.query('INSERT INTO organizations(id) VALUES ($1)', [organizationId]);
      await runner.query(`INSERT INTO docid_requests
        (id, patient_id, from_doctor_id, from_referral_code, to_doctor_id, target_organization_id,
         source, status, token_hash, recipient_user_id, expires_at, resolved_at, created_at)
        VALUES ($1, $2, $3, 'ABC123', $4, $5, 'change', 'accepted', $6, $7, $8, $9, $10)`,
      [requestId, patientId, sourceDoctorId, targetDoctorId, organizationId, 'a'.repeat(64), recipientId,
        new Date('2024-02-05T04:05:06.000Z'), resolvedAt, createdAt]);
      await runner.query(`INSERT INTO patient_docid_history
        (id, patient_id, referral_code, doctor_id, organization_id, source)
        VALUES ($1, $2, 'ABC123', $3, $4, 'change')`, [historyId, patientId, sourceDoctorId, organizationId]);

      const migration = new PreserveDocIdRequestHistory1806000000000();
      await migration.up(runner);
      const [before] = await runner.query('SELECT * FROM docid_requests WHERE id = $1', [requestId]);
      expect(before.status).toBe('accepted');
      expect(before.resolved_at.toISOString()).toBe(resolvedAt.toISOString());
      expect(before.created_at.toISOString()).toBe(createdAt.toISOString());

      const expectCheckFailure = async (sql: string) => {
        await runner.startTransaction();
        await expect(runner.query(sql, [requestId])).rejects.toMatchObject({ code: '23514' });
        await runner.rollbackTransaction();
      };
      await expectCheckFailure(`UPDATE docid_requests SET resolution_reason = 'invented' WHERE id = $1`);
      await expectCheckFailure(`UPDATE docid_requests SET resolution_reason = 'doctor_rejected' WHERE id = $1`);
      await runner.query('UPDATE docid_requests SET status = $2, resolution_reason = $3 WHERE id = $1',
        [requestId, 'rejected', 'doctor_rejected']);
      await runner.query('UPDATE docid_requests SET resolution_reason = NULL WHERE id = $1', [requestId]);
      await runner.query('UPDATE docid_requests SET status = $2 WHERE id = $1', [requestId, 'accepted']);

      await migration.down(runner);
      await migration.up(runner);

      const cascadePatientId = randomUUID();
      const cascadeRequestId = randomUUID();
      const cascadeHistoryId = randomUUID();
      await runner.query('INSERT INTO users(id) VALUES ($1)', [cascadePatientId]);
      await runner.query('INSERT INTO patients(user_id) VALUES ($1)', [cascadePatientId]);
      await runner.query(`INSERT INTO docid_requests
        (id, patient_id, from_doctor_id, to_doctor_id, source, status, token_hash, recipient_user_id, expires_at)
        VALUES ($1, $2, NULL, $3, 'self', 'rejected', $4, $5, now())`,
      [cascadeRequestId, cascadePatientId, targetDoctorId, 'b'.repeat(64), cascadePatientId]);
      await runner.query(`INSERT INTO patient_docid_history
        (id, patient_id, referral_code, source) VALUES ($1, $2, 'XYZ789', 'change')`, [cascadeHistoryId, cascadePatientId]);

      await runner.query('DELETE FROM users WHERE id = $1', [sourceDoctorId]);
      await runner.query('DELETE FROM users WHERE id = $1', [targetDoctorId]);
      await runner.query('DELETE FROM users WHERE id = $1', [recipientId]);
      await runner.query('DELETE FROM organizations WHERE id = $1', [organizationId]);
      const [preserved] = await runner.query('SELECT * FROM docid_requests WHERE id = $1', [requestId]);
      expect(preserved).toMatchObject({
        id: requestId,
        patient_id: patientId,
        from_doctor_id: sourceDoctorId,
        to_doctor_id: targetDoctorId,
        recipient_user_id: recipientId,
        target_organization_id: organizationId,
        status: 'accepted',
      });
      expect(preserved.created_at.toISOString()).toBe(createdAt.toISOString());
      expect(preserved.resolved_at.toISOString()).toBe(resolvedAt.toISOString());
      const [preservedHistory] = await runner.query('SELECT doctor_id, organization_id FROM patient_docid_history WHERE id = $1', [historyId]);
      expect(preservedHistory).toEqual({ doctor_id: sourceDoctorId, organization_id: organizationId });

      await runner.query('DELETE FROM users WHERE id = $1', [cascadePatientId]);
      expect(await runner.query('SELECT id FROM docid_requests WHERE id = $1', [cascadeRequestId])).toHaveLength(0);
      expect(await runner.query('SELECT id FROM patient_docid_history WHERE id = $1', [cascadeHistoryId])).toHaveLength(0);

      await expect(migration.down(runner)).rejects.toThrow(/Cannot roll back DocID historical-integrity migration/);
      expect(await runner.query('SELECT id FROM docid_requests WHERE id = $1', [requestId])).toHaveLength(1);
      await runner.rollbackTransaction();
    } catch (error) {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  });
});
