import {
  STAFF_ROLE_NAME_MAX,
  type AddEmployeeRequest,
  type MakeEmployeeInactiveRequest,
  type StaffPermissions,
  type StaffRoleInput,
} from '@candela/shared';
import { IsBoolean, IsEmail, IsObject, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Trim } from '../common/trim.decorator';

export class StaffRoleDto implements StaffRoleInput {
  @Trim()
  @IsString()
  @MinLength(1, { message: 'Enter a name for the role' })
  @MaxLength(STAFF_ROLE_NAME_MAX, { message: 'Use a shorter name' })
  name: string;

  /** Cleaned by `readPermissions` before it is saved. */
  @IsObject({ message: 'Choose what this role can open' })
  permissions: StaffPermissions;

  @IsBoolean()
  showContact: boolean;

  @IsBoolean()
  openTestApp: boolean;
}

export class ChangeEmployeeRoleDto {
  @IsString()
  @MinLength(1, { message: 'Choose a role' })
  @MaxLength(36)
  roleId: string;
}

export class AddEmployeeDto extends ChangeEmployeeRoleDto implements AddEmployeeRequest {
  @Trim()
  @IsString()
  @MinLength(1, { message: 'Enter a name' })
  @MaxLength(255, { message: 'Use a shorter name' })
  name: string;

  @Trim()
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(255, { message: 'Use a shorter email address' })
  email: string;
}

export class DeleteRoleQueryDto {
  /** The role its employees get instead. */
  @IsOptional()
  @IsUUID()
  moveTo?: string;
}

export class MakeInactiveDto implements MakeEmployeeInactiveRequest {
  @IsOptional()
  @IsUUID()
  callBacksTo?: string;
}
