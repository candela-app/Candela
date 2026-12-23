import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type PlatformAuditAction = 'global_doctor_deleted';
export type PlatformAuditTargetEntityType = 'doctor';
export type PlatformAuditOutcome = 'success';

@Entity('platform_audit_logs')
@Index('idx_platform_audit_actor_created', ['actorId', 'createdAt'])
@Index('idx_platform_audit_target_created', ['targetEntityType', 'targetEntityId', 'createdAt'])
@Index('idx_platform_audit_operation', ['operationId'])
@Check('chk_platform_audit_action', `"action" IN ('global_doctor_deleted')`)
@Check('chk_platform_audit_target_type', `"target_entity_type" IN ('doctor')`)
@Check('chk_platform_audit_outcome', `"outcome" IN ('success')`)
@Check(
  'chk_platform_audit_metadata',
  `"metadata" IS NULL OR (
    jsonb_typeof("metadata") = 'object'
    AND "metadata" - ARRAY['affected_patient_count']::text[] = '{}'::jsonb
    AND (NOT ("metadata" ? 'affected_patient_count') OR (
      jsonb_typeof("metadata"->'affected_patient_count') = 'number'
      AND ("metadata"->>'affected_patient_count') ~ '^(0|[1-9][0-9]*)$'
    ))
  )`,
)
export class PlatformAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 64 })
  action: PlatformAuditAction;

  /** Scalar identity fields intentionally have no user, doctor, or organization FKs. */
  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @Column({ name: 'target_entity_type', type: 'varchar', length: 32 })
  targetEntityType: PlatformAuditTargetEntityType;

  @Column({ name: 'target_entity_id', type: 'uuid' })
  targetEntityId: string;

  @Column({ name: 'organization_id', type: 'uuid', nullable: true })
  organizationId: string | null;

  @Column({ type: 'varchar', length: 16 })
  outcome: PlatformAuditOutcome;

  /** Optional genuine AdminOperation ID; the database RESTRICT FK protects its reference. */
  @Column({ name: 'operation_id', type: 'uuid', nullable: true })
  operationId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: { affected_patient_count?: number } | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
