import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Keep DocID request UUID references as historical scalar values when doctor,
 * recipient-user, or target-organization rows are deleted. Patient cascades are
 * deliberately retained. Rollback restores the original FKs only when every
 * referenced row still exists; it never rewrites or removes request records.
 */
export class PreserveDocIdRequestHistory1806000000000 implements MigrationInterface {
  name = 'PreserveDocIdRequestHistory1806000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE docid_requests
        DROP CONSTRAINT IF EXISTS docid_requests_from_doctor_id_fkey,
        DROP CONSTRAINT IF EXISTS docid_requests_to_doctor_id_fkey,
        DROP CONSTRAINT IF EXISTS docid_requests_recipient_user_id_fkey,
        DROP CONSTRAINT IF EXISTS docid_requests_target_organization_id_fkey
    `);
    await queryRunner.query(`
      ALTER TABLE patient_docid_history
        DROP CONSTRAINT IF EXISTS patient_docid_history_doctor_id_fkey,
        DROP CONSTRAINT IF EXISTS patient_docid_history_organization_id_fkey
    `);

    await queryRunner.query(`
      ALTER TABLE docid_requests
        ADD COLUMN resolution_reason varchar(32) NULL,
        ADD CONSTRAINT chk_docid_requests_resolution_reason
          CHECK (resolution_reason IS NULL OR resolution_reason IN (
            'doctor_rejected', 'patient_rejected', 'patient_cancelled',
            'expired', 'superseded', 'global_doctor_deletion'
          )),
        ADD CONSTRAINT chk_docid_requests_resolution_status
          CHECK (resolution_reason IS NULL OR status = 'rejected')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [orphans] = await queryRunner.query(`
      SELECT
        COUNT(*) FILTER (WHERE r.from_doctor_id IS NOT NULL AND fd.user_id IS NULL) AS missing_source_doctors,
        COUNT(*) FILTER (WHERE td.user_id IS NULL) AS missing_target_doctors,
        COUNT(*) FILTER (WHERE recipient.id IS NULL) AS missing_recipient_users,
        COUNT(*) FILTER (WHERE r.target_organization_id IS NOT NULL AND org.id IS NULL) AS missing_target_organizations,
        (SELECT COUNT(*) FROM patient_docid_history h LEFT JOIN doctors d ON d.user_id = h.doctor_id
          WHERE h.doctor_id IS NOT NULL AND d.user_id IS NULL) AS missing_history_doctors,
        (SELECT COUNT(*) FROM patient_docid_history h LEFT JOIN organizations o ON o.id = h.organization_id
          WHERE h.organization_id IS NOT NULL AND o.id IS NULL) AS missing_history_organizations
      FROM docid_requests r
      LEFT JOIN doctors fd ON fd.user_id = r.from_doctor_id
      LEFT JOIN doctors td ON td.user_id = r.to_doctor_id
      LEFT JOIN users recipient ON recipient.id = r.recipient_user_id
      LEFT JOIN organizations org ON org.id = r.target_organization_id
    `);

    const missing = Object.entries(orphans as Record<string, string>)
      .filter(([, count]) => Number(count) > 0)
      .map(([name, count]) => `${name}=${count}`);
    if (missing.length) {
      throw new Error(
        `Cannot roll back DocID historical-integrity migration: referenced rows were deleted (${missing.join(', ')}). Restore the missing rows or restore a pre-migration backup before retrying; no request data was changed.`,
      );
    }

    await queryRunner.query(`
      ALTER TABLE docid_requests
        ADD CONSTRAINT docid_requests_from_doctor_id_fkey
          FOREIGN KEY (from_doctor_id) REFERENCES doctors(user_id) ON DELETE SET NULL,
        ADD CONSTRAINT docid_requests_to_doctor_id_fkey
          FOREIGN KEY (to_doctor_id) REFERENCES doctors(user_id) ON DELETE CASCADE,
        ADD CONSTRAINT docid_requests_recipient_user_id_fkey
          FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE,
        ADD CONSTRAINT docid_requests_target_organization_id_fkey
          FOREIGN KEY (target_organization_id) REFERENCES organizations(id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE patient_docid_history
        ADD CONSTRAINT patient_docid_history_doctor_id_fkey
          FOREIGN KEY (doctor_id) REFERENCES doctors(user_id) ON DELETE SET NULL,
        ADD CONSTRAINT patient_docid_history_organization_id_fkey
          FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE docid_requests
        DROP CONSTRAINT chk_docid_requests_resolution_status,
        DROP CONSTRAINT chk_docid_requests_resolution_reason,
        DROP COLUMN resolution_reason
    `);
  }
}
