import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { HistoricalRecordsModule } from '../entities/historical-records.module';
import { AdministratorsService } from './administrators.service';
import { HospitalAdminController } from './hospital-admin.controller';
import { HospitalReportsService } from './hospital-reports.service';

@Module({
  imports: [HistoricalRecordsModule, forwardRef(() => AuthModule)],
  controllers: [HospitalAdminController],
  providers: [HospitalReportsService, AdministratorsService],
  exports: [AdministratorsService],
})
export class HospitalAdminModule {}
