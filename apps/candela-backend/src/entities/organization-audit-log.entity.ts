import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type OrganizationAuditAction =
  | 'doctor_membership_created'
  | 'doctor_membership_suspended'
  | 'doctor_membership_ended'
  | 'doctor_membership_reactivated'
  | 'patient_reassigned'
  | 'patient_initially_assigned'
  | 'patient_bulk_reassigned'
  | 'docid_request_cancelled_by_reassignment'
  | 'doctor_emergency_suspended'
  | 'blocked_membership_change'
  | 'blocked_patient_reassignment'
  | 'blocked_emergency_suspension'
  | 'blocked_docid_request_cancellation'
  | 'admin_added'
  | 'admin_removed';

export type OrganizationAuditTargetType = 'doctor' | 'membership' | 'patient' | 'docid_request' | 'operation' | 'admin';
export type OrganizationAuditOutcome = 'success' | 'blocked';

@Entity('organization_audit_logs')
@Index('idx_organization_audit_org_created', ['organizationId', 'createdAt'])
@Index('idx_organization_audit_target_created', ['organizationId', 'targetEntityType', 'targetEntityId', 'createdAt'])
@Index('idx_organization_audit_actor_created', ['actorId', 'createdAt'])
@Index('idx_organization_audit_operation', ['operationId'])
@Check(
  'chk_organization_audit_action',
  `"action" IN ('doctor_membership_created', 'doctor_membership_suspended', 'doctor_membership_ended', 'doctor_membership_reactivated', 'patient_initially_assigned', 'patient_reassigned', 'patient_bulk_reassigned', 'docid_request_cancelled_by_reassignment', 'doctor_emergency_suspended', 'blocked_membership_change', 'blocked_patient_reassignment', 'blocked_emergency_suspension', 'blocked_docid_request_cancellation', 'admin_added', 'admin_removed')`,
)
@Check(
  'chk_organization_audit_target_type',
  `"target_entity_type" IN ('doctor', 'membership', 'patient', 'docid_request', 'operation', 'admin')`,
)
@Check('chk_organization_audit_outcome', `"outcome" IN ('success', 'blocked')`)
@Check(
  'chk_organization_audit_blocked_outcome',
  `(("action" LIKE 'blocked_%' AND "outcome" = 'blocked') OR ("action" NOT LIKE 'blocked_%' AND "outcome" = 'success'))`,
)
@Check(
  'chk_organization_audit_metadata',
  `"metadata" IS NULL OR (
    jsonb_typeof("metadata") = 'object'
    AND "metadata" - ARRAY['previous_doctor_id', 'new_doctor_id']::text[] = '{}'::jsonb
    AND (NOT ("metadata" ? 'previous_doctor_id') OR "metadata"->'previous_doctor_id' = 'null'::jsonb OR (jsonb_typeof("metadata"->'previous_doctor_id') = 'string' AND ("metadata"->>'previous_doctor_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
    AND (NOT ("metadata" ? 'new_doctor_id') OR "metadata"->'new_doctor_id' = 'null'::jsonb OR (jsonb_typeof("metadata"->'new_doctor_id') = 'string' AND ("metadata"->>'new_doctor_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
  )`,
)
export class OrganizationAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Organization and actor IDs stay scalar so their deletion cannot erase audit history. */
  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @Column({ type: 'varchar', length: 64 })
  action: OrganizationAuditAction;

  @Column({ name: 'target_entity_type', type: 'varchar', length: 32 })
  targetEntityType: OrganizationAuditTargetType;

  @Column({ name: 'target_entity_id', type: 'uuid', nullable: true })
  targetEntityId: string | null;

  @Column({ type: 'varchar', length: 16 })
  outcome: OrganizationAuditOutcome;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ name: 'operation_id', type: 'uuid', nullable: true })
  operationId: string | null;

  /** Only previous_doctor_id and new_doctor_id UUID strings or JSON null are accepted. */
  @Column({ type: 'jsonb', nullable: true })
  metadata: { previous_doctor_id?: string | null; new_doctor_id?: string | null } | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
