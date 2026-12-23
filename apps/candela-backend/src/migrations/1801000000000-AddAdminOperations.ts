import { MigrationInterface, QueryRunner } from 'typeorm';

/** Durable, organization-scoped idempotency results for future admin operations. */
export class AddAdminOperations1801000000000 implements MigrationInterface {
  name = 'AddAdminOperations1801000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE admin_operations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL,
        actor_id uuid NOT NULL,
        operation_type varchar(64) NOT NULL,
        idempotency_key varchar(128) NOT NULL,
        payload_hash varchar(64) NOT NULL,
        status varchar(16) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        completed_at timestamptz NULL,
        result_json jsonb NULL,
        CONSTRAINT chk_admin_operations_status CHECK (status IN ('in_progress', 'completed')),
        CONSTRAINT chk_admin_operations_completion CHECK (
          (status = 'in_progress' AND completed_at IS NULL AND result_json IS NULL) OR
          (status = 'completed' AND completed_at IS NOT NULL AND result_json IS NOT NULL)
        ),
        CONSTRAINT uq_admin_operations_org_type_key UNIQUE (organization_id, operation_type, idempotency_key)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_admin_operations_actor_created
        ON admin_operations (actor_id, created_at)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS idx_admin_operations_actor_created');
    await queryRunner.query('DROP TABLE IF EXISTS admin_operations');
  }
}
