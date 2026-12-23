import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Correct assignment-event identity and organization context without rewriting
 * existing rows. Rollback refuses to discard nullable IDs, new operation types,
 * organization-transition values, or initial-assignment audit events.
 */
export class CorrectPatientAssignmentHistoryContract1804000000000 implements MigrationInterface {
  name = 'CorrectPatientAssignmentHistoryContract1804000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE patient_assignment_history
        ALTER COLUMN operation_id DROP NOT NULL,
        ALTER COLUMN organization_id DROP NOT NULL,
        ADD COLUMN previous_organization_id uuid NULL,
        ADD COLUMN new_organization_id uuid NULL
    `);
    await queryRunner.query(`
      ALTER TABLE patient_assignment_history
        DROP CONSTRAINT chk_patient_assignment_history_operation_type,
        ADD CONSTRAINT chk_patient_assignment_history_operation_type
          CHECK (operation_type IN ('initial_assignment', 'individual_reassignment', 'bulk_reassignment', 'bulk_unassignment'))
    `);
    await queryRunner.query(`
      ALTER TABLE organization_audit_logs
        DROP CONSTRAINT chk_organization_audit_action,
        ADD CONSTRAINT chk_organization_audit_action CHECK (action IN (
          'doctor_membership_created', 'doctor_membership_suspended', 'doctor_membership_ended',
          'doctor_membership_reactivated', 'patient_initially_assigned', 'patient_reassigned',
          'patient_bulk_reassigned', 'docid_request_cancelled_by_reassignment',
          'doctor_emergency_suspended', 'blocked_membership_change', 'blocked_patient_reassignment',
          'blocked_emergency_suspension', 'blocked_docid_request_cancellation'
        ))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM patient_assignment_history
           WHERE operation_id IS NULL OR organization_id IS NULL
              OR previous_organization_id IS NOT NULL OR new_organization_id IS NOT NULL
              OR operation_type IN ('initial_assignment', 'bulk_unassignment')
        ) THEN
          RAISE EXCEPTION 'Cannot revert assignment history contract: rows use nullable IDs, organization transition fields, or new operation types';
        END IF;
        IF EXISTS (SELECT 1 FROM organization_audit_logs WHERE action = 'patient_initially_assigned') THEN
          RAISE EXCEPTION 'Cannot revert assignment history contract: initial-assignment audit rows exist';
        END IF;
      END;
      $$
    `);
    await queryRunner.query(`
      ALTER TABLE organization_audit_logs
        DROP CONSTRAINT chk_organization_audit_action,
        ADD CONSTRAINT chk_organization_audit_action CHECK (action IN (
          'doctor_membership_created', 'doctor_membership_suspended', 'doctor_membership_ended',
          'doctor_membership_reactivated', 'patient_reassigned', 'patient_bulk_reassigned',
          'docid_request_cancelled_by_reassignment', 'doctor_emergency_suspended',
          'blocked_membership_change', 'blocked_patient_reassignment',
          'blocked_emergency_suspension', 'blocked_docid_request_cancellation'
        ))
    `);
    await queryRunner.query(`
      ALTER TABLE patient_assignment_history
        DROP CONSTRAINT chk_patient_assignment_history_operation_type,
        ADD CONSTRAINT chk_patient_assignment_history_operation_type
          CHECK (operation_type IN ('individual_reassignment', 'bulk_reassignment')),
        ALTER COLUMN operation_id SET NOT NULL,
        ALTER COLUMN organization_id SET NOT NULL,
        DROP COLUMN new_organization_id,
        DROP COLUMN previous_organization_id
    `);
  }
}
