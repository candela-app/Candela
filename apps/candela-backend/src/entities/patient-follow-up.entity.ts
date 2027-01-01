import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { FollowUpOutcome } from '@candela/shared';
import { PatientProfile } from './patient-profile.entity';

/** One row per call to a patient. Rows are only added. What was said never changes. */
@Entity('patient_follow_ups')
@Index('idx_patient_follow_ups_patient_created', ['patientId', 'createdAt'])
@Check(
  'chk_patient_follow_ups_outcome',
  `"outcome" IN ('reached', 'no_answer', 'call_back', 'technical_problem', 'stopped', 'do_not_call')`,
)
@Check('chk_patient_follow_ups_call_back', `("outcome" = 'call_back') = ("call_back_on" IS NOT NULL)`)
export class PatientFollowUp {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'patient_id', type: 'uuid' })
  patientId: string;

  @ManyToOne(() => PatientProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'patient_id' })
  patient?: PatientProfile;

  /** Kept after the staff account is deleted. */
  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @Column({ type: 'varchar', length: 32 })
  outcome: FollowUpOutcome;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @Column({ name: 'call_back_on', type: 'date', nullable: true })
  callBackOn: string | null;

  /** Who makes the promised call. Null means anyone. Changes only when that person becomes inactive. */
  @Column({ name: 'call_back_by', type: 'uuid', nullable: true })
  callBackBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
