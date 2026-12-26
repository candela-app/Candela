import { MigrationInterface, QueryRunner } from 'typeorm';

const TABLES = [
  'record_entry_changes',
  'record_entries',
  'patient_record_folders',
  'patient_record_conditions',
  'record_sheets',
  'record_folders',
  'record_conditions',
];

/**
 * Results hospitals measure on their own equipment. Additive only.
 * Organisation and doctor ids are kept without foreign keys, like membership
 * history, so deleting either never erases a patient's results.
 */
export class AddDeviceRecords1810000000000 implements MigrationInterface {
  name = 'AddDeviceRecords1810000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE record_conditions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL,
        name varchar(80) NOT NULL,
        archived_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_record_conditions_org_name
      ON record_conditions (organization_id, lower(name)) WHERE archived_at IS NULL
    `);
    await queryRunner.query(`
      CREATE TABLE record_folders (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL,
        parent_id uuid REFERENCES record_folders(id) ON DELETE RESTRICT,
        name varchar(80) NOT NULL,
        for_everyone boolean NOT NULL DEFAULT false,
        condition_ids jsonb NOT NULL DEFAULT '[]',
        archived_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_record_folders_parent CHECK (parent_id IS NULL OR parent_id <> id)
      )
    `);
    await queryRunner.query('CREATE INDEX idx_record_folders_org ON record_folders (organization_id)');
    await queryRunner.query(`
      CREATE TABLE record_sheets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL,
        folder_id uuid NOT NULL REFERENCES record_folders(id) ON DELETE RESTRICT,
        owner_doctor_id uuid,
        name varchar(80) NOT NULL,
        description varchar(500),
        definition jsonb NOT NULL,
        visible_to_patient boolean NOT NULL DEFAULT false,
        version integer NOT NULL DEFAULT 1,
        archived_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX idx_record_sheets_org ON record_sheets (organization_id, owner_doctor_id)');
    await queryRunner.query(`
      CREATE TABLE patient_record_conditions (
        patient_id uuid NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE,
        condition_id uuid NOT NULL REFERENCES record_conditions(id) ON DELETE RESTRICT,
        started_on date,
        PRIMARY KEY (patient_id, condition_id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE patient_record_folders (
        patient_id uuid NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE,
        folder_id uuid NOT NULL REFERENCES record_folders(id) ON DELETE RESTRICT,
        PRIMARY KEY (patient_id, folder_id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE record_entries (
        id uuid PRIMARY KEY,
        organization_id uuid NOT NULL,
        patient_id uuid NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE,
        sheet_id uuid NOT NULL REFERENCES record_sheets(id) ON DELETE RESTRICT,
        entered_by_id uuid NOT NULL,
        tested_on date NOT NULL,
        tested_time varchar(5),
        date_approximate boolean NOT NULL DEFAULT false,
        status varchar(16) NOT NULL,
        status_reason varchar(200),
        "values" jsonb NOT NULL,
        fields jsonb NOT NULL,
        notes varchar(2000),
        corrected boolean NOT NULL DEFAULT false,
        removed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_record_entries_status CHECK (status IN ('completed', 'incomplete', 'missed'))
      )
    `);
    await queryRunner.query(
      'CREATE INDEX idx_record_entries_patient_sheet ON record_entries (patient_id, sheet_id, tested_on)',
    );
    await queryRunner.query(`
      CREATE TABLE record_entry_changes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        entry_id uuid NOT NULL REFERENCES record_entries(id) ON DELETE CASCADE,
        changed_by_id uuid NOT NULL,
        action varchar(16) NOT NULL,
        previous jsonb NOT NULL,
        changed_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_record_entry_changes_action CHECK (action IN ('corrected', 'removed'))
      )
    `);
    await queryRunner.query('CREATE INDEX idx_record_entry_changes_entry ON record_entry_changes (entry_id, changed_at)');
    // Only the backend (table owner) reads these. No policies: every other database role is refused.
    for (const table of TABLES) await queryRunner.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) await queryRunner.query(`DROP TABLE IF EXISTS ${table}`);
  }
}
