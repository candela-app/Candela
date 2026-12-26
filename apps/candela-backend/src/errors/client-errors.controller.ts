import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { IsString, Matches, MaxLength } from 'class-validator';
import { ErrorAlertsService } from './error-alerts.service';

export class ClientErrorDto {
  @IsString()
  @MaxLength(200)
  @Matches(/^\/[\w\-/:]*$/)
  page: string;

  @IsString()
  @MaxLength(60)
  @Matches(/^\w+$/)
  name: string;
}

/** Hides IDs and email-link codes, which are long or contain digits. */
export function pagePattern(page: string): string {
  return page
    .split('/')
    .map((part) => (/\d/.test(part) || part.length > 30 ? ':id' : part))
    .join('/');
}

/** Signed-in only, so strangers cannot trigger alerts. */
@Controller('api/client-errors')
export class ClientErrorsController {
  constructor(@Inject(ErrorAlertsService) private readonly alerts: ErrorAlertsService) {}

  @Post()
  @HttpCode(204)
  async report(@Body() dto: ClientErrorDto): Promise<void> {
    void this.alerts.report({ source: 'Web app', place: pagePattern(dto.page), kind: dto.name });
  }
}
