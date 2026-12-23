import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type AdminOperationStatus = 'in_progress' | 'completed';

/**
 * Durable idempotency result for future organization-scoped admin operations.
 * `in_progress` exists only inside the transaction creating the operation and
 * is changed to `completed` before that transaction can commit.
 */
@Entity('admin_operations')
@Index('uq_admin_operations_org_type_key', ['organizationId', 'operationType', 'idempotencyKey'], { unique: true })
@Index('idx_admin_operations_actor_created', ['actorId', 'createdAt'])
export class AdminOperation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @Column({ name: 'operation_type', type: 'varchar', length: 64 })
  operationType: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 128 })
  idempotencyKey: string;

  @Column({ name: 'payload_hash', type: 'varchar', length: 64 })
  payloadHash: string;

  @Column({ type: 'varchar', length: 16 })
  status: AdminOperationStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @Column({ name: 'result_json', type: 'jsonb', nullable: true })
  resultJson: unknown;
}
