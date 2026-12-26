import { FOLLOW_UP_OUTCOMES, type CreateFollowUpRequest, type FollowUpOutcome } from '@candela/shared';
import { IsIn, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { AUDIT_KINDS } from './platform-reports.service';
import { Trim } from '../common/trim.decorator';

export class AuditPageQueryDto {
  /** The `nextBefore` value of the previous page. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/, { message: 'Unknown page' })
  before?: string;
}

export class AuditLogQueryDto extends AuditPageQueryDto {
  @IsOptional()
  @IsIn(Object.keys(AUDIT_KINDS), { message: 'Unknown filter' })
  kind?: keyof typeof AUDIT_KINDS;
}

export class CreateFollowUpDto implements CreateFollowUpRequest {
  @IsIn(FOLLOW_UP_OUTCOMES.map((outcome) => outcome.value), { message: 'Choose what happened on the call' })
  outcome: FollowUpOutcome;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500, { message: 'Keep the note under 500 characters' })
  note?: string;

  @ValidateIf((dto: CreateFollowUpDto) => dto.outcome === 'call_back')
  @Matches(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, { message: 'Choose a date to call back' })
  callBackOn?: string;
}
