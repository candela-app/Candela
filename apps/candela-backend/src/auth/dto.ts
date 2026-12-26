import { MAX_GAMES_PER_DAY } from '@candela/shared';
import { IsEmail, IsInt, IsOptional, IsString, Max, Min, MinLength, ValidateIf } from 'class-validator';
import { IsE164Phone } from '../common/is-e164.decorator';
import { Trim } from '../common/trim.decorator';

const PASSWORD_MESSAGE = 'Use at least 8 characters for the password';

export class LoginDto {
  @IsEmail({}, { message: 'Enter a valid email address' })
  email: string;

  @IsString()
  password: string;
}

export class SignupDto {
  @Trim()
  @IsString()
  @MinLength(1, { message: 'Enter a name' })
  name: string;

  @IsE164Phone()
  phone: string;

  @IsEmail({}, { message: 'Enter a valid email address' })
  email: string;

  @IsString()
  @MinLength(8, { message: PASSWORD_MESSAGE })
  password: string;
}

/** Doctor-created patient — optional password activates immediately; omit → invitation email. */
export class CreatePatientDto {
  @Trim()
  @IsString()
  @MinLength(1, { message: 'Enter a name' })
  name: string;

  @IsE164Phone()
  phone: string;

  @IsEmail({}, { message: 'Enter a valid email address' })
  email: string;

  /** When set (≥8 chars), patient can log in immediately; invitation email is skipped. */
  @IsOptional()
  @ValidateIf((_, value) => value != null && value !== '')
  @IsString()
  @MinLength(8, { message: PASSWORD_MESSAGE })
  password?: string;
}

/** Same shape for doctors: omit the password and they set their own from the email. */
export class CreateAccountDto extends CreatePatientDto {}

export class AcceptPatientInvitationDto {
  @IsString()
  @MinLength(20)
  token: string;

  @IsString()
  @MinLength(8, { message: PASSWORD_MESSAGE })
  password: string;
}

/** H2 Option C — explicit accept after Google auth (uses server-issued challenge). */
export class AcceptGooglePatientInvitationDto {
  @IsString()
  @MinLength(20)
  acceptanceToken: string;
}

export class UpdateDoctorDto {
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Enter a name' })
  name?: string;

  @IsOptional()
  @IsE164Phone()
  phone?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address' })
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: PASSWORD_MESSAGE })
  password?: string;
}

export class AddPrescriptionDto {
  @IsString()
  moduleId: string;

  @IsOptional()
  @IsString({ each: true })
  levels?: string[];
}

export class GamesPerDayDto {
  @IsInt()
  @Min(1)
  @Max(MAX_GAMES_PER_DAY)
  gamesPerDay: number;
}

export class RefreshDto {
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class ForgotPasswordDto {
  @IsEmail({}, { message: 'Enter a valid email address' })
  email: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(20)
  token: string;

  @IsString()
  @MinLength(8, { message: PASSWORD_MESSAGE })
  password: string;
}

export class ChangePasswordDto {
  @IsString()
  currentPassword: string;

  @IsString()
  @MinLength(8, { message: PASSWORD_MESSAGE })
  newPassword: string;
}

export class GoogleAuthDto {
  @ValidateIf((dto: GoogleAuthDto) => !dto.accessToken)
  @IsString()
  @MinLength(10)
  idToken?: string;

  @ValidateIf((dto: GoogleAuthDto) => !dto.idToken)
  @IsString()
  @MinLength(10)
  accessToken?: string;
}

export class UpdateProfileDto {
  @Trim()
  @IsString()
  @MinLength(1, { message: 'Enter a name' })
  name: string;
}

export class CreateOrganizationDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsString()
  @MinLength(2)
  code: string;

  @IsEmail({}, { message: 'Enter a valid email address' })
  contactEmail: string;

  @IsString()
  @MinLength(1)
  adminName: string;

  /** Older apps send one. Without it, the administrator gets an email to set their own. */
  @IsOptional()
  @IsString()
  @MinLength(8, { message: PASSWORD_MESSAGE })
  adminPassword?: string;

  @IsOptional()
  @IsE164Phone()
  adminPhone?: string;
}


