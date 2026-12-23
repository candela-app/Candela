import { MigrationInterface, QueryRunner } from 'typeorm';

/** Dedicated, append-only platform audit foundation for global operations. */
export class AddPlatformAuditLogs1805000000000 implements MigrationInterface {
  name = 'AddPlatformAuditLogs1805000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE platform_audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        action varchar(64) NOT NULL,
        actor_id uuid NOT NULL,
        target_entity_type varchar(32) NOT NULL,
        target_entity_id uuid NOT NULL,
        organization_id uuid NULL,
        outcome varchar(16) NOT NULL,
        operation_id uuid NULL REFERENCES admin_operations(id) ON DELETE RESTRICT,
        metadata jsonb NULL,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_platform_audit_action CHECK (action IN ('global_doctor_deleted')),
        CONSTRAINT chk_platform_audit_target_type CHECK (target_entity_type IN ('doctor')),
        CONSTRAINT chk_platform_audit_outcome CHECK (outcome IN ('success')),
        CONSTRAINT chk_platform_audit_metadata CHECK (
          metadata IS NULL OR (
            jsonb_typeof(metadata) = 'object'
            AND metadata - ARRAY['affected_patient_count']::text[] = '{}'::jsonb
            AND (
              NOT (metadata ? 'affected_patient_count') OR (
                jsonb_typeof(metadata->'affected_patient_count') = 'number'
                AND (metadata->>'affected_patient_count') ~ '^(0|[1-9][0-9]*)$'
              )
            )
          )
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_platform_audit_actor_created
        ON platform_audit_logs (actor_id, created_at)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_platform_audit_target_created
        ON platform_audit_logs (target_entity_type, target_entity_id, created_at)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_platform_audit_operation
        ON platform_audit_logs (operation_id)
    `);
    await queryRunner.query(`
      CREATE TRIGGER trg_platform_audit_logs_immutable
      BEFORE UPDATE OR DELETE ON platform_audit_logs
      FOR EACH ROW EXECUTE FUNCTION candela_reject_immutable_record_mutation()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Rolling back drops platform audit records; production rollback requires a retention decision.
    await queryRunner.query('DROP TRIGGER IF EXISTS trg_platform_audit_logs_immutable ON platform_audit_logs');
    await queryRunner.query('DROP INDEX IF EXISTS idx_platform_audit_operation');
    await queryRunner.query('DROP INDEX IF EXISTS idx_platform_audit_target_created');
    await queryRunner.query('DROP INDEX IF EXISTS idx_platform_audit_actor_created');
    await queryRunner.query('DROP TABLE IF EXISTS platform_audit_logs');
  }
}
