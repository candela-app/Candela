import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { EmergencyAuditService } from '../audit/emergency-audit.service';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/decorators';
import { User } from '../entities/user.entity';
import { AddEmployeeDto, ChangeEmployeeRoleDto, DeleteRoleQueryDto, MakeInactiveDto, StaffRoleDto } from './team.dto';
import { TeamService } from './team.service';

/** No address here names a staff page, so an employee can never open one. Every change is recorded. */
@Controller('api/super-admin/team')
@Roles('super_admin')
export class TeamController {
  constructor(
    @Inject(TeamService) private readonly team: TeamService,
    @Inject(EmergencyAuditService) private readonly audit: EmergencyAuditService,
  ) {}

  @Get()
  list(@CurrentUser() user: User) {
    return this.team.list(user);
  }

  @Post('roles')
  async addRole(@CurrentUser() user: User, @Body() dto: StaffRoleDto) {
    const { role } = await this.team.saveRole(user, null, dto);
    await this.recordRole(user, 'create_staff_role', role.id, null, role);
    return role;
  }

  @Put('roles/:id')
  async changeRole(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffRoleDto) {
    const { before, role } = await this.team.saveRole(user, id, dto);
    await this.recordRole(user, 'update_staff_role', id, before, role);
    return role;
  }

  @Delete('roles/:id')
  async deleteRole(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Query() { moveTo }: DeleteRoleQueryDto) {
    const role = await this.team.deleteRole(user, id, moveTo);
    await this.recordRole(user, 'delete_staff_role', id, role, { name: role.name, moveTo: moveTo ?? null });
    return { ok: true };
  }

  @Post('employees')
  async addEmployee(@CurrentUser() user: User, @Body() dto: AddEmployeeDto) {
    const added = await this.team.add(user, dto);
    await this.audit.record({
      actor: user,
      action: 'add_employee',
      resourceType: 'employee',
      resourceId: added.id,
      reason: null,
      outcome: 'success',
      after: { roleId: dto.roleId },
    });
    return added;
  }

  @Put('employees/:id/role')
  setEmployeeRole(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeEmployeeRoleDto) {
    return this.onEmployee(user, id, 'change_employee_role', () => this.team.changeRole(user, id, dto.roleId), {
      roleId: dto.roleId,
    });
  }

  @Post('employees/:id/invitations/resend')
  @HttpCode(200)
  resendInvitation(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.onEmployee(user, id, 'resend_employee_invitation', () => this.team.resendInvitation(user, id));
  }

  @Post('employees/:id/inactive')
  @HttpCode(200)
  makeInactive(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MakeInactiveDto) {
    return this.onEmployee(user, id, 'make_employee_inactive', () => this.team.makeInactive(user, id, dto.callBacksTo), {
      callBacksTo: dto.callBacksTo ?? null,
    });
  }

  @Post('employees/:id/active')
  @HttpCode(200)
  makeActive(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.onEmployee(user, id, 'make_employee_active', () => this.team.makeActive(user, id));
  }

  private onEmployee<T>(actor: User, id: string, action: string, run: () => Promise<T>, after?: Record<string, unknown>) {
    return this.audit.run({ actor, action, resourceType: 'employee', resourceId: id, reason: null, after }, run);
  }

  private recordRole(actor: User, action: string, id: string, before: object | null, after: object) {
    return this.audit.record({
      actor,
      action,
      resourceType: 'staff_role',
      resourceId: id,
      reason: null,
      outcome: 'success',
      before: before as Record<string, unknown> | null,
      after: after as Record<string, unknown>,
    });
  }
}
