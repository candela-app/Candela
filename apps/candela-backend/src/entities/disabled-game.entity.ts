import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/** A row means the game is turned off for everyone. The games themselves are listed in the shared catalog. */
@Entity('disabled_games')
export class DisabledGame {
  @PrimaryColumn({ name: 'module_id', type: 'varchar', length: 64 })
  moduleId: string;

  /** Kept after the staff account is deleted. */
  @Column({ name: 'disabled_by', type: 'uuid' })
  disabledBy: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
