import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { staffCan } from '@candela/shared';
import { DataSource } from 'typeorm';
import type { User, UserRole } from '../entities/user.entity';
import { ROLES_KEY, STAFF_CAN_KEY, type StaffNeed } from './decorators';
import { loadStaffAccess } from './staff-access';

const NO_ACCESS = 'You do not have access to this resource';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DataSource) private readonly db: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const places = [context.getHandler(), context.getClass()];
    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, places);
    const user = context.switchToHttp().getRequest<{ user?: User }>().user;
    const limited = Boolean(roles?.length);
    if (user?.role === 'employee') {
      // Read on every request, so a changed role counts at once.
      const access = await loadStaffAccess(this.db.manager, user.id);
      if (!access) throw new ForbiddenException(NO_ACCESS);
      user.access = access;
      if (!limited || roles.includes('employee')) return true;
      // Closed unless the address says which page it belongs to.
      const need = this.reflector.get<StaffNeed | undefined>(STAFF_CAN_KEY, context.getHandler());
      if (!need || !staffCan(access, need.page, need.level)) throw new ForbiddenException(NO_ACCESS);
      return true;
    }
    if (limited && (!user || !roles.includes(user.role))) throw new ForbiddenException(NO_ACCESS);
    return true;
  }
}
