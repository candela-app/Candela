import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tie a completed emergency obligation to assignment history for the same
 * patient and organization. No rows are updated or rewritten. Existing rows
 * that do not satisfy the composite relationship cause this migration to fail
 * for explicit review. Down restores the prior single-column RESTRICT FK.
 */
export class AssociateEmergencyObligationsWithMatchingAssignmentHistory1803000000000 implements MigrationInterface {
  name = 'AssociateEmergencyObligationsWithMatchingAssignmentHistory1803000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE patient_assignment_history
        ADD CONSTRAINT uq_patient_assignment_history_id_patient_org
        UNIQUE (id, patient_id, organization_id)
    `);
    await queryRunner.query(`
      ALTER TABLE emergency_reassignment_obligations
        DROP CONSTRAINT IF EXISTS emergency_reassignment_obligations_reassignment_history_id_fkey
    `);
    await queryRunner.query(`
      ALTER TABLE emergency_reassignment_obligations
        ADD CONSTRAINT fk_emergency_reassignment_obligation_assignment_history
        FOREIGN KEY (reassignment_history_id, affected_patient_id, organization_id)
        REFERENCES patient_assignment_history (id, patient_id, organization_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE emergency_reassignment_obligations
        DROP CONSTRAINT IF EXISTS fk_emergency_reassignment_obligation_assignment_history
    `);
    await queryRunner.query(`
      ALTER TABLE emergency_reassignment_obligations
        ADD CONSTRAINT emergency_reassignment_obligations_reassignment_history_id_fkey
        FOREIGN KEY (reassignment_history_id)
        REFERENCES patient_assignment_history (id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
    `);
    await queryRunner.query(`
      ALTER TABLE patient_assignment_history
        DROP CONSTRAINT IF EXISTS uq_patient_assignment_history_id_patient_org
    `);
  }
}
