import { MigrationInterface, QueryRunner } from 'typeorm';

/** Existing patients keep the usual number of games a day. */
export class AddGamesPerDay1814000000000 implements MigrationInterface {
  name = 'AddGamesPerDay1814000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE patients ADD COLUMN games_per_day smallint CHECK (games_per_day BETWEEN 1 AND 10)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE patients DROP COLUMN games_per_day');
  }
}
