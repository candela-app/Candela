import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MailPayload } from '../mail/mail.service';
import { ClientErrorDto, pagePattern } from './client-errors.controller';
import { ErrorAlertsService, MAX_ALERTS_PER_DAY } from './error-alerts.service';

const send = vi.fn(async (_mail: MailPayload) => true);
const build = (env: Record<string, string> = { ERROR_ALERT_EMAIL: 'team@example.com' }) =>
  new ErrorAlertsService({ get: (key: string) => env[key] } as never, { send } as never);
const alert = { source: 'Server' as const, place: 'GET /api/things/:id', kind: 'TypeError (500)' };

beforeEach(() => {
  vi.useFakeTimers();
  send.mockReset();
  send.mockResolvedValue(true);
});
afterEach(() => vi.useRealTimers());

describe('error alerts', () => {
  it('emails the same problem once an hour', async () => {
    const service = build();
    await service.report(alert);
    await service.report(alert);
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60 * 60 * 1000 + 1);
    await service.report(alert);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('stops at the daily limit', async () => {
    const service = build();
    for (let i = 0; i < MAX_ALERTS_PER_DAY + 5; i += 1) await service.report({ ...alert, kind: `Error${i}` });
    expect(send).toHaveBeenCalledTimes(MAX_ALERTS_PER_DAY);
  });

  it('sends nothing without an address, and survives a mail failure', async () => {
    await build({}).report(alert);
    expect(send).not.toHaveBeenCalled();
    send.mockRejectedValue(new Error('down'));
    await expect(build().report(alert)).resolves.toBeUndefined();
  });

  it('hides IDs and link codes in page addresses', () => {
    expect(pagePattern('/doctor/patients/3f2b8c1e-aaaa-bbbb-cccc-1234567890ab')).toBe('/doctor/patients/:id');
    expect(pagePattern('/docid/confirm')).toBe('/docid/confirm');
  });

  it('refuses free text from the browser', async () => {
    const errors = async (value: object) => (await validate(plainToInstance(ClientErrorDto, value))).length;
    expect(await errors({ page: '/dashboard', name: 'TypeError' })).toBe(0);
    expect(await errors({ page: '/a?email=x@example.com', name: 'TypeError' })).toBe(1);
    expect(await errors({ page: '/dashboard', name: 'Asha Rao failed' })).toBe(1);
  });
});
