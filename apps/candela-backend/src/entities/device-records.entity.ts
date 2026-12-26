import type { RecordEntryChange, RecordEntryStatus, RecordField, RecordSheetDefinition, RecordValue } from '@candela/shared';
import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('record_conditions')
export class RecordConditionRow {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ name: 'archived_at', type: 'timestamptz', nullable: true })
  archivedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

@Entity('record_folders')
export class RecordFolderRow {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @Column({ name: 'parent_id', type: 'uuid', nullable: true })
  parentId: string | null;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ name: 'for_everyone', type: 'boolean', default: false })
  forEveryone: boolean;

  @Column({ name: 'condition_ids', type: 'jsonb', default: [] })
  conditionIds: string[];

  @Column({ name: 'archived_at', type: 'timestamptz', nullable: true })
  archivedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

@Entity('record_sheets')
export class RecordSheetRow {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @Column({ name: 'folder_id', type: 'uuid' })
  folderId: string;

  /** Null for a shared hospital sheet. Kept after the doctor's account is deleted. */
  @Column({ name: 'owner_doctor_id', type: 'uuid', nullable: true })
  ownerDoctorId: string | null;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Column({ type: 'jsonb' })
  definition: RecordSheetDefinition;

  @Column({ name: 'visible_to_patient', type: 'boolean', default: false })
  visibleToPatient: boolean;

  @Column({ type: 'integer', default: 1 })
  version: number;

  @Column({ name: 'archived_at', type: 'timestamptz', nullable: true })
  archivedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('patient_record_conditions')
export class PatientRecordConditionRow {
  @PrimaryColumn({ name: 'patient_id', type: 'uuid' })
  patientId: string;

  @PrimaryColumn({ name: 'condition_id', type: 'uuid' })
  conditionId: string;

  @Column({ name: 'started_on', type: 'date', nullable: true })
  startedOn: string | null;
}

@Entity('patient_record_folders')
export class PatientRecordFolderRow {
  @PrimaryColumn({ name: 'patient_id', type: 'uuid' })
  patientId: string;

  @PrimaryColumn({ name: 'folder_id', type: 'uuid' })
  folderId: string;
}

@Entity('record_entries')
export class RecordEntryRow {
  /** Made by the browser, so a retried save cannot create a second result. */
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @Column({ name: 'patient_id', type: 'uuid' })
  patientId: string;

  @Column({ name: 'sheet_id', type: 'uuid' })
  sheetId: string;

  @Column({ name: 'entered_by_id', type: 'uuid' })
  enteredById: string;

  @Column({ name: 'tested_on', type: 'date' })
  testedOn: string;

  @Column({ name: 'tested_time', type: 'varchar', length: 5, nullable: true })
  testedTime: string | null;

  @Column({ name: 'date_approximate', type: 'boolean', default: false })
  dateApproximate: boolean;

  @Column({ type: 'varchar', length: 16 })
  status: RecordEntryStatus;

  @Column({ name: 'status_reason', type: 'varchar', length: 200, nullable: true })
  statusReason: string | null;

  @Column({ type: 'jsonb' })
  values: Record<string, RecordValue>;

  /** Field definitions when the result was entered, so its units never change. */
  @Column({ type: 'jsonb' })
  fields: RecordField[];

  @Column({ type: 'varchar', length: 2000, nullable: true })
  notes: string | null;

  @Column({ type: 'boolean', default: false })
  corrected: boolean;

  @Column({ name: 'removed_at', type: 'timestamptz', nullable: true })
  removedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('record_entry_changes')
export class RecordEntryChangeRow {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'entry_id', type: 'uuid' })
  entryId: string;

  @Column({ name: 'changed_by_id', type: 'uuid' })
  changedById: string;

  @Column({ type: 'varchar', length: 16 })
  action: RecordEntryChange['action'];

  @Column({ type: 'jsonb' })
  previous: RecordEntryChange['previous'];

  @CreateDateColumn({ name: 'changed_at', type: 'timestamptz' })
  changedAt: Date;
}

export const DEVICE_RECORD_ENTITIES = [
  RecordConditionRow,
  RecordFolderRow,
  RecordSheetRow,
  PatientRecordConditionRow,
  PatientRecordFolderRow,
  RecordEntryRow,
  RecordEntryChangeRow,
];
