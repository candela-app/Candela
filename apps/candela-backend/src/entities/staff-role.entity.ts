import type { StaffPermissions } from '@candela/shared';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** What a group of Kandela employees may open. Super Admin is not stored here, so nobody can change or delete it. */
@Entity('staff_roles')
export class StaffRole {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Unique, ignoring capital letters. */
  @Column({ type: 'varchar', length: 60 })
  name: string;

  /** Read with `readPermissions`, which counts anything missing as no access. */
  @Column({ type: 'jsonb', default: {} })
  permissions: Partial<StaffPermissions>;

  @Column({ name: 'show_contact', type: 'boolean', default: false })
  showContact: boolean;

  @Column({ name: 'open_test_app', type: 'boolean', default: false })
  openTestApp: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
