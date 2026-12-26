import { randomUUID } from 'crypto';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PatientRecordSheet, RecordSheet } from '@candela/shared';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import type { User } from '../entities/user.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { MembershipsService } from '../memberships/memberships.service';
import { DeviceRecordsLibraryService } from './device-records-library.service';
import { DeviceRecordsService } from './device-records.service';

let db: DataSource;
let library: DeviceRecordsLibraryService;
let records: DeviceRecordsService;
const ids = {
  orgA: randomUUID(),
  orgB: randomUUID(),
  adminA: randomUUID(),
  adminB: randomUUID(),
  doctorA: randomUUID(),
  doctorA2: randomUUID(),
  doctorB: randomUUID(),
  patient: randomUUID(),
  second: randomUUID(),
};
const admin = (id: string, organizationId: string) => ({ id, role: 'admin', organizationId }) as User;

const definition = (unit = 'sec') => ({
  fields: [
    { id: 'time', label: 'Time', type: 'number', unit, required: true, better: 'lower' },
    { id: 'note', label: 'Remark', type: 'text' },
  ],
  graphs: [{ id: 'g', title: 'Time', type: 'line', x: 'visit', series: [{ fieldId: 'time' }] }],
  expectedEveryDays: 7,
  visitValue: 'average',
});
const result = (sheetVersion: number, time: unknown = 50, extra: object = {}) => ({
  id: randomUUID(),
  sheetVersion,
  testedOn: '2026-01-01',
  dateApproximate: false,
  status: 'completed' as const,
  values: { time },
  ...extra,
});

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
  const memberships = Object.create(MembershipsService.prototype) as MembershipsService;
  Object.assign(memberships, {
    patients: db.getRepository(PatientProfile),
    memberships: db.getRepository(DoctorOrganizationMembership),
  });
  library = new DeviceRecordsLibraryService(db);
  records = new DeviceRecordsService(db, memberships, library);
  for (const [id, code] of [[ids.orgA, 'dra'], [ids.orgB, 'drb']]) {
    await db.query('INSERT INTO organizations (id, name, code) VALUES ($1, $2, $3)', [id, code, `${code}-${id.slice(0, 8)}`]);
  }
  const user = (id: string, role: string, org: string | null) =>
    db.query(
      `INSERT INTO users (id, email, name, phone, role, organization_id) VALUES ($1, $2, $3, '', $4, $5)`,
      [id, `${id}@example.test`, `${role} ${id.slice(0, 4)}`, role, org],
    );
  await user(ids.adminA, 'admin', ids.orgA);
  await user(ids.adminB, 'admin', ids.orgB);
  for (const [id, org] of [[ids.doctorA, ids.orgA], [ids.doctorA2, ids.orgA], [ids.doctorB, ids.orgB]]) {
    await user(id, 'doctor', org);
    await db.query('INSERT INTO doctors (user_id, referral_code) VALUES ($1, $2)', [id, id.slice(0, 6)]);
    await db.query(
      `INSERT INTO doctor_organization_memberships (doctor_id, organization_id, membership_status, is_primary, joined_at)
       VALUES ($1, $2, 'active', true, now())`,
      [id, org],
    );
  }
  for (const id of [ids.patient, ids.second]) {
    await user(id, 'patient', null);
    await db.query(
      `INSERT INTO patients (user_id, doctor_id, organization_id, origin) VALUES ($1, $2, $3, 'doctor_created')`,
      [id, ids.doctorA, ids.orgA],
    );
  }
});

afterAll(async () => {
  if (!db?.isInitialized) return;
  await db.query('DELETE FROM patients WHERE user_id = ANY($1)', [[ids.patient, ids.second]]);
  const orgs = [[ids.orgA, ids.orgB]];
  await db.query('DELETE FROM record_sheets WHERE organization_id = ANY($1)', orgs);
  await db.query('DELETE FROM record_folders WHERE organization_id = ANY($1) AND parent_id IS NOT NULL', orgs);
  await db.query('DELETE FROM record_folders WHERE organization_id = ANY($1)', orgs);
  await db.query('DELETE FROM record_conditions WHERE organization_id = ANY($1)', orgs);
  await db.query('DELETE FROM doctor_organization_memberships WHERE organization_id = ANY($1)', orgs);
  await db.query('DELETE FROM users WHERE id = ANY($1)', [Object.values(ids)]);
  await db.query('DELETE FROM organizations WHERE id = ANY($1)', orgs);
  await db.destroy();
});

