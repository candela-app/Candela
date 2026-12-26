import type { AddAdministratorRequest } from '@candela/shared';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { IsE164Phone } from '../common/is-e164.decorator';
import { Trim } from '../common/trim.decorator';

export class AddAdministratorDto implements AddAdministratorRequest {
  @Trim()
  @IsString()
  @MinLength(1, { message: 'Enter a name' })
  @MaxLength(255, { message: 'Use a shorter name' })
  name: string;

  @IsEmail({}, { message: 'Enter a valid email address' })
  email: string;

  @IsE164Phone()
  phone: string;
}
