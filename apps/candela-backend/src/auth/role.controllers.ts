import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service';
import { CaseloadAnalyticsQueryDto, DoctorAnalyticsService } from '../auth/doctor-analytics.service';
import { DoctorCaseloadService } from '../auth/doctor-caseload.service';
import { DoctorDashboardService } from '../auth/doctor-dashboard.service';
import { EmergencyAuditService } from '../audit/emergency-audit.service';
import { PatientInsightsService } from './patient-insights.service';
import { PrescriptionAnalyticsService, PrescriptionPeriodQueryDto } from '../prescriptions/prescription-analytics.service';
import { CreateAccountDto, CreatePatientDto, AddPrescriptionDto, GamesPerDayDto, UpdateDoctorDto } from '../auth/dto';
import { isTherapyModuleId } from '../common/catalog';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/decorators';
import { readEmergencyReason, requireEmergencyReason } from '../common/emergency-access';
import { User } from '../entities/user.entity';
import { hospitalOf } from '../common/org-scope';
import { RepairPatientOrganizationDto } from '../docid/docid.dto';
import { MembershipsService } from '../memberships/memberships.service';
import { requireOrganizationScopeHeader } from '../memberships/organization-scope';
import { LogsRecordAccess } from '../record-access/record-access.interceptor';
import { ProfilesService } from '../profiles/profiles.service';

/** Hospital administrators only. Super Admin must not see who works at or attends a hospital. */
@Controller('api/admin')
@Roles('admin')
export class AdminController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(EmergencyAuditService) private readonly emergencyAudit: EmergencyAuditService,
  ) {}

  @Post('doctors')
  createDoctor(@CurrentUser() user: User, @Body() dto: CreateAccountDto) {
    return this.auth.createDoctor(dto, user.id, hospitalOf(user));
  }

  @Get('doctors')
  listDoctors(@CurrentUser() user: User) {
    return this.auth.listDoctors(hospitalOf(user));
  }

  @Post('doctors/:id/invitations/resend')
  resendDoctorInvitation(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.auth.resendDoctorInvitation(user, id, hospitalOf(user));
  }

  /** Always refused. Kept so installed clients get a clear message. */
  @Patch('doctors/:id')
  updateDoctor(@Param('id') _id: string, @Body() _dto: UpdateDoctorDto) {
    return this.auth.updateDoctor();
  }

  /** The one Super Admin route here: a doctor's account belongs to no single hospital. */
  @Delete('doctors/:id')
  @Roles('super_admin')
  deleteDoctor(@CurrentUser() user: User, @Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.emergencyAudit.run(
      {
        actor: user,
        resourceType: 'doctor',
        resourceId: id,
        action: 'delete_doctor',
        reason: requireEmergencyReason(user, readEmergencyReason(req)),
      },
      () => this.auth.deleteDoctor(user, id),
    );
  }

  @Get('patients')
  listPatients(@CurrentUser() user: User) {
    return this.auth.listAllPatients(hospitalOf(user));
  }

  /** Ownership repair — admin may only set their own organisation; no primary fallback. */
  @Post('patients/:patientId/organization')
  repairPatientOrganization(
    @CurrentUser() user: User,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body() dto: RepairPatientOrganizationDto,
  ) {
    return this.memberships.repairPatientOrganization(user, patientId, dto.organizationId);
  }

  @Post('patients/:patientId/invitations/resend')
  resendPatientInvitation(@CurrentUser() user: User, @Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.auth.resendPatientInvitation(user, patientId);
  }
}

