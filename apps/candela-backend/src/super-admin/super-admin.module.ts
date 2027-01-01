import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmergencyAuditModule } from '../audit/emergency-audit.module';
import { AuthModule } from '../auth/auth.module';
import { DisabledGame } from '../entities/disabled-game.entity';
import { Employee } from '../entities/employee.entity';
import { PatientFollowUp } from '../entities/patient-follow-up.entity';
import { StaffRole } from '../entities/staff-role.entity';
import { HospitalAdminModule } from '../hospital-admin/hospital-admin.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { PlatformAccountsService } from './platform-accounts.service';
import { PlatformInsightsService } from './platform-insights.service';
import { PlatformPatientsService } from './platform-patients.service';
import { PlatformReportsService } from './platform-reports.service';
import { SuperAdminController } from './super-admin.controller';
import { SuperAdminService } from './super-admin.service';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';

@Module({
  // Entities listed nowhere else must be here, or the running app does not know them.
  imports: [
    TypeOrmModule.forFeature([PatientFollowUp, DisabledGame, Employee, StaffRole]),
    MembershipsModule,
    EmergencyAuditModule,
    HospitalAdminModule,
    forwardRef(() => AuthModule),
  ],
  controllers: [SuperAdminController, TeamController],
  providers: [
    SuperAdminService,
    PlatformPatientsService,
    PlatformAccountsService,
    PlatformReportsService,
    PlatformInsightsService,
    TeamService,
  ],
})
export class SuperAdminModule {}
