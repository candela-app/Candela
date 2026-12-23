import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { DoctorProfile } from './doctor-profile.entity';
import { Organization } from './organization.entity';

/** Active / suspended / ended — historical rows are retained (ended), never hard-deleted for audit. */
export type DoctorMembershipStatus = 'active' | 'suspended' | 'ended';

@Entity('doctor_organization_memberships')
@Index('idx_dom_doctor_status', ['doctorId', 'membershipStatus'])
@Index('idx_dom_org_status', ['organizationId', 'membershipStatus'])
export class DoctorOrganizationMembership {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Historical UUID: retained after the doctor profile is deleted. */
  @Column({ name: 'doctor_id', type: 'uuid' })
  doctorId: string;

  /** Null when loaded for a doctor whose account no longer exists. */
  @ManyToOne(() => DoctorProfile, { nullable: true, createForeignKeyConstraints: false })
  @JoinColumn({ name: 'doctor_id' })
  doctor?: DoctorProfile | null;

  /** Historical UUID: retained after the organization is deleted. */
  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  /** Null when loaded for an organization that no longer exists. */
  @ManyToOne(() => Organization, { nullable: true, createForeignKeyConstraints: false })
  @JoinColumn({ name: 'organization_id' })
  organization?: Organization | null;

  @Column({ name: 'membership_status', type: 'varchar', length: 16 })
  membershipStatus: DoctorMembershipStatus;

  @Column({ name: 'is_primary', type: 'boolean', default: false })
  isPrimary: boolean;

  @Column({ name: 'joined_at', type: 'timestamptz' })
  joinedAt: Date;

  @Column({ name: 'ended_at', type: 'timestamptz', nullable: true })
  endedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