@Controller('api/doctors/me')
@Roles('doctor')
export class DoctorController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(DoctorAnalyticsService) private readonly doctorAnalytics: DoctorAnalyticsService,
    @Inject(DoctorDashboardService) private readonly dashboard: DoctorDashboardService,
    @Inject(DoctorCaseloadService) private readonly caseloads: DoctorCaseloadService,
    @Inject(PrescriptionAnalyticsService) private readonly prescriptionAnalytics: PrescriptionAnalyticsService,
    @Inject(PatientInsightsService) private readonly patientInsights: PatientInsightsService,
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
  ) {}

  @Get('analytics/caseload')
  getCaseloadAnalytics(
    @CurrentUser() user: User,
    @Query() query: CaseloadAnalyticsQueryDto,
  ) {
    return this.doctorAnalytics.getCaseload(user.id, query);
  }

  @Get('caseload')
  caseload(@CurrentUser() user: User, @Query('timeZone') timeZone?: string) {
    return this.caseloads.caseload(user.id, timeZone);
  }

  @Get('insights')
  insights(@CurrentUser() user: User, @Query('timeZone') timeZone?: string) {
    return this.caseloads.insights(user.id, timeZone);
  }

  @Get('recent-practice')
  recentPractice(@CurrentUser() user: User, @Query('days') days?: string, @Query('timeZone') timeZone?: string) {
    return this.caseloads.recentPractice(user.id, days, timeZone);
  }

  @Get('recent-practice/:patientId')
  patientPractice(
    @CurrentUser() user: User,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query('days') days?: string,
    @Query('timeZone') timeZone?: string,
  ) {
    return this.caseloads.patientPractice(user.id, patientId, days, timeZone);
  }

  @Get('dashboard-summary')
  getDashboardSummary(@CurrentUser() user: User, @Query('timeZone') timeZone?: string) {
    return this.dashboard.getSummary(user.id, timeZone);
  }

  @Post('patients')
  createPatient(@CurrentUser() user: User, @Req() req: Request, @Body() dto: CreatePatientDto) {
    const organizationId = requireOrganizationScopeHeader(req);
    return this.auth.createDoctorPatient(user.id, dto, organizationId);
  }

  @Post('patients/:patientId/invitations/resend')
  resendPatientInvitation(@CurrentUser() user: User, @Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.auth.resendPatientInvitation(user, patientId);
  }

  @Get('patients/:patientId/profile')
  @LogsRecordAccess('profile')
  getPatientProfile(@CurrentUser() user: User, @Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.profiles.getPatientProfileForDoctor(user.id, patientId);
  }

  @Get('patients')
  listPatients(@CurrentUser() user: User) {
    return this.auth.listDoctorPatients(user.id);
  }

  @Get('patients/:patientId/assignments')
  @LogsRecordAccess('profile')
  getPatientAssignments(@CurrentUser() user: User, @Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.doctorAnalytics.getPatientAssignments(user.id, patientId);
  }

  @Get('patients/:patientId/prescription-analytics')
  @LogsRecordAccess('results')
  async readPrescriptionAnalytics(
    @CurrentUser() user: User,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: PrescriptionPeriodQueryDto,
  ) {
    const analytics = await this.prescriptionAnalytics.forDoctor(user.id, patientId, query);
    if (!analytics) {
      throw new NotFoundException('Spark not found');
    }
    return analytics;
  }

  @Get('patients/:patientId/game-analytics')
  @LogsRecordAccess('results')
  async getPatientGameAnalytics(
    @CurrentUser() user: User,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query('game') game?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('timeZone') timeZone?: string,
  ) {
    const analytics = await this.patientInsights.forGame(user.id, patientId, { game, from, to, timeZone });
    if (!analytics) {
      throw new NotFoundException('Spark not found');
    }
    return analytics;
  }

  @Get('patients/:patientId/insights')
  @LogsRecordAccess('results')
  async getPatientInsights(
    @CurrentUser() user: User,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query('days') days?: string,
    @Query('timeZone') timeZone?: string,
  ) {
    const insights = await this.patientInsights.forDoctor(user.id, patientId, days, timeZone);
    if (!insights) {
      throw new NotFoundException('Spark not found');
    }
    return insights;
  }

  @Get('patients/:id')
  @LogsRecordAccess('profile')
  async getPatient(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    const patient = await this.auth.getOwnedPatient(user.id, id);
    if (!patient) {
      throw new NotFoundException('Spark not found');
    }
    return patient;
  }

  @Post('patients/:patientId/prescriptions')
  async addPrescription(
    @CurrentUser() user: User,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body() body: AddPrescriptionDto,
  ) {
    if (!body?.moduleId || !isTherapyModuleId(body.moduleId)) {
      throw new BadRequestException(`Unknown therapy module: ${body?.moduleId ?? '(missing)'}`);
    }
    const patient = await this.auth.addPrescription(user.id, patientId, body.moduleId, body.levels);
    if (!patient) {
      throw new NotFoundException('Spark not found');
    }
    return patient;
  }

  @Put('patients/:patientId/games-per-day')
  async setGamesPerDay(
    @CurrentUser() user: User,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body() body: GamesPerDayDto,
  ) {
    const patient = await this.auth.setGamesPerDay(user.id, patientId, body.gamesPerDay);
    if (!patient) {
      throw new NotFoundException('Spark not found');
    }
    return patient;
  }

  @Delete('patients/:patientId/prescriptions/:moduleId')
  async removePrescription(
    @CurrentUser() user: User,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('moduleId') moduleId: string,
  ) {
    const patient = await this.auth.removePrescription(user.id, patientId, moduleId);
    if (!patient) {
      throw new NotFoundException('Spark not found');
    }
    return patient;
  }
}

@Controller('api/me')
export class MeController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(PrescriptionAnalyticsService) private readonly prescriptionAnalytics: PrescriptionAnalyticsService,
    @Inject(DoctorAnalyticsService) private readonly analytics: DoctorAnalyticsService,
  ) {}

  @Get()
  me(@CurrentUser() user: User) {
    return this.auth.getSession(user);
  }

  @Get('prescription-practice')
  prescriptionPractice(@CurrentUser() user: User, @Query() query: PrescriptionPeriodQueryDto) {
    return this.prescriptionAnalytics.forPatient(user, query);
  }

  @Get('plan-changes')
  @Roles('patient')
  planChanges(@CurrentUser() user: User) {
    return this.analytics.getOwnPlanChanges(user.id);
  }

  @Get('modules')
  async modules(@CurrentUser() user: User) {
    const session = await this.auth.getSession(user);
    return { allowedModuleIds: session.allowedModuleIds };
  }
}
