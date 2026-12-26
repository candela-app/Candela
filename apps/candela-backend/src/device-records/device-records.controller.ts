import { Body, Controller, Delete, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/decorators';
import { User } from '../entities/user.entity';
import { LogsRecordAccess } from '../record-access/record-access.interceptor';
import {
  CorrectEntryDto,
  CreateConditionDto,
  CreateEntryDto,
  CreateFolderDto,
  CreateSheetDto,
  SetPatientConditionsDto,
  SetPatientFoldersDto,
  UpdateConditionDto,
  UpdateFolderDto,
  UpdateSheetDto,
} from './device-records.dto';
import { DeviceRecordsLibraryService } from './device-records-library.service';
import { DeviceRecordsService } from './device-records.service';

const Id = (name: string) => Param(name, ParseUUIDPipe);

/** Hospital admins set up the library. They never see patient results here. */
@Controller('api/admin/device-records')
@Roles('admin')
export class AdminDeviceRecordsController {
  constructor(@Inject(DeviceRecordsLibraryService) private readonly library: DeviceRecordsLibraryService) {}

  @Get()
  get(@CurrentUser() user: User) {
    return this.library.getLibrary(user);
  }

  @Post('conditions')
  createCondition(@CurrentUser() user: User, @Body() dto: CreateConditionDto) {
    return this.library.createCondition(user, dto);
  }

  @Patch('conditions/:id')
  updateCondition(@CurrentUser() user: User, @Id('id') id: string, @Body() dto: UpdateConditionDto) {
    return this.library.updateCondition(user, id, dto);
  }

  @Post('folders')
  createFolder(@CurrentUser() user: User, @Body() dto: CreateFolderDto) {
    return this.library.createFolder(user, dto);
  }

  @Patch('folders/:id')
  updateFolder(@CurrentUser() user: User, @Id('id') id: string, @Body() dto: UpdateFolderDto) {
    return this.library.updateFolder(user, id, dto);
  }

  @Post('sheets')
  createSheet(@CurrentUser() user: User, @Body() dto: CreateSheetDto) {
    return this.library.createSharedSheet(user, dto);
  }

  @Patch('sheets/:id')
  updateSheet(@CurrentUser() user: User, @Id('id') id: string, @Body() dto: UpdateSheetDto) {
    return this.library.updateSharedSheet(user, id, dto);
  }
}

@Controller('api/doctors/me/device-records')
@Roles('doctor')
@LogsRecordAccess('device_records')
export class DoctorDeviceRecordsController {
  constructor(@Inject(DeviceRecordsService) private readonly records: DeviceRecordsService) {}

  @Get('patients/:patientId')
  overview(@CurrentUser() user: User, @Id('patientId') patientId: string) {
    return this.records.overviewForDoctor(user.id, patientId);
  }

  @Put('patients/:patientId/conditions')
  setConditions(@CurrentUser() user: User, @Id('patientId') patientId: string, @Body() dto: SetPatientConditionsDto) {
    return this.records.setConditions(user.id, patientId, dto);
  }

  @Put('patients/:patientId/folders')
  setFolders(@CurrentUser() user: User, @Id('patientId') patientId: string, @Body() dto: SetPatientFoldersDto) {
    return this.records.setExtraFolders(user.id, patientId, dto);
  }

  @Get('patients/:patientId/sheets/:sheetId')
  sheet(@CurrentUser() user: User, @Id('patientId') patientId: string, @Id('sheetId') sheetId: string) {
    return this.records.sheetForDoctor(user.id, patientId, sheetId);
  }

  @Post('patients/:patientId/sheets')
  createSheet(@CurrentUser() user: User, @Id('patientId') patientId: string, @Body() dto: CreateSheetDto) {
    return this.records.createOwnSheet(user.id, patientId, dto);
  }

  @Patch('patients/:patientId/sheets/:sheetId')
  updateSheet(
    @CurrentUser() user: User,
    @Id('patientId') patientId: string,
    @Id('sheetId') sheetId: string,
    @Body() dto: UpdateSheetDto,
  ) {
    return this.records.updateOwnSheet(user.id, patientId, sheetId, dto);
  }

  /** The doctor's other patients whose folders include this sheet, for "Save and next patient". */
  @Get('patients/:patientId/sheets/:sheetId/patients')
  sheetPatients(@CurrentUser() user: User, @Id('patientId') patientId: string, @Id('sheetId') sheetId: string) {
    return this.records.patientsForSheet(user.id, patientId, sheetId);
  }

  @Post('patients/:patientId/sheets/:sheetId/entries')
  createEntry(
    @CurrentUser() user: User,
    @Id('patientId') patientId: string,
    @Id('sheetId') sheetId: string,
    @Body() dto: CreateEntryDto,
  ) {
    return this.records.createEntry(user.id, patientId, sheetId, dto);
  }

  @Patch('patients/:patientId/entries/:entryId')
  correctEntry(
    @CurrentUser() user: User,
    @Id('patientId') patientId: string,
    @Id('entryId') entryId: string,
    @Body() dto: CorrectEntryDto,
  ) {
    return this.records.correctEntry(user.id, patientId, entryId, dto);
  }

  @Delete('patients/:patientId/entries/:entryId')
  removeEntry(@CurrentUser() user: User, @Id('patientId') patientId: string, @Id('entryId') entryId: string) {
    return this.records.removeEntry(user.id, patientId, entryId);
  }

  @Get('patients/:patientId/entries/:entryId/changes')
  changes(@CurrentUser() user: User, @Id('patientId') patientId: string, @Id('entryId') entryId: string) {
    return this.records.entryChanges(user.id, patientId, entryId);
  }
}

/** Patients read only the sheets marked "Show to patient". */
@Controller('api/me/device-records')
@Roles('patient')
export class PatientDeviceRecordsController {
  constructor(@Inject(DeviceRecordsService) private readonly records: DeviceRecordsService) {}

  @Get()
  list(@CurrentUser() user: User) {
    return this.records.listForPatient(user.id);
  }

  @Get('sheets/:sheetId')
  sheet(@CurrentUser() user: User, @Id('sheetId') sheetId: string) {
    return this.records.sheetForPatient(user.id, sheetId);
  }
}
