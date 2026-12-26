import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/decorators';
import { hospitalOf } from '../common/org-scope';
import { User } from '../entities/user.entity';
import { AuditPageQueryDto } from '../super-admin/super-admin.dto';
import { AdministratorsService } from './administrators.service';
import { AddAdministratorDto } from './hospital-admin.dto';
import { HospitalReportsService } from './hospital-reports.service';

/** Hospital administrators only, and always their own hospital. */
@Controller('api/admin')
@Roles('admin')
export class HospitalAdminController {
  constructor(
    @Inject(HospitalReportsService) private readonly reports: HospitalReportsService,
    @Inject(AdministratorsService) private readonly administrators: AdministratorsService,
  ) {}

  @Get('invitations')
  invitations(@CurrentUser() user: User) {
    return this.reports.invitations(hospitalOf(user));
  }

  @Get('insights')
  insights(@CurrentUser() user: User, @Query('timeZone') timeZone?: string) {
    return this.reports.insights(hospitalOf(user), timeZone);
  }

  @Get('patient-activity')
  patientActivity(@CurrentUser() user: User, @Query('timeZone') timeZone?: string) {
    return this.reports.patientActivity(hospitalOf(user), timeZone);
  }

  @Get('monthly-report')
  monthlyReport(@CurrentUser() user: User, @Query('timeZone') timeZone?: string) {
    return this.reports.monthlyReport(hospitalOf(user), timeZone);
  }

  @Get('activity-log')
  activityLog(@CurrentUser() user: User, @Query() query: AuditPageQueryDto) {
    return this.reports.activityLog(hospitalOf(user), query.before);
  }

  @Get('administrators')
  listAdministrators(@CurrentUser() user: User) {
    return this.administrators.list(user, hospitalOf(user));
  }

  @Post('administrators')
  addAdministrator(@CurrentUser() user: User, @Body() dto: AddAdministratorDto) {
    return this.administrators.add(user, hospitalOf(user), dto);
  }

  @Post('administrators/:id/invitations/resend')
  @HttpCode(200)
  resendInvitation(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.administrators.resendInvitation(hospitalOf(user), id);
  }

  @Delete('administrators/:id')
  removeAdministrator(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.administrators.remove(user, hospitalOf(user), id);
  }
}
