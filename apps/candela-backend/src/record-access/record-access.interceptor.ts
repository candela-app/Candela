import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RecordAccessArea } from '@candela/shared';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import type { User } from '../entities/user.entity';
import { RecordAccessService } from './record-access.service';

const RECORD_ACCESS_KEY = 'recordAccessArea';

/** Put on staff routes that return one patient's record. The route must have a `patientId` or `id` parameter. */
export const LogsRecordAccess = (area: RecordAccessArea) => SetMetadata(RECORD_ACCESS_KEY, area);

@Injectable()
export class RecordAccessInterceptor implements NestInterceptor {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(RecordAccessService) private readonly access: RecordAccessService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const area = this.reflector.getAllAndOverride<RecordAccessArea | undefined>(RECORD_ACCESS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!area) return next.handle();
    const request = context.switchToHttp().getRequest<Request & { user?: User }>();
    const patientId = request.params.patientId ?? request.params.id;
    // Runs only when the request succeeds, so refused requests are not listed as opened records.
    return next.handle().pipe(
      tap(() => {
        if (request.user) void this.access.record(request.user.id, patientId, area);
      }),
    );
  }
}
