import { SetMetadata } from '@nestjs/common';
import type { StaffPage } from '@candela/shared';
import type { UserRole } from '../entities/user.entity';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const STAFF_CAN_KEY = 'staffCan';
export type StaffNeed = { page: StaffPage; level: 'view' | 'manage' };
/** Opens one Super Admin address to employees whose role allows this page. Without it, employees are refused. */
export const StaffCan = (page: StaffPage, level: 'view' | 'manage' = 'view') =>
  SetMetadata(STAFF_CAN_KEY, { page, level } satisfies StaffNeed);

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
