import { MigrationInterface, QueryRunner } from 'typeorm';

/** Adds one empty table, so every game stays on. Routine audit entries may now leave out the reason. */
export class AddDisabledGames1813000000000 implements MigrationInterface {
  name = 'AddDisabledGames1813000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE disabled_games (
        module_id varchar(64) PRIMARY KEY,
        disabled_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    // Only the backend reads this table. Without this, Supabase would expose it through its public API.
    await queryRunner.query('ALTER TABLE disabled_games ENABLE ROW LEVEL SECURITY');
    await queryRunner.query('ALTER TABLE emergency_audit_logs ALTER COLUMN reason DROP NOT NULL');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE emergency_audit_logs SET reason = '' WHERE reason IS NULL`);
    await queryRunner.query('ALTER TABLE emergency_audit_logs ALTER COLUMN reason SET NOT NULL');
    await queryRunner.query('DROP TABLE disabled_games');
  }
}
