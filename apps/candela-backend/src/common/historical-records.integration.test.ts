import { randomUUID } from 'crypto';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EmergencyReassignmentObligation } from '../entities/emergency-reassignment-obligation.entity';
import { OrganizationAuditLog } from '../entities/organization-audit-log.entity';
import { PatientAssignmentHistory } from '../entities/patient-assignment-history.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { Organization } from '../entities/organization.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User } from '../entities/user.entity';
import { AddHistoricalAssignmentAuditAndEmergencyObligations1802000000000 } from '../migrations/1802000000000-AddHistoricalAssignmentAuditAndEmergencyObligations';
import { AssociateEmergencyObligationsWithMatchingAssignmentHistory1803000000000 } from '../migrations/1803000000000-AssociateEmergencyObligationsWithMatchingAssignmentHistory';
import { CorrectPatientAssignmentHistoryContract1804000000000 } from '../migrations/1804000000000-CorrectPatientAssignmentHistoryContract';
import { createIntegrationTestDataSource } from './integration-test-database';

let db: DataSource;

async function seedOperation(organizationId = randomUUID(), actorId = randomUUID()): Promise<string> {
  const id = randomUUID();
  await db.query(`INSERT INTO admin_operations
    (id, organization_id, actor_id, operation_type, idempotency_key, payload_hash, status, completed_at, result_json)
    VALUES ($1, $2, $3, 'patient_reassignment', $4, $5, 'completed', NOW(), '{}'::jsonb)`,
  [id, organizationId, actorId, randomUUID(), 'a'.repeat(64)]);
  return id;
}

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
});

afterAll(async () => {
  if (db?.isInitialized) await db.destroy();
});

