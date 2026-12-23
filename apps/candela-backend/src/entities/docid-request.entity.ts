import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { DoctorProfile } from './doctor-profile.entity';
import { Organization } from './organization.entity';
import { PatientProfile } from './patient-profile.entity';
import { User } from './user.entity';

export type DocIdRequestSource = 'self' | 'change' | 'internal';
export type DocIdRequestStatus = 'pending' | 'accepted' | 'rejected';
export const DOCID_REQUEST_RESOLUTION_REASONS = [
  'doctor_rejected',
  'patient_rejected',
  'patient_cancelled',
  'expired',
  'superseded',
  'global_doctor_deletion',
] as const;
export type DocIdRequestResolutionReason = (typeof DOCID_REQUEST_RESOLUTION_REASONS)[number];

@Entity('docid_requests')
export class DocIdRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'patient_id', type: 'uuid' })
  patientId: string;

  @ManyToOne(() => PatientProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'patient_id' })
  patient: PatientProfile;

  @Column({ name: 'from_doctor_id', type: 'uuid', nullable: true })
  fromDoctorId: string | null;

  @ManyToOne(() => DoctorProfile, { nullable: true, createForeignKeyConstraints: false })
  @JoinColumn({ name: 'from_doctor_id' })
  fromDoctor: DoctorProfile | null;

  @Column({ name: 'from_referral_code', type: 'varchar', length: 6, nullable: true })
  fromReferralCode: string | null;

  @Column({ name: 'to_doctor_id', type: 'uuid' })
  toDoctorId: string;

  @ManyToOne(() => DoctorProfile, { nullable: true, createForeignKeyConstraints: false })
  @JoinColumn({ name: 'to_doctor_id' })
  toDoctor: DoctorProfile | null;

  /**
   * Organisation intended for this request.
   * - Preserve path: copy of patient.organization_id when already set.
   * - First association / explicit cross-org: caller-supplied org validated as
   *   an active membership of the target doctor (never inferred from primary).
   */
  @Column({ name: 'target_organization_id', type: 'uuid', nullable: true })
  targetOrganizationId: string | null;

  @ManyToOne(() => Organization, { nullable: true, createForeignKeyConstraints: false })
  @JoinColumn({ name: 'target_organization_id' })
  targetOrganization: Organization | null;

  @Column({ type: 'varchar', length: 16 })
  source: DocIdRequestSource;

  @Column({ type: 'varchar', length: 16 })
  status: DocIdRequestStatus;

  @Column({ name: 'token_hash', type: 'varchar', length: 64, unique: true })
  tokenHash: string;

  @Column({ name: 'recipient_user_id', type: 'uuid' })
  recipientUserId: string;

  @ManyToOne(() => User, { nullable: true, createForeignKeyConstraints: false })
  @JoinColumn({ name: 'recipient_user_id' })
  recipient: User | null;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @Column({ name: 'resolution_reason', type: 'varchar', length: 32, nullable: true })
  resolutionReason: DocIdRequestResolutionReason | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
