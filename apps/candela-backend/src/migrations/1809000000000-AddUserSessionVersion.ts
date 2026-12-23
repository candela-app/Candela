import { MigrationInterface, QueryRunner } from 'typeorm';

/** Lets a password change invalidate access tokens that were issued before it. */
export class AddUserSessionVersion1809000000000 implements MigrationInterface {
  name = 'AddUserSessionVersion1809000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE users ADD COLUMN session_version integer NOT NULL DEFAULT 0');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE users DROP COLUMN session_version');
  }
}