describe('device records', () => {
  let conditionId: string;
  let folderId: string;
  let sheet: RecordSheet;
  const onPatient = async (id = ids.patient, doctor = ids.doctorA): Promise<PatientRecordSheet[]> =>
    (await records.overviewForDoctor(doctor, id)).sheets;

  it('lets an admin build a library, kept apart from other hospitals', async () => {
    const adminA = admin(ids.adminA, ids.orgA);
    conditionId = (await library.createCondition(adminA, { name: 'Field loss' })).id;
    await expect(library.createCondition(adminA, { name: 'field LOSS' })).rejects.toThrow(/already exists/);
    folderId = (await library.createFolder(adminA, { name: 'Scanning', conditionIds: [conditionId] })).id;
    const child = await library.createFolder(adminA, { name: 'Child', parentId: folderId });
    await expect(library.updateFolder(adminA, folderId, { parentId: child.id })).rejects.toThrow(/inside itself/);
    sheet = await library.createSharedSheet(adminA, { folderId, name: 'Scan', definition: definition(), visibleToPatient: false });

    const adminB = admin(ids.adminB, ids.orgB);
    expect(await library.getLibrary(adminB)).toEqual({ conditions: [], folders: [], sheets: [] });
    await expect(library.updateFolder(adminB, folderId, { name: 'x' })).rejects.toThrow(/not found/);
    await expect(library.updateSharedSheet(adminB, sheet.id, { version: 1, name: 'x' })).rejects.toThrow(/not found/);
    await expect(
      library.createSharedSheet(adminB, { folderId, name: 'x', definition: definition(), visibleToPatient: false }),
    ).rejects.toThrow(/open folder/);
  });

  it("shows only the folders for the patient's conditions", async () => {
    expect(await onPatient()).toEqual([]);
    await records.setConditions(ids.doctorA, ids.patient, { conditions: [{ conditionId, startedOn: '2025-06-01' }] });
    expect((await onPatient()).map((item) => item.name)).toEqual(['Scan']);
    expect(await onPatient(ids.second)).toEqual([]);
    await records.setExtraFolders(ids.doctorA, ids.second, { folderIds: [folderId] });
    expect((await onPatient(ids.second)).map((item) => item.name)).toEqual(['Scan']);
    expect(await records.patientsForSheet(ids.doctorA, ids.patient, sheet.id)).toHaveLength(2);
  });

  it('refuses a doctor the patient is not assigned to', async () => {
    for (const doctor of [ids.doctorA2, ids.doctorB]) {
      await expect(records.overviewForDoctor(doctor, ids.patient)).rejects.toThrow(/not found/);
      await expect(records.createEntry(doctor, ids.patient, sheet.id, result(1))).rejects.toThrow(/not found/);
    }
  });

  it('saves a retried result once and keeps patients apart', async () => {
    const input = result(1);
    const saves = await Promise.all([1, 2, 3].map(() => records.createEntry(ids.doctorA, ids.patient, sheet.id, input)));
    expect(new Set(saves.map((entry) => entry.id)).size).toBe(1);
    expect((await records.sheetForDoctor(ids.doctorA, ids.patient, sheet.id)).entries).toHaveLength(1);
    expect((await records.sheetForDoctor(ids.doctorA, ids.second, sheet.id)).entries).toEqual([]);
    await expect(records.createEntry(ids.doctorA, ids.second, sheet.id, input)).rejects.toThrow(/could not be saved/);
  });

  it('refuses future dates and bad values', async () => {
    const save = (input: ReturnType<typeof result>) => records.createEntry(ids.doctorA, ids.patient, sheet.id, input);
    await expect(save(result(1, 50, { testedOn: '2999-01-01' }))).rejects.toThrow(/future/);
    await expect(save(result(1, 50, { testedOn: '2026-02-30' }))).rejects.toThrow(/valid test date/);
    await expect(save(result(1, '50'))).rejects.toThrow(/not valid/);
  });

  it('keeps the unit of old results when the sheet changes', async () => {
    const adminA = admin(ids.adminA, ids.orgA);
    await expect(library.updateSharedSheet(adminA, sheet.id, { version: 9, name: 'x' })).rejects.toThrow(/Someone else/);
    sheet = await library.updateSharedSheet(adminA, sheet.id, { version: 1, definition: definition('ms') });
    await expect(records.createEntry(ids.doctorA, ids.patient, sheet.id, result(1))).rejects.toThrow(/has changed/);
    await records.createEntry(ids.doctorA, ids.patient, sheet.id, result(2, 48000, { testedOn: '2026-01-08' }));
    const { entries } = await records.sheetForDoctor(ids.doctorA, ids.patient, sheet.id);
    expect(entries.map((entry) => entry.fields[0].unit)).toEqual(['sec', 'ms']);
  });

  it('keeps the old value after a correction and a removal', async () => {
    const { entries } = await records.sheetForDoctor(ids.doctorA, ids.patient, sheet.id);
    const target = entries[1];
    const fixed = await records.correctEntry(ids.doctorA, ids.patient, target.id, result(2, 47000, { testedOn: '2026-01-09' }));
    expect(fixed).toMatchObject({ testedOn: '2026-01-09', values: { time: 47000 }, corrected: true });
    await records.removeEntry(ids.doctorA, ids.patient, target.id);
    await expect(records.removeEntry(ids.doctorA, ids.patient, target.id)).rejects.toThrow(/not found/);
    const changes = await records.entryChanges(ids.doctorA, ids.patient, target.id);
    expect(changes.map((change) => [change.action, change.previous.values.time])).toEqual([['removed', 47000], ['corrected', 48000]]);
  });

  it("keeps a doctor's own sheet private", async () => {
    const own = await records.createOwnSheet(ids.doctorA, ids.patient, {
      folderId, name: 'Mine', definition: definition(), visibleToPatient: false,
    });
    expect((await library.getLibrary(admin(ids.adminA, ids.orgA))).sheets.map((item) => item.name)).toEqual(['Scan']);
    await expect(records.updateOwnSheet(ids.doctorA, ids.patient, sheet.id, { version: 2, name: 'x' })).rejects.toThrow(/not found/);
    await db.query('UPDATE patients SET doctor_id = $1 WHERE user_id = $2', [ids.doctorA2, ids.patient]);
    expect((await onPatient(ids.patient, ids.doctorA2)).map((item) => item.name)).toEqual(['Scan']);
    await db.query('UPDATE patients SET doctor_id = $1 WHERE user_id = $2', [ids.doctorA, ids.patient]);
    expect((await onPatient()).find((item) => item.id === own.id)?.canEdit).toBe(true);
  });

  it('shows patients only the sheets marked for them, without notes', async () => {
    expect(await records.listForPatient(ids.patient)).toEqual([]);
    await expect(records.sheetForPatient(ids.patient, sheet.id)).rejects.toThrow(/not found/);
    sheet = await library.updateSharedSheet(admin(ids.adminA, ids.orgA), sheet.id, { version: 2, visibleToPatient: true });
    await records.createEntry(ids.doctorA, ids.patient, sheet.id, result(3, 46000, { testedOn: '2026-01-15', notes: 'private' }));
    const shown = await records.sheetForPatient(ids.patient, sheet.id);
    expect(shown.entries).toHaveLength(2);
    expect(shown.entries.every((entry) => entry.notes === null)).toBe(true);
    await expect(records.sheetForPatient(ids.second, sheet.id)).rejects.toThrow(/not found/);
  });

  it('keeps results readable but closed after an archive or a move to another hospital', async () => {
    sheet = await library.updateSharedSheet(admin(ids.adminA, ids.orgA), sheet.id, { version: 3, archived: true });
    expect((await onPatient()).find((item) => item.id === sheet.id)).toMatchObject({ past: true, canEnter: false, entryCount: 2 });
    await expect(records.createEntry(ids.doctorA, ids.patient, sheet.id, result(4))).rejects.toThrow(/read only/);

    await db.query('UPDATE patients SET doctor_id = $1, organization_id = $2 WHERE user_id = $3', [ids.doctorB, ids.orgB, ids.patient]);
    const [moved] = await onPatient(ids.patient, ids.doctorB);
    expect(moved).toMatchObject({ past: true, canEnter: false, canCorrect: false, entryCount: 2 });
    const { entries } = await records.sheetForDoctor(ids.doctorB, ids.patient, sheet.id);
    await expect(records.removeEntry(ids.doctorB, ids.patient, entries[0].id)).rejects.toThrow(/not found/);
    await expect(records.overviewForDoctor(ids.doctorA, ids.patient)).rejects.toThrow(/not found/);
  });

  it("deletes a patient's results with the patient", async () => {
    await db.query('DELETE FROM patients WHERE user_id = $1', [ids.patient]);
    const [{ n }] = await db.query('SELECT count(*)::int AS n FROM record_entries WHERE patient_id = $1', [ids.patient]);
    expect(n).toBe(0);
  });
});
