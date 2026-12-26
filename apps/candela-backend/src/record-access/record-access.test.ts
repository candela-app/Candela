import 'reflect-metadata';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DoctorController } from '../auth/role.controllers';
import { DoctorDeviceRecordsController } from '../device-records/device-records.controller';
import { DoctorGameSessionsController } from '../game-sessions/game-sessions.controller';
import { RecordAccessInterceptor } from './record-access.interceptor';
import { RecordAccessService, SAME_VISIT_MS } from './record-access.service';

const record = vi.fn(async () => undefined);
const interceptor = new RecordAccessInterceptor(new Reflector(), { record } as never);

function context(controller: { prototype: object }, handler: string, params: Record<string, string>) {
  return {
    getHandler: () => (controller.prototype as Record<string, unknown>)[handler],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ params, user: { id: 'doctor' } }) }),
  } as never;
}

afterEach(() => {
  record.mockClear();
  vi.useRealTimers();
});

describe('record access log', () => {
  it.each([
    [DoctorController, 'getPatient', { id: 'p1' }, 'profile'],
    [DoctorController, 'getPatientProfile', { patientId: 'p1' }, 'profile'],
    [DoctorController, 'readPrescriptionAnalytics', { patientId: 'p1' }, 'results'],
    [DoctorGameSessionsController, 'list', { patientId: 'p1' }, 'results'],
    [DoctorDeviceRecordsController, 'sheet', { patientId: 'p1', sheetId: 's1' }, 'device_records'],
  ])('logs %o %s', async (controller, handler, params, area) => {
    await firstValueFrom(interceptor.intercept(context(controller, handler, params as never), { handle: () => of({}) }));
    expect(record).toHaveBeenCalledWith('doctor', 'p1', area);
  });

  it('does not log refused requests or pages without one patient', async () => {
    const refused = interceptor.intercept(context(DoctorController, 'getPatient', { id: 'p1' }), {
      handle: () => throwError(() => new Error('not found')),
    });
    await expect(firstValueFrom(refused)).rejects.toThrow();
    await firstValueFrom(interceptor.intercept(context(DoctorController, 'listPatients', {}), { handle: () => of([]) }));
    expect(record).not.toHaveBeenCalled();
  });

  it('counts repeats within one visit once, and tries again after a failure', async () => {
    vi.useFakeTimers();
    const insert = vi.fn(async () => undefined);
    const service = new RecordAccessService({ insert } as never, {} as never);
    await service.record('d', 'p', 'results');
    await service.record('d', 'p', 'results');
    await service.record('d', 'p', 'profile');
    expect(insert).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(SAME_VISIT_MS);
    insert.mockRejectedValueOnce(new Error('down') as never);
    await service.record('d', 'p', 'results');
    await service.record('d', 'p', 'results');
    expect(insert).toHaveBeenCalledTimes(4);
  });
});
