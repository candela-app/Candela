import { GUARDIAN_RELATIONSHIP_OPTIONS, type ConsentGivenBy, type GiveConsentRequest, type SupportCallsSetting } from '@candela/shared';
import { IsBoolean, IsIn, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { Trim } from '../common/trim.decorator';

export class GiveConsentDto implements GiveConsentRequest {
  @IsString()
  @MaxLength(32)
  version: string;

  @IsIn(['self', 'guardian', 'staff'])
  givenBy: ConsentGivenBy;

  @ValidateIf((dto: GiveConsentDto) => dto.givenBy === 'guardian')
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  guardianName?: string;

  @ValidateIf((dto: GiveConsentDto) => dto.givenBy === 'guardian')
  @IsIn(GUARDIAN_RELATIONSHIP_OPTIONS.map((option) => option.value))
  guardianRelationship?: string;
}

export class SupportCallsDto implements SupportCallsSetting {
  @IsBoolean()
  allowed: boolean;
}
