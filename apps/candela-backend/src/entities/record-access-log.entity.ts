import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { RecordAccessArea } from '@candela/shared';

/** IDs only, without foreign keys, so deleting an account cannot erase who opened a record. */
@Entity('record_access_logs')
@Index('idx_record_access_patient_created', ['patientId', 'createdAt'])
@Index('idx_record_access_actor_created', ['actorId', 'createdAt'])
@Check('chk_record_access_area', `"area" IN ('profile', 'results', 'device_records')`)
export class RecordAccessLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @Column({ name: 'patient_id', type: 'uuid' })
  patientId: string;

  @Column({ type: 'varchar', length: 32 })
  area: RecordAccessArea;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
