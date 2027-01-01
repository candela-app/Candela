import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service';
import { CreateOrganizationDto } from '../auth/dto';
import { EmergencyAuditService, type EmergencyAuditInput } from '../audit/emergency-audit.service';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles, StaffCan } from '../common/decorators';
import { readEmergencyReason, requireEmergencyReason } from '../common/emergency-access';
import { maySeeContact } from '../common/staff-access';
import { RepairPatientOrganizationDto } from '../docid/docid.dto';
import { User } from '../entities/user.entity';
import { AdministratorsService } from '../hospital-admin/administrators.service';
import { AddAdministratorDto } from '../hospital-admin/hospital-admin.dto';
import { MembershipsService } from '../memberships/memberships.service';
import { PlatformAccountsService } from './platform-accounts.service';
import { PlatformInsightsService } from './platform-insights.service';
import { PlatformPatientsService } from './platform-patients.service';
import { PlatformReportsService } from './platform-reports.service';
import { AuditLogQueryDto, CreateFollowUpDto } from './super-admin.dto';
import { SuperAdminService } from './super-admin.service';

type AuditTarget = Pick<EmergencyAuditInput, 'action' | 'resourceType' | 'resourceId' | 'organizationId' | 'notifyHospitalAdmins'>;

/**
 * Open to Super Admin, and to employees only where `StaffCan` names a page their role allows.
 * Platform totals and basic hospital details need no reason. Anything that shows people's
 * details or changes something for them needs a reason, and is recorded with it.
 */
@Controller('api/super-admin')
@Roles('super_admin')
export class SuperAdminController {
  constructor(
    @Inject(SuperAdminService) private readonly superAdmin: SuperAdminService,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(EmergencyAuditService) private readonly audit: EmergencyAuditService,
    @Inject(PlatformPatientsService) private readonly platformPatients: PlatformPatientsService,
    @Inject(PlatformAccountsService) private readonly accounts: PlatformAccountsService,
    @Inject(PlatformReportsService) private readonly reports: PlatformReportsService,
    @Inject(PlatformInsightsService) private readonly insights: PlatformInsightsService,
    @Inject(AdministratorsService) private readonly administrators: AdministratorsService,
  ) {}

  private withReason<T>(actor: User, req: Request, target: AuditTarget, action: () => Promise<T>): Promise<T> {
    const reason = requireEmergencyReason(actor, readEmergencyReason(req));
    return this.audit.run({ ...target, actor, reason }, action);
  }

  /** Employees open lists all day for calls, so theirs is recorded without typing a reason. */
  private openList<T>(actor: User, req: Request, target: AuditTarget, action: () => Promise<T>): Promise<T> {
    if (actor.role !== 'employee') return this.withReason(actor, req, target, action);
    return this.audit.run({ ...target, actor, reason: readEmergencyReason(req).slice(0, 2000) || null }, action);
  }

  @Get('metrics')
  @StaffCan('subscriptions')
  getMetrics() {
    return this.reports.metrics();
  }

  @Get('activity')
  @StaffCan('activity')
  getActivity(@Query('timeZone') timeZone?: string) {
    return this.reports.activity(timeZone);
  }

  /** Totals only, so it needs no reason. Seeing who is behind a number does. */
  @Get('insights')
  @StaffCan('insights')
  getInsights(@Query('timeZone') timeZone?: string) {
    return this.insights.insights(timeZone);
  }

  @Get('audit-logs')
  listAuditLogs(@Query() query: AuditLogQueryDto) {
    return this.reports.auditLogs(query);
  }

  @Get('settings')
  getSettings() {
    return this.reports.settings();
  }

  @Get('trials')
  @StaffCan('subscriptions')
  listTrials(@CurrentUser() user: User, @Req() req: Request) {
    return this.openList(user, req, { action: 'list_trials', resourceType: 'trials' }, () => this.reports.trials(user));
  }

  @Get('organizations')
  @StaffCan('hospitals')
  listOrganizations(@CurrentUser() user: User) {
    return this.superAdmin.listOrganizations(user);
  }

  @Get('organizations/:id')
  @StaffCan('hospitals')
  getOrganization(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.superAdmin.getOrganization(user, id);
  }

  /** Routine, so it is recorded without asking for a reason. */
  @Post('organizations')
  @StaffCan('hospitals', 'manage')
  async createOrganization(@CurrentUser() user: User, @Body() dto: CreateOrganizationDto) {
    const created = await this.superAdmin.createOrganization(dto);
    await this.audit.record({
      actor: user,
      organizationId: created.id,
      resourceType: 'organization',
      resourceId: created.id,
      action: 'create_organization',
      reason: null,
      outcome: 'success',
    });
    return created;
  }

  /** Routine, so it is recorded without asking for a reason. */
  @Post('organizations/:id/invitations/resend')
  @StaffCan('hospitals', 'manage')
  resendAdminInvitation(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.audit.run(
      {
        actor: user,
        organizationId: id,
        resourceType: 'organization',
        resourceId: id,
        action: 'resend_admin_invitation',
        reason: null,
      },
      () => this.superAdmin.resendAdminInvitation(id),
    );
  }

