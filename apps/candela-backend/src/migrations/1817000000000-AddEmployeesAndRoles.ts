import { MigrationInterface, QueryRunner } from 'typeorm';

/** Adds two tables and one column. Existing accounts are not changed. */
export class AddEmployeesAndRoles1817000000000 implements MigrationInterface {
  name = 'AddEmployeesAndRoles1817000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE staff_roles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(60) NOT NULL,
        permissions jsonb NOT NULL DEFAULT '{}',
        show_contact boolean NOT NULL DEFAULT false,
        open_test_app boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX uq_staff_roles_name ON staff_roles (lower(name))');
    await queryRunner.query(`
      CREATE TABLE employees (
        user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        role_id uuid REFERENCES staff_roles(id) ON DELETE RESTRICT,
        inactive_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX idx_employees_role ON employees (role_id)');
    await queryRunner.query(`
      INSERT INTO staff_roles (name, permissions, show_contact, open_test_app) VALUES
        ('Support', '{"patients": "manage"}', true, false),
        ('Tester', '{}', false, true)
    `);
    await queryRunner.query('ALTER TABLE patient_follow_ups ADD COLUMN call_back_by uuid');
    await queryRunner.query(`UPDATE patient_follow_ups SET call_back_by = actor_id WHERE outcome = 'call_back'`);
    // Only the backend reads these tables. Without this, Supabase would expose them through its public API.
    await queryRunner.query('ALTER TABLE staff_roles ENABLE ROW LEVEL SECURITY');
    await queryRunner.query('ALTER TABLE employees ENABLE ROW LEVEL SECURITY');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE patient_follow_ups DROP COLUMN call_back_by');
    await queryRunner.query('DROP TABLE employees');
    await queryRunner.query('DROP TABLE staff_roles');
  }
}
