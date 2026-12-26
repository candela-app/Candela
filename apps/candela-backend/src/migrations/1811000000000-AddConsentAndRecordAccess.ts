import { MigrationInterface, QueryRunner } from 'typeorm';

/** Adds two new tables. Existing tables and rows are not changed. */
export class AddConsentAndRecordAccess1811000000000 implements MigrationInterface {
  name = 'AddConsentAndRecordAccess1811000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE user_consents (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        version varchar(32) NOT NULL,
        given_by varchar(16) NOT NULL,
        guardian_name varchar(255),
        guardian_relationship varchar(32),
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_user_consents_given_by CHECK (given_by IN ('self', 'guardian', 'staff')),
        CONSTRAINT chk_user_consents_guardian CHECK (
          (given_by = 'guardian') = (guardian_name IS NOT NULL AND guardian_relationship IS NOT NULL)
        )
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX uq_user_consents_user_version ON user_consents (user_id, version)');
    await queryRunner.query(`
      CREATE TABLE record_access_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        actor_id uuid NOT NULL,
        patient_id uuid NOT NULL,
        area varchar(32) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_record_access_area CHECK (area IN ('profile', 'results', 'device_records'))
      )
    `);
    await queryRunner.query('CREATE INDEX idx_record_access_patient_created ON record_access_logs (patient_id, created_at)');
    await queryRunner.query('CREATE INDEX idx_record_access_actor_created ON record_access_logs (actor_id, created_at)');
    // Only the backend reads these tables. Without this, Supabase would expose them through its public API.
    for (const table of ['user_consents', 'record_access_logs']) {
      await queryRunner.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE record_access_logs');
    await queryRunner.query('DROP TABLE user_consents');
  }
}
