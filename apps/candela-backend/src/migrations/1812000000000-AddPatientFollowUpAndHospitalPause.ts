import { MigrationInterface, QueryRunner } from 'typeorm';

/** Adds one table and two empty columns. Existing rows are not changed. */
export class AddPatientFollowUpAndHospitalPause1812000000000 implements MigrationInterface {
  name = 'AddPatientFollowUpAndHospitalPause1812000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE organizations ADD COLUMN paused_at timestamptz');
    await queryRunner.query('ALTER TABLE patients ADD COLUMN support_calls_off_at timestamptz');
    await queryRunner.query(`
      CREATE TABLE patient_follow_ups (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        patient_id uuid NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE,
        actor_id uuid NOT NULL,
        outcome varchar(32) NOT NULL,
        note varchar(500),
        call_back_on date,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_patient_follow_ups_outcome CHECK (
          outcome IN ('reached', 'no_answer', 'call_back', 'technical_problem', 'stopped', 'do_not_call')
        ),
        CONSTRAINT chk_patient_follow_ups_call_back CHECK ((outcome = 'call_back') = (call_back_on IS NOT NULL))
      )
    `);
    await queryRunner.query('CREATE INDEX idx_patient_follow_ups_patient_created ON patient_follow_ups (patient_id, created_at)');
    // Only the backend reads this table. Without this, Supabase would expose it through its public API.
    await queryRunner.query('ALTER TABLE patient_follow_ups ENABLE ROW LEVEL SECURITY');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE patient_follow_ups');
    await queryRunner.query('ALTER TABLE patients DROP COLUMN support_calls_off_at');
    await queryRunner.query('ALTER TABLE organizations DROP COLUMN paused_at');
  }
}
