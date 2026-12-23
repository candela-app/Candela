import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { PatientAssignmentHistory } from './patient-assignment-history.entity';

export type EmergencyReassignmentObligationStatus = 'outstanding' | 'completed';

@Entity('emergency_reassignment_obligations')
@Index('uq_emergency_reassignment_obligation_operation_patient', ['emergencyOperationId', 'affectedPatientId'], { unique: true })
@Index('uq_emergency_reassignment_obligation_history', ['reassignmentHistoryId'], { unique: true, where: '"reassignment_history_id" IS NOT NULL' })
@Index('idx_emergency_reassignment_obligation_org_status_created', ['organizationId', 'status', 'createdAt'])
@Index('idx_emergency_reassignment_obligation_doctor_created', ['suspendedDoctorId', 'createdAt'])
@Index('idx_emergency_reassignment_obligation_patient', ['affectedPatientId'])
@Index('idx_emergency_reassignment_obligation_operation', ['emergencyOperationId'])
@Check('chk_emergency_reassignment_obligation_status', `"status" IN ('outstanding', 'completed')`)
@Check(
  'chk_emergency_reassignment_obligation_completion',
  `(("status" = 'outstanding' AND "completed_at" IS NULL AND "completed_by_actor_id" IS NULL AND "reassignment_history_id" IS NULL) OR ("status" = 'completed' AND "completed_at" IS NOT NULL AND "completed_by_actor_id" IS NOT NULL AND "reassignment_history_id" IS NOT NULL))`,
)
export class EmergencyReassignmentObligation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Organization, doctor, patient, actor, and emergency-operation IDs remain scalar for retention. */
  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @Column({ name: 'suspended_doctor_id', type: 'uuid' })
  suspendedDoctorId: string;

  @Column({ name: 'affected_patient_id', type: 'uuid' })
  affectedPatientId: string;

  @Column({ name: 'initiating_actor_id', type: 'uuid' })
  initiatingActorId: string;

  /** UUID of the emergency suspension operation/reference, independent of its current row owner. */
  @Column({ name: 'emergency_operation_id', type: 'uuid' })
  emergencyOperationId: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'varchar', length: 16, default: 'outstanding' })
  status: EmergencyReassignmentObligationStatus;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @Column({ name: 'completed_by_actor_id', type: 'uuid', nullable: true })
  completedByActorId: string | null;

  /** A restricted composite FK requires a history row for this same patient and organization. */
  @Column({ name: 'reassignment_history_id', type: 'uuid', nullable: true })
  reassignmentHistoryId: string | null;

  @ManyToOne(() => PatientAssignmentHistory, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'reassignment_history_id', referencedColumnName: 'id' },
    { name: 'affected_patient_id', referencedColumnName: 'patientId' },
    { name: 'organization_id', referencedColumnName: 'organizationId' },
  ])
  reassignmentHistory?: PatientAssignmentHistory | null;
}
