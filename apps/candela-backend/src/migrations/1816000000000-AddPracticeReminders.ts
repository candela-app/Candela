import { MigrationInterface, QueryRunner } from 'typeorm';

/** Reminders start switched off for everyone. */
export class AddPracticeReminders1816000000000 implements MigrationInterface {
  name = 'AddPracticeReminders1816000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE patients
      ADD COLUMN reminders_on_at timestamptz,
      ADD COLUMN reminder_time_zone varchar(64),
      ADD COLUMN reminder_sent_at timestamptz`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE patients
      DROP COLUMN reminders_on_at, DROP COLUMN reminder_time_zone, DROP COLUMN reminder_sent_at`);
  }
}
