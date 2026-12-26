import { MigrationInterface, QueryRunner } from 'typeorm';

const ACTIONS = [
  'doctor_membership_created', 'doctor_membership_suspended', 'doctor_membership_ended', 'doctor_membership_reactivated',
  'patient_initially_assigned', 'patient_reassigned', 'patient_bulk_reassigned', 'docid_request_cancelled_by_reassignment',
  'doctor_emergency_suspended', 'blocked_membership_change', 'blocked_patient_reassignment', 'blocked_emergency_suspension',
  'blocked_docid_request_cancellation',
];
const TARGETS = ['doctor', 'membership', 'patient', 'docid_request', 'operation'];
const list = (values: string[]) => values.map((value) => `'${value}'`).join(', ');

/** Adding and removing hospital administrators is recorded. No existing row changes. */
export class AllowAdministratorsInHospitalLog1815000000000 implements MigrationInterface {
  name = 'AllowAdministratorsInHospitalLog1815000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.allow(queryRunner, [...ACTIONS, 'admin_added', 'admin_removed'], [...TARGETS, 'admin']);
  }

  /** Fails when administrators are already in the log, because log rows are never deleted. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.allow(queryRunner, ACTIONS, TARGETS);
  }

  private async allow(queryRunner: QueryRunner, actions: string[], targets: string[]): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE organization_audit_logs
        DROP CONSTRAINT chk_organization_audit_action,
        DROP CONSTRAINT chk_organization_audit_target_type,
        ADD CONSTRAINT chk_organization_audit_action CHECK (action IN (${list(actions)})),
        ADD CONSTRAINT chk_organization_audit_target_type CHECK (target_entity_type IN (${list(targets)}))
    `);
  }
}