  /** Only for a hospital without one. Routine, so it is recorded without asking for a reason. */
  @Post('organizations/:id/administrators')
  @StaffCan('hospitals', 'manage')
  addAdministrator(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddAdministratorDto,
  ) {
    return this.audit.run(
      {
        actor: user,
        organizationId: id,
        resourceType: 'organization',
        resourceId: id,
        action: 'add_organization_admin',
        reason: null,
      },
      () => this.administrators.add(user, id, dto),
    );
  }

  /** Also emails the hospital's administrators. */
  @Post('organizations/:id/pause')
  @StaffCan('hospitals', 'manage')
  @HttpCode(200)
  pauseOrganization(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.setPaused(user, id, true, req);
  }

  @Post('organizations/:id/resume')
  @StaffCan('hospitals', 'manage')
  @HttpCode(200)
  resumeOrganization(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.setPaused(user, id, false, req);
  }

  private setPaused(user: User, id: string, paused: boolean, req: Request) {
    return this.withReason(
      user,
      req,
      {
        organizationId: id,
        resourceType: 'organization',
        resourceId: id,
        action: paused ? 'pause_organization' : 'resume_organization',
        notifyHospitalAdmins: true,
      },
      () => this.superAdmin.setOrganizationPaused(id, paused),
    );
  }

  @Get('games')
  @StaffCan('games')
  async listGames() {
    return { disabledModuleIds: await this.superAdmin.disabledGames() };
  }

  @Post('games/:moduleId/turn-off')
  @StaffCan('games', 'manage')
  @HttpCode(200)
  turnGameOff(@CurrentUser() user: User, @Param('moduleId') moduleId: string, @Req() req: Request) {
    return this.setGameOn(user, moduleId, false, req);
  }

  @Post('games/:moduleId/turn-on')
  @StaffCan('games', 'manage')
  @HttpCode(200)
  turnGameOn(@CurrentUser() user: User, @Param('moduleId') moduleId: string, @Req() req: Request) {
    return this.setGameOn(user, moduleId, true, req);
  }

  private setGameOn(user: User, moduleId: string, on: boolean, req: Request) {
    return this.withReason(
      user,
      req,
      { action: on ? 'turn_on_game' : 'turn_off_game', resourceType: 'game', resourceId: moduleId.slice(0, 64) },
      async () => ({ disabledModuleIds: await this.superAdmin.setGameOn(user, moduleId, on) }),
    );
  }

  /** The searched text is not recorded, because it is usually someone's name or email. */
  @Get('accounts')
  @StaffCan('accounts')
  searchAccounts(@CurrentUser() user: User, @Req() req: Request, @Query('q') q?: string) {
    return this.openList(user, req, { action: 'search_accounts', resourceType: 'accounts' }, () => this.accounts.search(user, q));
  }

  @Post('accounts/:id/password-reset')
  @StaffCan('accounts', 'manage')
  @HttpCode(200)
  sendPasswordReset(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.onAccount(user, id, req, 'send_password_reset', (account) => this.auth.sendPasswordReset(account));
  }

  @Post('accounts/:id/invitations/resend')
  @StaffCan('accounts', 'manage')
  @HttpCode(200)
  resendInvitation(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.onAccount(user, id, req, 'resend_account_invitation', (account) =>
      this.accounts.resendInvitation(user, account),
    );
  }

  @Post('accounts/:id/sign-out')
  @StaffCan('accounts', 'manage')
  @HttpCode(200)
  signOutAccount(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.onAccount(user, id, req, 'sign_out_account', async (account) => {
      await this.auth.signOutEverywhere(account.id);
      return { ok: true };
    });
  }

  private async onAccount<T>(user: User, id: string, req: Request, action: string, run: (account: User) => Promise<T>) {
    const account = await this.accounts.find(user, id);
    return this.withReason(user, req, { action, resourceType: account.role, resourceId: id }, () => run(account));
  }

  /** Names and phone numbers for follow-up calls. Never returns practice results. */
  @Get('patients')
  @StaffCan('patients')
  listPatients(@CurrentUser() user: User, @Req() req: Request) {
    return this.openList(user, req, { action: 'list_patients', resourceType: 'patients' }, () => this.platformPatients.list(maySeeContact(user)));
  }

  /** The saved call is its own record of who called and when, so it needs no separate reason. */
  @Post('patients/:patientId/follow-ups')
  @StaffCan('patients', 'manage')
  addFollowUp(
    @CurrentUser() user: User,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body() dto: CreateFollowUpDto,
  ) {
    return this.platformPatients.addFollowUp(user, patientId, dto);
  }

  /** Super Admin only. Also emails the hospital's administrators. */
  @Post('patients/:patientId/organization')
  repairPatientOrganization(
    @CurrentUser() user: User,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body() dto: RepairPatientOrganizationDto,
    @Req() req: Request,
  ) {
    return this.withReason(
      user,
      req,
      {
        organizationId: dto.organizationId,
        resourceType: 'patient',
        resourceId: patientId,
        action: 'repair_patient_organization',
        notifyHospitalAdmins: true,
      },
      () => this.memberships.repairPatientOrganization(user, patientId, dto.organizationId),
    );
  }
}
