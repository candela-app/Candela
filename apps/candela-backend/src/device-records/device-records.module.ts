import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DEVICE_RECORD_ENTITIES } from '../entities/device-records.entity';
import { MembershipsModule } from '../memberships/memberships.module';
import {
  AdminDeviceRecordsController,
  DoctorDeviceRecordsController,
  PatientDeviceRecordsController,
} from './device-records.controller';
import { DeviceRecordsLibraryService } from './device-records-library.service';
import { DeviceRecordsService } from './device-records.service';

@Module({
  imports: [TypeOrmModule.forFeature(DEVICE_RECORD_ENTITIES), MembershipsModule],
  controllers: [AdminDeviceRecordsController, DoctorDeviceRecordsController, PatientDeviceRecordsController],
  providers: [DeviceRecordsLibraryService, DeviceRecordsService],
})
export class DeviceRecordsModule {}
