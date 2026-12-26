import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { ConsentGivenBy } from '@candela/shared';
import { User } from './user.entity';

/** One row per person and wording version. Rows are only added, never changed. */
@Entity('user_consents')
@Index('uq_user_consents_user_version', ['userId', 'version'], { unique: true })
@Check('chk_user_consents_given_by', `"given_by" IN ('self', 'guardian', 'staff')`)
@Check(
  'chk_user_consents_guardian',
  `("given_by" = 'guardian') = ("guardian_name" IS NOT NULL AND "guardian_relationship" IS NOT NULL)`,
)
export class UserConsent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 32 })
  version: string;

  @Column({ name: 'given_by', type: 'varchar', length: 16 })
  givenBy: ConsentGivenBy;

  @Column({ name: 'guardian_name', type: 'varchar', length: 255, nullable: true })
  guardianName: string | null;

  @Column({ name: 'guardian_relationship', type: 'varchar', length: 32, nullable: true })
  guardianRelationship: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;
}
