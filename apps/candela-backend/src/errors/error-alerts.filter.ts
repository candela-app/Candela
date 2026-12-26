import { ArgumentsHost, Catch, HttpException, Inject } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Request } from 'express';
import { ErrorAlertsService } from './error-alerts.service';

/** Answers exactly as Nest does by default, and also reports server faults. */
@Catch()
export class ErrorAlertsFilter extends BaseExceptionFilter {
  @Inject(ErrorAlertsService) private readonly alerts: ErrorAlertsService;

  catch(exception: unknown, host: ArgumentsHost): void {
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500) {
      const request = host.switchToHttp().getRequest<Request>();
      void this.alerts.report({
        source: 'Server',
        // The route pattern, not the address: addresses can hold patient IDs and email links.
        place: `${request.method} ${request.route?.path ?? 'unknown route'}`,
        kind: `${exception instanceof Error ? exception.name : 'Unknown error'} (${status})`,
      });
    }
    super.catch(exception, host);
  }
}
