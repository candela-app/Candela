import type { SetPracticeReminders } from '@candela/shared';
import { IsBoolean, IsString, MaxLength } from 'class-validator';

export class SetPracticeRemindersDto implements SetPracticeReminders {
  @IsBoolean()
  on: boolean;

  @IsString()
  @MaxLength(64)
  timeZone: string;
}
