import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Database foundation for immutable assignment history, organization audit,
 * and mutable emergency reassignment obligations. No existing table or row is
 * changed or backfilled. Rolling this migration down drops these new tables;
 * take the required operational backup and confirm retention approval first.
 * Table triggers protect against ordinary SQL writes, but a privileged database
 * owner can disable/drop triggers or otherwise bypass this protection.
 */
export class AddHistoricalAssignmentAuditAndEmergencyObligations1802000000000 implements MigrationInterface {
  name = 'AddHistoricalAssignmentAuditAndEmergencyObligations1802000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE patient_assignment_history (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        patient_id uuid NOT NULL,
        organization_id uuid NOT NULL,
        previous_doctor_id uuid NULL,
        new_doctor_id uuid NULL,
        actor_id uuid NOT NULL,
        operation_id uuid NOT NULL REFERENCES admin_operations(id) ON DELETE RESTRICT,
        operation_type varchar(32) NOT NULL,
        reason text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_patient_assignment_history_operation_type
          CHECK (operation_type IN ('individual_reassignment', 'bulk_reassignment')),
        CONSTRAINT chk_patient_assignment_history_reason
          CHECK (length(btrim(reason)) > 0),
        CONSTRAINT uq_patient_assignment_history_operation_patient
          UNIQUE (operation_id, patient_id)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_patient_assignment_history_org_patient_created
        ON patient_assignment_history (organization_id, patient_id, created_at)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_patient_assignment_history_operation
        ON patient_assignment_history (operation_id)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_patient_assignment_history_actor_created
        ON patient_assignment_history (actor_id, created_at)
    `);

    await queryRunner.query(`
      CREATE TABLE organization_audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL,
        actor_id uuid NOT NULL,
        action varchar(64) NOT NULL,
        target_entity_type varchar(32) NOT NULL,
        target_entity_id uuid NULL,
        outcome varchar(16) NOT NULL,
        reason text NULL,
        operation_id uuid NULL REFERENCES admin_operations(id) ON DELETE RESTRICT,
        metadata jsonb NULL,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_organization_audit_action CHECK (action IN (
          'doctor_membership_created', 'doctor_membership_suspended', 'doctor_membership_ended',
          'doctor_membership_reactivated', 'patient_reassigned', 'patient_bulk_reassigned',
          'docid_request_cancelled_by_reassignment', 'doctor_emergency_suspended',
          'blocked_membership_change', 'blocked_patient_reassignment',
          'blocked_emergency_suspension', 'blocked_docid_request_cancellation'
        )),
        CONSTRAINT chk_organization_audit_target_type
          CHECK (target_entity_type IN ('doctor', 'membership', 'patient', 'docid_request', 'operation')),
        CONSTRAINT chk_organization_audit_outcome CHECK (outcome IN ('success', 'blocked')),
        CONSTRAINT chk_organization_audit_blocked_outcome CHECK (
          (action LIKE 'blocked_%' AND outcome = 'blocked') OR
          (action NOT LIKE 'blocked_%' AND outcome = 'success')
        ),
        CONSTRAINT chk_organization_audit_metadata CHECK (
          metadata IS NULL OR (
            jsonb_typeof(metadata) = 'object'
            AND metadata - ARRAY['previous_doctor_id', 'new_doctor_id']::text[] = '{}'::jsonb
            AND (
              NOT (metadata ? 'previous_doctor_id') OR metadata->'previous_doctor_id' = 'null'::jsonb OR
              (jsonb_typeof(metadata->'previous_doctor_id') = 'string' AND
                (metadata->>'previous_doctor_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
            )
            AND (
              NOT (metadata ? 'new_doctor_id') OR metadata->'new_doctor_id' = 'null'::jsonb OR
              (jsonb_typeof(metadata->'new_doctor_id') = 'string' AND
                (metadata->>'new_doctor_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
            )
          )
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_organization_audit_org_created
        ON organization_audit_logs (organization_id, created_at)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_organization_audit_target_created
        ON organization_audit_logs (organization_id, target_entity_type, target_entity_id, created_at)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_organization_audit_actor_created
        ON organization_audit_logs (actor_id, created_at)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_organization_audit_operation
        ON organization_audit_logs (operation_id)
    `);

    await queryRunner.query(`
      CREATE TABLE emergency_reassignment_obligations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL,
        suspended_doctor_id uuid NOT NULL,
        affected_patient_id uuid NOT NULL,
        initiating_actor_id uuid NOT NULL,
        emergency_operation_id uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        status varchar(16) NOT NULL DEFAULT 'outstanding',
        completed_at timestamptz NULL,
        completed_by_actor_id uuid NULL,
        reassignment_history_id uuid NULL REFERENCES patient_assignment_history(id) ON DELETE RESTRICT,
        CONSTRAINT chk_emergency_reassignment_obligation_status
          CHECK (status IN ('outstanding', 'completed')),
        CONSTRAINT chk_emergency_reassignment_obligation_completion CHECK (
          (status = 'outstanding' AND completed_at IS NULL AND completed_by_actor_id IS NULL AND reassignment_history_id IS NULL) OR
          (status = 'completed' AND completed_at IS NOT NULL AND completed_by_actor_id IS NOT NULL AND reassignment_history_id IS NOT NULL)
        ),
        CONSTRAINT uq_emergency_reassignment_obligation_operation_patient
          UNIQUE (emergency_operation_id, affected_patient_id)
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_emergency_reassignment_obligation_history
        ON emergency_reassignment_obligations (reassignment_history_id)
        WHERE reassignment_history_id IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX idx_emergency_reassignment_obligation_org_status_created
        ON emergency_reassignment_obligations (organization_id, status, created_at)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_emergency_reassignment_obligation_doctor_created
        ON emergency_reassignment_obligations (suspended_doctor_id, created_at)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_emergency_reassignment_obligation_patient
        ON emergency_reassignment_obligations (affected_patient_id)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_emergency_reassignment_obligation_operation
        ON emergency_reassignment_obligations (emergency_operation_id)
    `);

    await queryRunner.query(`
      CREATE FUNCTION candela_reject_immutable_record_mutation() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'Rows in % are immutable', TG_TABLE_NAME USING ERRCODE = '55000';
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER trg_patient_assignment_history_immutable
      BEFORE UPDATE OR DELETE ON patient_assignment_history
      FOR EACH ROW EXECUTE FUNCTION candela_reject_immutable_record_mutation()
    `);
    await queryRunner.query(`
      CREATE TRIGGER trg_organization_audit_logs_immutable
      BEFORE UPDATE OR DELETE ON organization_audit_logs
      FOR EACH ROW EXECUTE FUNCTION candela_reject_immutable_record_mutation()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // This down migration removes records created in these new tables. It does
    // not restore them; production rollback requires an approved backup/retention plan.
    await queryRunner.query('DROP TRIGGER IF EXISTS trg_organization_audit_logs_immutable ON organization_audit_logs');
    await queryRunner.query('DROP TRIGGER IF EXISTS trg_patient_assignment_history_immutable ON patient_assignment_history');
    await queryRunner.query('DROP FUNCTION IF EXISTS candela_reject_immutable_record_mutation()');
    await queryRunner.query('DROP TABLE IF EXISTS emergency_reassignment_obligations');
    await queryRunner.query('DROP TABLE IF EXISTS organization_audit_logs');
    await queryRunner.query('DROP TABLE IF EXISTS patient_assignment_history');
  }
}
