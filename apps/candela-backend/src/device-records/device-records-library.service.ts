import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In, IsNull, type EntityManager } from 'typeorm';
import {
  RECORD_LIMITS,
  parseRecordSheetDefinition,
  recordFieldTypeConflict,
  recordFolderPath,
  type RecordCondition,
  type RecordFolder,
  type RecordLibrary,
  type RecordSheet,
  type RecordSheetDefinition,
} from '@candela/shared';
import { adminOrganizationScope } from '../common/org-scope';
import { RecordConditionRow, RecordFolderRow, RecordSheetRow } from '../entities/device-records.entity';
import type { User } from '../entities/user.entity';
import type {
  CreateConditionDto,
  CreateFolderDto,
  CreateSheetDto,
  UpdateConditionDto,
  UpdateFolderDto,
  UpdateSheetDto,
} from './device-records.dto';

/** Library edits in one hospital run one at a time, so two moves cannot form a loop. */
const LIBRARY_LOCK_NS = 8715;

export const toCondition = (row: RecordConditionRow): RecordCondition => ({
  id: row.id,
  name: row.name,
  archived: Boolean(row.archivedAt),
});

export const toFolder = (row: RecordFolderRow): RecordFolder => ({
  id: row.id,
  parentId: row.parentId,
  name: row.name,
  forEveryone: row.forEveryone,
  conditionIds: row.conditionIds,
  archived: Boolean(row.archivedAt),
});

export const toSheet = (row: RecordSheetRow): RecordSheet => ({
  id: row.id,
  folderId: row.folderId,
  name: row.name,
  description: row.description,
  definition: row.definition,
  visibleToPatient: row.visibleToPatient,
  version: row.version,
  archived: Boolean(row.archivedAt),
  ownerDoctorId: row.ownerDoctorId,
});

export function readDefinition(input: unknown): RecordSheetDefinition {
  const result = parseRecordSheetDefinition(input);
  if (result.ok === false) throw new BadRequestException(result.error);
  return result.definition;
}

