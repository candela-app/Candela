import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { MailModule } from '../mail/mail.module';
import { ClientErrorsController } from './client-errors.controller';
import { ErrorAlertsFilter } from './error-alerts.filter';
import { ErrorAlertsService } from './error-alerts.service';

@Module({
  imports: [MailModule],
  controllers: [ClientErrorsController],
  providers: [ErrorAlertsService, { provide: APP_FILTER, useClass: ErrorAlertsFilter }],
})
export class ErrorsModule {}
