import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In, IsNull, type EntityManager } from 'typeorm';
import {
  isRecordDate,
  parseRecordValues,
  visibleRecordFolderIds,
  type PatientRecordSheet,
  type PatientRecordSheetDetail,
  type PatientRecordsOverview,
  type RecordEntry,
  type RecordEntryChange,
  type RecordField,
} from '@candela/shared';
import {
  PatientRecordConditionRow,
  PatientRecordFolderRow,
  RecordConditionRow,
  RecordEntryChangeRow,
  RecordEntryRow,
  RecordFolderRow,
  RecordSheetRow,
} from '../entities/device-records.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User } from '../entities/user.entity';
import { MembershipsService } from '../memberships/memberships.service';
import type {
  CorrectEntryDto,
  CreateEntryDto,
  CreateSheetDto,
  SetPatientConditionsDto,
  SetPatientFoldersDto,
  UpdateSheetDto,
} from './device-records.dto';
import { DeviceRecordsLibraryService, toCondition, toFolder, toSheet } from './device-records-library.service';

type Tally = { sheetId: string; count: string; last: string };

@Injectable()
export class DeviceRecordsService {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(DeviceRecordsLibraryService) private readonly library: DeviceRecordsLibraryService,
  ) {}

  /** Same access rule as every other patient page: assigned, with an active membership. */
  private async ownedPatient(doctorId: string, patientId: string): Promise<{ patientId: string; organizationId: string }> {
    const patient = await this.memberships.assertDoctorCanAccessPatient(doctorId, patientId);
    return { patientId, organizationId: patient.organizationId as string };
  }

  private async overview(patientId: string, organizationId: string, doctorId: string): Promise<PatientRecordsOverview> {
    const manager = this.db.manager;
    const [conditionRows, folderRows, patientConditions, patientFolders, tallies] = await Promise.all([
      manager.find(RecordConditionRow, { where: { organizationId }, order: { name: 'ASC' } }),
      manager.find(RecordFolderRow, { where: { organizationId }, order: { name: 'ASC' } }),
      manager.find(PatientRecordConditionRow, { where: { patientId } }),
      manager.find(PatientRecordFolderRow, { where: { patientId } }),
      this.tallies(patientId),
    ]);
    const folders = folderRows.map(toFolder);
    // Choices made at a previous hospital stay saved but do not apply here.
    const current = patientConditions.filter((row) => conditionRows.some((item) => item.id === row.conditionId));
    const extraFolderIds = patientFolders
      .map((row) => row.folderId)
      .filter((id) => folders.some((folder) => folder.id === id));
    const visibleFolderIds = visibleRecordFolderIds(folders, current.map((row) => row.conditionId), extraFolderIds);

    const recorded = [...tallies.keys()];
    const sheetRows = await manager.find(RecordSheetRow, {
      where: [
        { organizationId, ownerDoctorId: IsNull() },
        { organizationId, ownerDoctorId: doctorId },
        ...(recorded.length ? [{ id: In(recorded) }] : []),
      ],
      order: { name: 'ASC' },
    });
    const sheets = sheetRows.flatMap((row): PatientRecordSheet[] => {
      const tally = tallies.get(row.id);
      const isCurrent =
        row.organizationId === organizationId &&
        !row.archivedAt &&
        visibleFolderIds.includes(row.folderId) &&
        (row.ownerDoctorId === null || row.ownerDoctorId === doctorId);
      if (!isCurrent && !tally) return [];
      return [
        {
          ...toSheet(row),
          entryCount: tally ? Number(tally.count) : 0,
          lastTestedOn: tally?.last ?? null,
          canEdit: row.organizationId === organizationId && row.ownerDoctorId === doctorId,
          canEnter: isCurrent,
          canCorrect: row.organizationId === organizationId,
          past: !isCurrent,
        },
      ];
    });
    return {
      conditions: conditionRows.map(toCondition),
      patientConditions: current.map((row) => ({ conditionId: row.conditionId, startedOn: row.startedOn })),
      extraFolderIds,
      folders,
      visibleFolderIds,
      sheets,
    };
  }

  private async tallies(patientId: string): Promise<Map<string, Tally>> {
    const rows = await this.db.manager
      .createQueryBuilder(RecordEntryRow, 'entry')
      .select('entry.sheetId', 'sheetId')
      .addSelect('count(*)', 'count')
      .addSelect(`to_char(max(entry.testedOn) FILTER (WHERE entry.status = 'completed'), 'YYYY-MM-DD')`, 'last')
      .where('entry.patientId = :patientId AND entry.removedAt IS NULL', { patientId })
      .groupBy('entry.sheetId')
      .getRawMany<Tally>();
    return new Map(rows.map((row) => [row.sheetId, row]));
  }

  async overviewForDoctor(doctorId: string, patientId: string): Promise<PatientRecordsOverview> {
    const { organizationId } = await this.ownedPatient(doctorId, patientId);
    return this.overview(patientId, organizationId, doctorId);
  }

  async setConditions(doctorId: string, patientId: string, dto: SetPatientConditionsDto) {
    const { organizationId } = await this.ownedPatient(doctorId, patientId);
    const today = latestToday();
    if (dto.conditions.some((item) => item.startedOn && (!isRecordDate(item.startedOn) || item.startedOn > today))) {
      throw new BadRequestException('Enter a start date that is not in the future.');
    }
    await this.db.transaction(async (manager) => {
      const known = await manager.find(RecordConditionRow, { where: { organizationId } });
      const existing = await manager.find(PatientRecordConditionRow, { where: { patientId } });
      for (const item of dto.conditions) {
        const condition = known.find((row) => row.id === item.conditionId);
        const already = existing.some((row) => row.conditionId === item.conditionId);
        if (!condition || (condition.archivedAt && !already)) {
          throw new BadRequestException('Choose conditions from the hospital list.');
        }
      }
      if (known.length) {
        await manager.delete(PatientRecordConditionRow, { patientId, conditionId: In(known.map((row) => row.id)) });
      }
      if (dto.conditions.length === 0) return;
      await manager.upsert(
        PatientRecordConditionRow,
        dto.conditions.map((item) => ({ patientId, conditionId: item.conditionId, startedOn: item.startedOn ?? null })),
        ['patientId', 'conditionId'],
      );
    });
    return this.overview(patientId, organizationId, doctorId);
  }

  async setExtraFolders(doctorId: string, patientId: string, dto: SetPatientFoldersDto) {
    const { organizationId } = await this.ownedPatient(doctorId, patientId);
    await this.db.transaction(async (manager) => {
      const known = (await manager.find(RecordFolderRow, { where: { organizationId } })).map((row) => row.id);
      if (dto.folderIds.some((id) => !known.includes(id))) {
        throw new BadRequestException('Choose folders from the hospital library.');
      }
      if (known.length) await manager.delete(PatientRecordFolderRow, { patientId, folderId: In(known) });
      if (dto.folderIds.length === 0) return;
      await manager.upsert(
        PatientRecordFolderRow,
        dto.folderIds.map((folderId) => ({ patientId, folderId })),
        ['patientId', 'folderId'],
      );
    });
    return this.overview(patientId, organizationId, doctorId);
  }

  private sheetIn(overview: PatientRecordsOverview, sheetId: string): PatientRecordSheet {
    const sheet = overview.sheets.find((item) => item.id === sheetId);
    if (!sheet) throw new NotFoundException('Sheet not found for this patient.');
    return sheet;
  }

  async sheetForDoctor(doctorId: string, patientId: string, sheetId: string): Promise<PatientRecordSheetDetail> {
    const sheet = this.sheetIn(await this.overviewForDoctor(doctorId, patientId), sheetId);
    return { sheet, entries: await this.entries(patientId, sheetId) };
  }

  private async entries(patientId: string, sheetId: string): Promise<RecordEntry[]> {
    const rows = await this.db.manager.find(RecordEntryRow, {
      where: { patientId, sheetId, removedAt: IsNull() },
      order: { testedOn: 'ASC', testedTime: 'ASC', createdAt: 'ASC' },
    });
    return this.withNames(rows);
  }

  private async names(ids: string[]): Promise<Map<string, string>> {
    const users = ids.length
      ? await this.db.manager.find(User, { where: { id: In([...new Set(ids)]) }, select: { id: true, name: true } })
      : [];
    return new Map(users.map((user) => [user.id, user.name]));
  }

  private async withNames(rows: RecordEntryRow[]): Promise<RecordEntry[]> {
    const names = await this.names(rows.map((row) => row.enteredById));
    return rows.map((row) => ({
      id: row.id,
      sheetId: row.sheetId,
      ...snapshot(row),
      enteredByName: names.get(row.enteredById) ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      corrected: row.corrected,
    }));
  }

  async createOwnSheet(doctorId: string, patientId: string, dto: CreateSheetDto) {
    const { organizationId } = await this.ownedPatient(doctorId, patientId);
    return this.library.createSheet(organizationId, doctorId, dto);
  }

  async updateOwnSheet(doctorId: string, patientId: string, sheetId: string, dto: UpdateSheetDto) {
    const { organizationId } = await this.ownedPatient(doctorId, patientId);
    return this.library.updateSheet(organizationId, doctorId, sheetId, dto);
  }

  async patientsForSheet(doctorId: string, patientId: string, sheetId: string) {
    const { organizationId } = await this.ownedPatient(doctorId, patientId);
    const sheet = await this.db.manager.findOne(RecordSheetRow, { where: { id: sheetId, organizationId } });
    if (!sheet || sheet.archivedAt || (sheet.ownerDoctorId && sheet.ownerDoctorId !== doctorId)) return [];
    // The membership check above covers this hospital, so its other assigned patients are accessible too.
    const patients = await this.db.manager.find(PatientProfile, {
      where: { doctorId, organizationId },
      relations: ['user'],
    });
    const ids = patients.map((patient) => patient.userId);
    const [folderRows, conditions, extras] = await Promise.all([
      this.db.manager.find(RecordFolderRow, { where: { organizationId } }),
      this.db.manager.find(PatientRecordConditionRow, { where: { patientId: In(ids) } }),
      this.db.manager.find(PatientRecordFolderRow, { where: { patientId: In(ids) } }),
    ]);
    const folders = folderRows.map(toFolder);
    return patients
      .filter((patient) =>
        visibleRecordFolderIds(
          folders,
          conditions.filter((row) => row.patientId === patient.userId).map((row) => row.conditionId),
          extras.filter((row) => row.patientId === patient.userId).map((row) => row.folderId),
        ).includes(sheet.folderId),
      )
      .map((patient) => ({ id: patient.userId, name: patient.user.name }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }

  async createEntry(doctorId: string, patientId: string, sheetId: string, dto: CreateEntryDto): Promise<RecordEntry> {
    const { organizationId } = await this.ownedPatient(doctorId, patientId);
    const repeated = await this.repeatedSave(doctorId, patientId, sheetId, dto.id);
    if (repeated) return repeated;
    const sheet = this.sheetIn(await this.overview(patientId, organizationId, doctorId), sheetId);
    if (!sheet.canEnter) throw new BadRequestException('This sheet is read only for this patient.');
    if (sheet.version !== dto.sheetVersion) {
      throw new ConflictException('This sheet has changed. Reload it and enter the values again.');
    }
    const fields = sheet.definition.fields;
    const row = this.db.manager.create(RecordEntryRow, {
      id: dto.id,
      organizationId,
      patientId,
      sheetId,
      enteredById: doctorId,
      fields,
      ...readEntry(fields, dto),
    });
    const inserted = await this.db.manager
      .createQueryBuilder()
      .insert()
      .into(RecordEntryRow)
      .values(row)
      .orIgnore()
      .returning('id')
      .execute();
    if (inserted.raw.length === 0) {
      const saved = await this.repeatedSave(doctorId, patientId, sheetId, dto.id);
      if (saved) return saved;
    }
    const [entry] = await this.withNames([await this.db.manager.findOneByOrFail(RecordEntryRow, { id: dto.id })]);
    return entry;
  }

  /** The website retries a save after a dropped connection. The same id returns the same result. */
  private async repeatedSave(doctorId: string, patientId: string, sheetId: string, id: string) {
    const row = await this.db.manager.findOne(RecordEntryRow, { where: { id } });
    if (!row) return null;
    if (row.patientId !== patientId || row.sheetId !== sheetId || row.enteredById !== doctorId || row.removedAt) {
      throw new ConflictException('This result could not be saved. Reload and try again.');
    }
    return (await this.withNames([row]))[0];
  }

  private async changeEntry(
    doctorId: string,
    patientId: string,
    entryId: string,
    action: RecordEntryChange['action'],
    apply: (row: RecordEntryRow) => void,
  ): Promise<RecordEntryRow> {
    const { organizationId } = await this.ownedPatient(doctorId, patientId);
    return this.db.transaction(async (manager: EntityManager) => {
      const row = await manager.findOne(RecordEntryRow, {
        // Results from a previous hospital are read only.
        where: { id: entryId, patientId, organizationId, removedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row) throw new NotFoundException('Result not found.');
      const previous = snapshot(row);
      apply(row);
      await manager.save(manager.create(RecordEntryChangeRow, { entryId, changedById: doctorId, action, previous }));
      return manager.save(row);
    });
  }

  /** Checked against the fields saved with the result, so its units and choices stay the same. */
  async correctEntry(doctorId: string, patientId: string, entryId: string, dto: CorrectEntryDto): Promise<RecordEntry> {
    const row = await this.changeEntry(doctorId, patientId, entryId, 'corrected', (entry) => {
      Object.assign(entry, readEntry(entry.fields, dto), { corrected: true });
    });
    return (await this.withNames([row]))[0];
  }

  async removeEntry(doctorId: string, patientId: string, entryId: string): Promise<{ ok: true }> {
    await this.changeEntry(doctorId, patientId, entryId, 'removed', (entry) => {
      entry.removedAt = new Date();
    });
    return { ok: true };
  }

  async entryChanges(doctorId: string, patientId: string, entryId: string): Promise<RecordEntryChange[]> {
    await this.ownedPatient(doctorId, patientId);
    if (!(await this.db.manager.existsBy(RecordEntryRow, { id: entryId, patientId }))) {
      throw new NotFoundException('Result not found.');
    }
    const rows = await this.db.manager.find(RecordEntryChangeRow, { where: { entryId }, order: { changedAt: 'DESC' } });
    const names = await this.names(rows.map((row) => row.changedById));
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      changedAt: row.changedAt.toISOString(),
      changedByName: names.get(row.changedById) ?? null,
      previous: row.previous,
    }));
  }

  /** Every shown sheet with results, from any hospital: the results belong to the patient. */
  async listForPatient(patientId: string): Promise<PatientRecordSheet[]> {
    const tallies = await this.tallies(patientId);
    if (tallies.size === 0) return [];
    const rows = await this.db.manager.find(RecordSheetRow, {
      where: { id: In([...tallies.keys()]), visibleToPatient: true },
      order: { name: 'ASC' },
    });
    return rows.map((row) => ({
      ...toSheet(row),
      entryCount: Number(tallies.get(row.id)?.count ?? 0),
      lastTestedOn: tallies.get(row.id)?.last ?? null,
      canEdit: false,
      canEnter: false,
      canCorrect: false,
      past: false,
    }));
  }

  async sheetForPatient(patientId: string, sheetId: string): Promise<PatientRecordSheetDetail> {
    const sheet = (await this.listForPatient(patientId)).find((item) => item.id === sheetId);
    if (!sheet) throw new NotFoundException('Records not found.');
    // Notes are the doctor's own working notes, so patients do not receive them.
    const entries = (await this.entries(patientId, sheetId)).map((entry) => ({ ...entry, notes: null }));
    return { sheet, entries };
  }
}

/** The latest date that is already "today" somewhere, so no time zone is refused. */
function latestToday(): string {
  return new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);
}

function snapshot(row: RecordEntryRow): RecordEntryChange['previous'] {
  return {
    testedOn: row.testedOn,
    testedTime: row.testedTime,
    dateApproximate: row.dateApproximate,
    status: row.status,
    statusReason: row.statusReason,
    values: row.values,
    fields: row.fields,
    notes: row.notes,
  };
}

function readEntry(fields: RecordField[], dto: CorrectEntryDto) {
  if (!isRecordDate(dto.testedOn) || dto.testedOn < '1900-01-01') throw new BadRequestException('Enter a valid test date.');
  if (dto.testedOn > latestToday()) throw new BadRequestException('The test date cannot be in the future.');
  const parsed = parseRecordValues(fields, dto.values, dto.status);
  if (parsed.ok === false) throw new BadRequestException(parsed.error);
  return {
    testedOn: dto.testedOn,
    testedTime: dto.testedTime || null,
    dateApproximate: dto.dateApproximate,
    status: dto.status,
    statusReason: dto.status === 'completed' ? null : dto.statusReason || null,
    values: parsed.values,
    notes: dto.notes || null,
  };
}
