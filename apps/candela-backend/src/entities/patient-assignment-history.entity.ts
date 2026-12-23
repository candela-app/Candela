import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type PatientAssignmentOperationType =
  | 'initial_assignment'
  | 'individual_reassignment'
  | 'bulk_reassignment'
  | 'bulk_unassignment';

@Entity('patient_assignment_history')
@Index('uq_patient_assignment_history_id_patient_org', ['id', 'patientId', 'organizationId'], { unique: true })
@Index('uq_patient_assignment_history_operation_patient', ['operationId', 'patientId'], { unique: true })
@Index('idx_patient_assignment_history_org_patient_created', ['organizationId', 'patientId', 'createdAt'])
@Index('idx_patient_assignment_history_operation', ['operationId'])
@Index('idx_patient_assignment_history_actor_created', ['actorId', 'createdAt'])
@Check('chk_patient_assignment_history_operation_type', `"operation_type" IN ('initial_assignment', 'individual_reassignment', 'bulk_reassignment', 'bulk_unassignment')`)
@Check('chk_patient_assignment_history_reason', 'length(btrim("reason")) > 0')
export class PatientAssignmentHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Patient, organization, doctor, and actor IDs stay scalar so their deletion cannot erase history. */
  @Column({ name: 'patient_id', type: 'uuid' })
  patientId: string;

  /** Event organization context; previous/new fields preserve ownership transitions explicitly. */
  @Column({ name: 'organization_id', type: 'uuid', nullable: true })
  organizationId: string | null;

  @Column({ name: 'previous_organization_id', type: 'uuid', nullable: true })
  previousOrganizationId: string | null;

  @Column({ name: 'new_organization_id', type: 'uuid', nullable: true })
  newOrganizationId: string | null;

  @Column({ name: 'previous_doctor_id', type: 'uuid', nullable: true })
  previousDoctorId: string | null;

  @Column({ name: 'new_doctor_id', type: 'uuid', nullable: true })
  newDoctorId: string | null;

  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @Column({ name: 'operation_id', type: 'uuid', nullable: true })
  operationId: string | null;

  @Column({ name: 'operation_type', type: 'varchar', length: 32 })
  operationType: PatientAssignmentOperationType;

  @Column({ type: 'text' })
  reason: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
