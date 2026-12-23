import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmergencyReassignmentObligation } from './emergency-reassignment-obligation.entity';
import { OrganizationAuditLog } from './organization-audit-log.entity';
import { PatientAssignmentHistory } from './patient-assignment-history.entity';
import { PatientAssignmentHistoryService } from '../historical-records/patient-assignment-history.service';
import { OrganizationAuditService } from '../historical-records/organization-audit.service';

/** Registers schema-only entities with Nest's autoLoadEntities runtime datasource. */
@Module({
  imports: [TypeOrmModule.forFeature([
    PatientAssignmentHistory,
    OrganizationAuditLog,
    EmergencyReassignmentObligation,
  ])],
  providers: [PatientAssignmentHistoryService, OrganizationAuditService],
  exports: [PatientAssignmentHistoryService, OrganizationAuditService],
})
export class HistoricalRecordsModule {}