describe('PostgreSQL historical record schema', () => {
  it('allows nullable doctor fields and rejects duplicate operation/patient entries', async () => {
    const patientId = randomUUID();
    const organizationId = randomUUID();
    const actorId = randomUUID();
    const operationId = await seedOperation(organizationId, actorId);
    const first = randomUUID();
    await db.query(`INSERT INTO patient_assignment_history
      (id, patient_id, organization_id, previous_doctor_id, new_doctor_id, actor_id, operation_id, operation_type, reason)
      VALUES ($1, $2, $3, NULL, $4, $5, $6, 'individual_reassignment', 'Coverage change')`,
    [first, patientId, organizationId, randomUUID(), actorId, operationId]);
    const [row] = await db.query('SELECT previous_doctor_id, new_doctor_id, created_at FROM patient_assignment_history WHERE id = $1', [first]);
    expect(row.previous_doctor_id).toBeNull();
    expect(row.new_doctor_id).toBeTruthy();
    expect(row.created_at).toBeTruthy();

    await expect(db.query(`INSERT INTO patient_assignment_history
      (patient_id, organization_id, actor_id, operation_id, operation_type, reason)
      VALUES ($1, $2, $3, $4, 'bulk_reassignment', 'Duplicate')`, [patientId, organizationId, actorId, operationId]))
      .rejects.toMatchObject({ driverError: { code: '23505' } });
    await expect(db.query(`INSERT INTO patient_assignment_history
      (patient_id, organization_id, actor_id, operation_id, operation_type, reason)
      VALUES ($1, $2, $3, $4, 'unspecified', 'Invalid type')`, [randomUUID(), organizationId, actorId, operationId]))
      .rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(db.query(`INSERT INTO patient_assignment_history
      (patient_id, organization_id, actor_id, operation_id, operation_type, reason)
      VALUES ($1, $2, $3, $4, 'individual_reassignment', '   ')`, [randomUUID(), organizationId, actorId, operationId]))
      .rejects.toMatchObject({ driverError: { code: '23514' } });
  });

  it('supports nullable AdminOperation and organization references, preserves both ownership sides, and validates operation types', async () => {
    const actorId = randomUUID();
    const orgA = randomUUID();
    const orgB = randomUUID();
    const patientId = randomUUID();
    const validOperationId = await seedOperation(orgB, actorId);
    for (const [operationId, organizationId, operationType] of [
      [null, orgB, 'initial_assignment'],
      [validOperationId, orgB, 'individual_reassignment'],
      [null, orgB, 'bulk_reassignment'],
      [null, null, 'bulk_unassignment'],
    ] as const) {
      const historyId = randomUUID();
      await db.query(`INSERT INTO patient_assignment_history
        (id, patient_id, organization_id, previous_organization_id, new_organization_id,
         previous_doctor_id, new_doctor_id, actor_id, operation_id, operation_type, reason)
        VALUES ($1, $2, $3, $4, $5, NULL, $6, $7, $8, $9, 'Contract fixture')`,
      [historyId, patientId, organizationId, orgA, orgB, randomUUID(), actorId, operationId, operationType]);
      const [saved] = await db.query(`SELECT operation_id, organization_id, previous_organization_id, new_organization_id, operation_type
        FROM patient_assignment_history WHERE id = $1`, [historyId]);
      expect(saved.operation_id).toBe(operationId);
      expect(saved.organization_id).toBe(organizationId);
      expect(saved.previous_organization_id).toBe(orgA);
      expect(saved.new_organization_id).toBe(orgB);
      expect(saved.operation_type).toBe(operationType);
    }

    await expect(db.query(`INSERT INTO patient_assignment_history
      (patient_id, actor_id, operation_id, operation_type, reason)
      VALUES ($1, $2, $3, 'individual_reassignment', 'Invalid AdminOperation')`,
    [randomUUID(), actorId, randomUUID()])).rejects.toMatchObject({ driverError: { code: '23503' } });
    await expect(db.query(`INSERT INTO patient_assignment_history
      (patient_id, actor_id, operation_type, reason)
      VALUES ($1, $2, 'unsupported', 'Invalid operation type')`,
    [randomUUID(), actorId])).rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(db.query(`INSERT INTO patient_assignment_history
      (patient_id, actor_id, operation_type, reason)
      VALUES ($1, $2, 'initial_assignment', '  ')`,
    [randomUUID(), actorId])).rejects.toMatchObject({ driverError: { code: '23514' } });
  });

  it('validates audit actions, outcomes, and the narrow metadata shape', async () => {
    const id = randomUUID();
    await db.query(`INSERT INTO organization_audit_logs
      (id, organization_id, actor_id, action, target_entity_type, target_entity_id, outcome, reason, operation_id, metadata)
      VALUES ($1, $2, $3, 'patient_reassigned', 'patient', NULL, 'success', NULL, NULL, $4::jsonb)`,
    [id, randomUUID(), randomUUID(), JSON.stringify({ previous_doctor_id: null, new_doctor_id: randomUUID() })]);
    const [row] = await db.query('SELECT target_entity_id, reason, operation_id, metadata FROM organization_audit_logs WHERE id = $1', [id]);
    expect(row.target_entity_id).toBeNull();
    expect(row.reason).toBeNull();
    expect(row.operation_id).toBeNull();
    expect(row.metadata.previous_doctor_id).toBeNull();

    await db.query(`INSERT INTO organization_audit_logs
      (organization_id, actor_id, action, target_entity_type, outcome, metadata)
      VALUES ($1, $2, 'patient_initially_assigned', 'patient', 'success', $3::jsonb)`,
    [randomUUID(), randomUUID(), JSON.stringify({ previous_doctor_id: null, new_doctor_id: randomUUID() })]);

    await expect(db.query(`INSERT INTO organization_audit_logs
      (organization_id, actor_id, action, target_entity_type, outcome)
      VALUES ($1, $2, 'not_an_event', 'patient', 'success')`, [randomUUID(), randomUUID()]))
      .rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(db.query(`INSERT INTO organization_audit_logs
      (organization_id, actor_id, action, target_entity_type, outcome, metadata)
      VALUES ($1, $2, 'patient_reassigned', 'patient', 'success', '{"patient_email":"person@example.invalid"}'::jsonb)`, [randomUUID(), randomUUID()]))
      .rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(db.query(`INSERT INTO organization_audit_logs
      (organization_id, actor_id, action, target_entity_type, outcome)
      VALUES ($1, $2, 'blocked_patient_reassignment', 'patient', 'success')`, [randomUUID(), randomUUID()]))
      .rejects.toMatchObject({ driverError: { code: '23514' } });
  });

  it('enforces one obligation per emergency operation and patient and requires a history reference on completion', async () => {
    const organizationId = randomUUID();
    const patientId = randomUUID();
    const historyId = randomUUID();
    const actorId = randomUUID();
    const historyOperationId = await seedOperation(organizationId, actorId);
    const emergencyOperationId = randomUUID();
    const base = [organizationId, randomUUID(), patientId, actorId, emergencyOperationId];
    await db.query(`INSERT INTO emergency_reassignment_obligations
      (organization_id, suspended_doctor_id, affected_patient_id, initiating_actor_id, emergency_operation_id)
      VALUES ($1, $2, $3, $4, $5)`, base);
    await expect(db.query(`INSERT INTO emergency_reassignment_obligations
      (organization_id, suspended_doctor_id, affected_patient_id, initiating_actor_id, emergency_operation_id)
      VALUES ($1, $2, $3, $4, $5)`, base)).rejects.toMatchObject({ driverError: { code: '23505' } });

    const [obligation] = await db.query('SELECT id FROM emergency_reassignment_obligations WHERE emergency_operation_id = $1 AND affected_patient_id = $2', [emergencyOperationId, patientId]);
    await expect(db.query(`UPDATE emergency_reassignment_obligations
      SET status = 'completed', completed_at = NOW(), completed_by_actor_id = $2 WHERE id = $1`, [obligation.id, randomUUID()]))
      .rejects.toMatchObject({ driverError: { code: '23514' } });

    const wrongPatientHistoryId = randomUUID();
    await db.query(`INSERT INTO patient_assignment_history
      (id, patient_id, organization_id, actor_id, operation_id, operation_type, reason)
      VALUES ($1, $2, $3, $4, $5, 'individual_reassignment', 'Wrong patient fixture')`,
    [wrongPatientHistoryId, randomUUID(), organizationId, actorId, historyOperationId]);
    await expect(db.query(`UPDATE emergency_reassignment_obligations
      SET status = 'completed', completed_at = NOW(), completed_by_actor_id = $2, reassignment_history_id = $3
      WHERE id = $1`, [obligation.id, randomUUID(), wrongPatientHistoryId]))
      .rejects.toMatchObject({ driverError: { code: '23503' } });

    // Its own operation: (operation_id, patient_id) is unique, and the completing row below needs that pair.
    const wrongOrganizationId = randomUUID();
    const wrongOrganizationOperationId = await seedOperation(wrongOrganizationId, actorId);
    const wrongOrganizationHistoryId = randomUUID();
    await db.query(`INSERT INTO patient_assignment_history
      (id, patient_id, organization_id, actor_id, operation_id, operation_type, reason)
      VALUES ($1, $2, $3, $4, $5, 'individual_reassignment', 'Wrong organization fixture')`,
    [wrongOrganizationHistoryId, patientId, wrongOrganizationId, actorId, wrongOrganizationOperationId]);
    await expect(db.query(`UPDATE emergency_reassignment_obligations
      SET status = 'completed', completed_at = NOW(), completed_by_actor_id = $2, reassignment_history_id = $3
      WHERE id = $1`, [obligation.id, randomUUID(), wrongOrganizationHistoryId]))
      .rejects.toMatchObject({ driverError: { code: '23503' } });

    await db.query(`INSERT INTO patient_assignment_history
      (id, patient_id, organization_id, actor_id, operation_id, operation_type, reason)
      VALUES ($1, $2, $3, $4, $5, 'individual_reassignment', 'Obligation completion')`,
    [historyId, patientId, organizationId, actorId, historyOperationId]);
    await db.query(`UPDATE emergency_reassignment_obligations
      SET status = 'completed', completed_at = NOW(), completed_by_actor_id = $2, reassignment_history_id = $3
      WHERE id = $1`, [obligation.id, randomUUID(), historyId]);
    await expect(db.query(`INSERT INTO emergency_reassignment_obligations
      (organization_id, suspended_doctor_id, affected_patient_id, initiating_actor_id, emergency_operation_id,
       status, completed_at, completed_by_actor_id, reassignment_history_id)
      VALUES ($1, $2, $3, $4, $5, 'completed', NOW(), $6, $7)`,
    [organizationId, randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), historyId]))
      .rejects.toMatchObject({ driverError: { code: '23505' } });
  });

  it('permits inserts and rejects UPDATE and DELETE on both immutable tables', async () => {
    const historyId = randomUUID();
    const organizationId = randomUUID();
    const patientId = randomUUID();
    const actorId = randomUUID();
    const operationId = await seedOperation(organizationId, actorId);
    await db.query(`INSERT INTO patient_assignment_history
      (id, patient_id, organization_id, actor_id, operation_id, operation_type, reason)
      VALUES ($1, $2, $3, $4, $5, 'bulk_reassignment', 'Trigger test')`,
    [historyId, patientId, organizationId, actorId, operationId]);
    const auditId = randomUUID();
    await db.query(`INSERT INTO organization_audit_logs
      (id, organization_id, actor_id, action, target_entity_type, outcome)
      VALUES ($1, $2, $3, 'doctor_membership_created', 'doctor', 'success')`, [auditId, organizationId, randomUUID()]);

    await expect(db.query('UPDATE patient_assignment_history SET reason = $2 WHERE id = $1', [historyId, 'Changed']))
      .rejects.toMatchObject({ driverError: { code: '55000' } });
    await expect(db.query('DELETE FROM patient_assignment_history WHERE id = $1', [historyId]))
      .rejects.toMatchObject({ driverError: { code: '55000' } });
    await expect(db.query('UPDATE organization_audit_logs SET reason = $2 WHERE id = $1', [auditId, 'Changed']))
      .rejects.toMatchObject({ driverError: { code: '55000' } });
    await expect(db.query('DELETE FROM organization_audit_logs WHERE id = $1', [auditId]))
      .rejects.toMatchObject({ driverError: { code: '55000' } });
    expect((await db.query('SELECT id FROM patient_assignment_history WHERE id = $1', [historyId])).length).toBe(1);
    expect((await db.query('SELECT id FROM organization_audit_logs WHERE id = $1', [auditId])).length).toBe(1);
  });

  it('keeps historical rows after deleting the referenced patient, doctors, actor, and organization', async () => {
    const organizationId = randomUUID();
    const doctorId = randomUUID();
    const patientId = randomUUID();
    const actorId = randomUUID();
    await db.getRepository(Organization).save({ id: organizationId, name: 'Retention fixture', code: organizationId.slice(0, 12) } as Organization);
    for (const [id, role] of [[doctorId, 'doctor'], [patientId, 'patient'], [actorId, 'admin']] as const) {
      await db.getRepository(User).save({
        id, organizationId: null, email: `${id}@retention.test.invalid`, passwordHash: null,
        name: role, phone: null, googleId: null, role,
      } as User);
    }
    await db.getRepository(DoctorProfile).save({ userId: doctorId, referralCode: `R${doctorId.replaceAll('-', '').slice(0, 5).toUpperCase()}` } as DoctorProfile);
    await db.getRepository(PatientProfile).save({ userId: patientId, doctorId, organizationId, origin: 'self_signup' } as PatientProfile);

    const operationId = await seedOperation(organizationId, actorId);
    await db.getRepository(PatientAssignmentHistory).save({
      patientId, organizationId, previousDoctorId: doctorId, newDoctorId: null, actorId,
      operationId, operationType: 'individual_reassignment', reason: 'Retention fixture',
    } as PatientAssignmentHistory);
    const audit = await db.getRepository(OrganizationAuditLog).save({
      organizationId, actorId, action: 'patient_reassigned', targetEntityType: 'patient',
      targetEntityId: patientId, outcome: 'success', reason: 'Retention fixture', operationId, metadata: null,
    } as OrganizationAuditLog);
    await db.getRepository(EmergencyReassignmentObligation).save({
      organizationId, suspendedDoctorId: doctorId, affectedPatientId: patientId,
      initiatingActorId: actorId, emergencyOperationId: randomUUID(), status: 'outstanding',
      completedAt: null, completedByActorId: null, reassignmentHistoryId: null,
    } as EmergencyReassignmentObligation);

    await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[patientId, doctorId, actorId]]);
    await db.query('DELETE FROM organizations WHERE id = $1', [organizationId]);
    expect(await db.getRepository(PatientAssignmentHistory).count({ where: { patientId, organizationId, actorId } })).toBe(1);
    expect(await db.getRepository(OrganizationAuditLog).count({ where: { id: audit.id, organizationId, actorId } })).toBe(1);
    expect(await db.getRepository(EmergencyReassignmentObligation).count({ where: { organizationId, affectedPatientId: patientId } })).toBe(1);
  });

  it('runs the migration up and down in an isolated PostgreSQL schema', async () => {
    const queryRunner = db.createQueryRunner();
    const schema = `phase4b1_${randomUUID().replaceAll('-', '')}`;
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      await queryRunner.query(`CREATE SCHEMA ${schema}`);
      await queryRunner.query(`SET LOCAL search_path TO ${schema}, public`);
      const migration = new AddHistoricalAssignmentAuditAndEmergencyObligations1802000000000();
      await migration.up(queryRunner);
      const compositeMigration = new AssociateEmergencyObligationsWithMatchingAssignmentHistory1803000000000();
      await compositeMigration.up(queryRunner);
      const contractMigration = new CorrectPatientAssignmentHistoryContract1804000000000();
      await contractMigration.up(queryRunner);
      const compositeForeignKey = await queryRunner.query(`SELECT conname FROM pg_constraint
        WHERE conrelid = 'emergency_reassignment_obligations'::regclass
          AND conname = 'fk_emergency_reassignment_obligation_assignment_history'`);
      expect(compositeForeignKey).toHaveLength(1);
      const created = await queryRunner.query('SELECT table_name FROM information_schema.tables WHERE table_schema = $1', [schema]);
      expect(created.map((row: { table_name: string }) => row.table_name).sort()).toEqual([
        'emergency_reassignment_obligations', 'organization_audit_logs', 'patient_assignment_history',
      ]);
      await contractMigration.down(queryRunner);
      await compositeMigration.down(queryRunner);
      await migration.down(queryRunner);
      const remaining = await queryRunner.query('SELECT table_name FROM information_schema.tables WHERE table_schema = $1', [schema]);
      expect(remaining).toEqual([]);
      await queryRunner.rollbackTransaction();
    } catch (error) {
      if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  });
});
