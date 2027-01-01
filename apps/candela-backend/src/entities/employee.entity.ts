import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToOne, PrimaryColumn } from 'typeorm';
import { StaffRole } from './staff-role.entity';
import { User } from './user.entity';

/** Someone who works for Kandela. Kept after they leave, so old records still show their name. */
@Entity('employees')
export class Employee {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  /** Null only for an employee who is a Super Admin. `users.role` decides what they may do. */
  @Column({ name: 'role_id', type: 'uuid', nullable: true })
  roleId: string | null;

  @ManyToOne(() => StaffRole, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'role_id' })
  role?: StaffRole | null;

  /** While set, they cannot sign in. */
  @Column({ name: 'inactive_at', type: 'timestamptz', nullable: true })
  inactiveAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