@Injectable()
export class DeviceRecordsLibraryService {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}

  private organizationOf(admin: User): string {
    const organizationId = adminOrganizationScope(admin);
    if (!organizationId) throw new BadRequestException('Sign in as a hospital administrator.');
    return organizationId;
  }

  private change<T>(organizationId: string, run: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.db.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [LIBRARY_LOCK_NS, organizationId]);
      return run(manager);
    });
  }

  async getLibrary(admin: User): Promise<RecordLibrary> {
    const organizationId = this.organizationOf(admin);
    const [conditions, folders, sheets] = await Promise.all([
      this.db.manager.find(RecordConditionRow, { where: { organizationId }, order: { name: 'ASC' } }),
      this.db.manager.find(RecordFolderRow, { where: { organizationId }, order: { name: 'ASC' } }),
      this.db.manager.find(RecordSheetRow, {
        where: { organizationId, ownerDoctorId: IsNull() },
        order: { name: 'ASC' },
      }),
    ]);
    return { conditions: conditions.map(toCondition), folders: folders.map(toFolder), sheets: sheets.map(toSheet) };
  }

  private async assertConditionNameFree(manager: EntityManager, organizationId: string, name: string, exceptId?: string) {
    const active = await manager.find(RecordConditionRow, { where: { organizationId, archivedAt: IsNull() } });
    if (active.some((row) => row.id !== exceptId && row.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException(`"${name}" already exists.`);
    }
  }

  createCondition(admin: User, dto: CreateConditionDto): Promise<RecordCondition> {
    const organizationId = this.organizationOf(admin);
    return this.change(organizationId, async (manager) => {
      await this.assertConditionNameFree(manager, organizationId, dto.name);
      return toCondition(await manager.save(manager.create(RecordConditionRow, { organizationId, name: dto.name })));
    });
  }

  updateCondition(admin: User, id: string, dto: UpdateConditionDto): Promise<RecordCondition> {
    const organizationId = this.organizationOf(admin);
    return this.change(organizationId, async (manager) => {
      const row = await manager.findOne(RecordConditionRow, { where: { id, organizationId } });
      if (!row) throw new NotFoundException('Condition not found.');
      if (dto.name !== undefined) row.name = dto.name;
      if (dto.archived !== undefined) row.archivedAt = dto.archived ? (row.archivedAt ?? new Date()) : null;
      if (!row.archivedAt) await this.assertConditionNameFree(manager, organizationId, row.name, row.id);
      return toCondition(await manager.save(row));
    });
  }

  private async assertConditions(manager: EntityManager, organizationId: string, ids: string[]) {
    if (ids.length === 0) return;
    if ((await manager.count(RecordConditionRow, { where: { organizationId, id: In(ids) } })) !== ids.length) {
      throw new BadRequestException('Choose conditions from your hospital.');
    }
  }

  private foldersOf(manager: EntityManager, organizationId: string): Promise<RecordFolderRow[]> {
    return manager.find(RecordFolderRow, { where: { organizationId } });
  }

  createFolder(admin: User, dto: CreateFolderDto): Promise<RecordFolder> {
    const organizationId = this.organizationOf(admin);
    return this.change(organizationId, async (manager) => {
      await this.assertConditions(manager, organizationId, dto.conditionIds ?? []);
      const row = manager.create(RecordFolderRow, {
        organizationId,
        parentId: null,
        name: dto.name,
        forEveryone: dto.forEveryone ?? false,
        conditionIds: dto.conditionIds ?? [],
      });
      if (dto.parentId) this.place(row, dto.parentId, (await this.foldersOf(manager, organizationId)).map(toFolder));
      return toFolder(await manager.save(row));
    });
  }

  updateFolder(admin: User, id: string, dto: UpdateFolderDto): Promise<RecordFolder> {
    const organizationId = this.organizationOf(admin);
    return this.change(organizationId, async (manager) => {
      const rows = await this.foldersOf(manager, organizationId);
      const row = rows.find((item) => item.id === id);
      if (!row) throw new NotFoundException('Folder not found.');
      if (dto.name !== undefined) row.name = dto.name;
      if (dto.forEveryone !== undefined) row.forEveryone = dto.forEveryone;
      if (dto.conditionIds !== undefined) {
        await this.assertConditions(manager, organizationId, dto.conditionIds);
        row.conditionIds = dto.conditionIds;
      }
      if (dto.archived !== undefined) row.archivedAt = dto.archived ? (row.archivedAt ?? new Date()) : null;
      if (dto.parentId !== undefined && dto.parentId !== row.parentId) {
        this.place(row, dto.parentId, rows.map(toFolder));
      }
      return toFolder(await manager.save(row));
    });
  }

  private place(row: RecordFolderRow, parentId: string | null, folders: RecordFolder[]) {
    if (parentId === null) {
      row.parentId = null;
      return;
    }
    const path = recordFolderPath(folders, parentId);
    if (path.length === 0) throw new BadRequestException('Choose a folder from your hospital.');
    if (row.id && path.some((folder) => folder.id === row.id)) {
      throw new BadRequestException('A folder cannot go inside itself.');
    }
    const below = row.id
      ? Math.max(
          ...folders.map((folder) => {
            const at = recordFolderPath(folders, folder.id).findIndex((item) => item.id === row.id);
            return at + 1;
          }),
        )
      : 1;
    if (path.length + below > RECORD_LIMITS.folderDepth) {
      throw new BadRequestException(`Folders can be up to ${RECORD_LIMITS.folderDepth} levels deep.`);
    }
    row.parentId = parentId;
  }

  createSharedSheet(admin: User, dto: CreateSheetDto): Promise<RecordSheet> {
    return this.createSheet(this.organizationOf(admin), null, dto);
  }

  updateSharedSheet(admin: User, id: string, dto: UpdateSheetDto): Promise<RecordSheet> {
    return this.updateSheet(this.organizationOf(admin), null, id, dto);
  }

  private async assertOpenFolder(manager: EntityManager, organizationId: string, folderId: string) {
    const folders = (await this.foldersOf(manager, organizationId)).map(toFolder);
    const path = recordFolderPath(folders, folderId);
    if (path.length === 0 || path.some((folder) => folder.archived)) {
      throw new BadRequestException('Choose an open folder.');
    }
  }

  createSheet(organizationId: string, ownerDoctorId: string | null, dto: CreateSheetDto): Promise<RecordSheet> {
    const definition = readDefinition(dto.definition);
    return this.change(organizationId, async (manager) => {
      await this.assertOpenFolder(manager, organizationId, dto.folderId);
      return toSheet(
        await manager.save(
          manager.create(RecordSheetRow, {
            organizationId,
            ownerDoctorId,
            folderId: dto.folderId,
            name: dto.name,
            description: dto.description || null,
            definition,
            visibleToPatient: dto.visibleToPatient,
          }),
        ),
      );
    });
  }

  updateSheet(
    organizationId: string,
    ownerDoctorId: string | null,
    id: string,
    dto: UpdateSheetDto,
  ): Promise<RecordSheet> {
    const definition = dto.definition === undefined ? undefined : readDefinition(dto.definition);
    return this.change(organizationId, async (manager) => {
      const row = await manager.findOne(RecordSheetRow, {
        where: { id, organizationId, ownerDoctorId: ownerDoctorId ?? IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row) throw new NotFoundException('Sheet not found.');
      if (row.version !== dto.version) {
        throw new ConflictException('Someone else changed this sheet. Reload it and try again.');
      }
      if (definition) {
        const conflict = recordFieldTypeConflict(row.definition.fields, definition.fields);
        if (conflict) throw new BadRequestException(conflict);
        row.definition = definition;
      }
      if (dto.folderId !== undefined && dto.folderId !== row.folderId) {
        await this.assertOpenFolder(manager, organizationId, dto.folderId);
        row.folderId = dto.folderId;
      }
      if (dto.name !== undefined) row.name = dto.name;
      if (dto.description !== undefined) row.description = dto.description || null;
      if (dto.visibleToPatient !== undefined) row.visibleToPatient = dto.visibleToPatient;
      if (dto.archived !== undefined) row.archivedAt = dto.archived ? (row.archivedAt ?? new Date()) : null;
      row.version += 1;
      return toSheet(await manager.save(row));
    });
  }
}
