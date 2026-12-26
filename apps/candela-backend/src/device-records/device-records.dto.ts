import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type { RecordEntryStatus } from '@candela/shared';
import { Trim } from '../common/trim.decorator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Unlike IsOptional, a missing key is fine but null is still checked. */
const IfSent = () => ValidateIf((_object, value) => value !== undefined);

export class CreateConditionDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;
}

export class UpdateConditionDto {
  @IfSent()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IfSent()
  @IsBoolean()
  archived?: boolean;
}

export class CreateFolderDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @IfSent()
  @IsBoolean()
  forEveryone?: boolean;

  @IfSent()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  conditionIds?: string[];
}

export class UpdateFolderDto {
  @IfSent()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @IfSent()
  @IsBoolean()
  forEveryone?: boolean;

  @IfSent()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  conditionIds?: string[];

  @IfSent()
  @IsBoolean()
  archived?: boolean;
}

export class CreateSheetDto {
  @IsUUID()
  folderId: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  /** Checked in full by parseRecordSheetDefinition. */
  @IsObject()
  definition: Record<string, unknown>;

  @IsBoolean()
  visibleToPatient: boolean;
}

export class UpdateSheetDto {
  /** The version being edited. A newer saved version is never overwritten. */
  @IsInt()
  version: number;

  @IfSent()
  @IsUUID()
  folderId?: string;

  @IfSent()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IfSent()
  @IsObject()
  definition?: Record<string, unknown>;

  @IfSent()
  @IsBoolean()
  visibleToPatient?: boolean;

  @IfSent()
  @IsBoolean()
  archived?: boolean;
}

export class PatientConditionDto {
  @IsUUID()
  conditionId: string;

  @IsOptional()
  @Matches(DATE)
  startedOn?: string | null;
}

export class SetPatientConditionsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique((item: PatientConditionDto) => item?.conditionId)
  @ValidateNested({ each: true })
  @Type(() => PatientConditionDto)
  conditions: PatientConditionDto[];
}

export class SetPatientFoldersDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  folderIds: string[];
}

export class CorrectEntryDto {
  @Matches(DATE, { message: 'Enter the test date.' })
  testedOn: string;

  @IsOptional()
  @Matches(TIME, { message: 'Enter the time as HH:MM.' })
  testedTime?: string | null;

  @IsBoolean()
  dateApproximate: boolean;

  @IsIn(['completed', 'incomplete', 'missed'])
  status: RecordEntryStatus;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  statusReason?: string | null;

  /** Checked against the sheet's fields by parseRecordValues. */
  @IsObject()
  values: Record<string, unknown>;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class CreateEntryDto extends CorrectEntryDto {
  @IsUUID()
  id: string;

  @IsInt()
  sheetVersion: number;
}
