import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Finish 1806 where an earlier draft of it ran: that draft left the doctor and
 * organization FKs on patient_docid_history, so deleting either row would still
 * blank the historical reference. A no-op where 1806 ran in full.
 */
export class CompleteDocIdHistoryPreservation1808000000000 implements MigrationInterface {
  name = 'CompleteDocIdHistoryPreservation1808000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE patient_docid_history
        DROP CONSTRAINT IF EXISTS patient_docid_history_doctor_id_fkey,
        DROP CONSTRAINT IF EXISTS patient_docid_history_organization_id_fkey
    `);

    // A differently named FK would silently keep erasing history, so fail loudly.
    const remaining: Array<{ conname: string }> = await queryRunner.query(`
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'patient_docid_history'::regclass AND contype = 'f'
        AND confrelid IN ('doctors'::regclass, 'organizations'::regclass)
    `);
    if (remaining.length) {
      throw new Error(
        `DocID history is still bound by unexpected foreign keys (${remaining.map((row) => row.conname).join(', ')}). Review them before retrying; no history was changed.`,
      );
    }
  }

  /** Nothing to undo: rolling back 1806 restores these FKs, and adding them here would make that fail. */
  public async down(): Promise<void> {}
}
