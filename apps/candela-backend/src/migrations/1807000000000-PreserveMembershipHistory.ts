import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Keep doctor_id and organization_id on membership rows as non-null historical
 * UUIDs when the doctor profile or organization is deleted. No membership row is
 * modified. Rollback restores the original cascading FKs only when every
 * referenced row still exists; it never rewrites or removes membership history.
 */
export class PreserveMembershipHistory1807000000000 implements MigrationInterface {
  name = 'PreserveMembershipHistory1807000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE doctor_organization_memberships
        DROP CONSTRAINT IF EXISTS doctor_organization_memberships_doctor_id_fkey,
        DROP CONSTRAINT IF EXISTS doctor_organization_memberships_organization_id_fkey
    `);

    // A differently named FK would silently keep erasing history, so fail loudly.
    const remaining: Array<{ conname: string }> = await queryRunner.query(`
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'doctor_organization_memberships'::regclass AND contype = 'f'
    `);
    if (remaining.length) {
      throw new Error(
        `Membership history is still bound by unexpected foreign keys (${remaining.map((row) => row.conname).join(', ')}). Review them before retrying; no membership data was changed.`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [orphans] = await queryRunner.query(`
      SELECT
        COUNT(*) FILTER (WHERE d.user_id IS NULL) AS missing_doctors,
        COUNT(*) FILTER (WHERE o.id IS NULL) AS missing_organizations
      FROM doctor_organization_memberships m
      LEFT JOIN doctors d ON d.user_id = m.doctor_id
      LEFT JOIN organizations o ON o.id = m.organization_id
    `);
    const missing = Object.entries(orphans as Record<string, string>)
      .filter(([, count]) => Number(count) > 0)
      .map(([name, count]) => `${name}=${count}`);
    if (missing.length) {
      throw new Error(
        `Cannot roll back membership-history migration: referenced rows were deleted (${missing.join(', ')}). Restore the missing rows or restore a pre-migration backup before retrying; no membership data was changed.`,
      );
    }

    await queryRunner.query(`
      ALTER TABLE doctor_organization_memberships
        ADD CONSTRAINT doctor_organization_memberships_doctor_id_fkey
          FOREIGN KEY (doctor_id) REFERENCES doctors(user_id) ON DELETE CASCADE,
        ADD CONSTRAINT doctor_organization_memberships_organization_id_fkey
          FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
    `);
  }
}
