import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { EntityManager } from 'typeorm';
import { PlatformAuditLog } from '../entities/platform-audit-log.entity';
import { PlatformAuditService } from './platform-audit.service';

const actorId = '11111111-1111-4111-8111-111111111111';
const doctorId = '22222222-2222-4222-8222-222222222222';
const operationId = '33333333-3333-4333-8333-333333333333';

function managerFor(insert = vi.fn().mockResolvedValue({})) {
  const transaction = vi.fn();
  const manager = {
    getRepository: vi.fn(() => ({ insert })),
    transaction,
  } as unknown as EntityManager;
  return { manager, insert, transaction };
}

describe('PlatformAuditService', () => {
  const service = new PlatformAuditService();
  const base = {
    action: 'global_doctor_deleted' as const,
    actorId,
    targetEntityType: 'doctor' as const,
    targetEntityId: doctorId,
    organizationId: null,
    outcome: 'success' as const,
  };

  it('inserts a restricted global event using only the supplied manager', async () => {
    const { manager, insert, transaction } = managerFor();
    await service.record(manager, { ...base, operationId, metadata: { affected_patient_count: 4 } });
    expect(manager.getRepository).toHaveBeenCalledExactlyOnceWith(PlatformAuditLog);
    expect(insert).toHaveBeenCalledExactlyOnceWith({
      ...base, operationId, metadata: { affected_patient_count: 4 },
    });
    expect(transaction).not.toHaveBeenCalled();
    expect(service).not.toHaveProperty('update');
    expect(service).not.toHaveProperty('delete');
  });

  it('rejects invalid event, target, outcome and UUID values before inserting', async () => {
    const { manager, insert } = managerFor();
    await expect(service.record(manager, { ...base, action: 'other' as never })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, targetEntityType: 'patient' as never })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, outcome: 'failure' as never })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, actorId: 'bad' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, targetEntityId: 'bad' })).rejects.toBeInstanceOf(BadRequestException);
    expect(insert).not.toHaveBeenCalled();
  });

  it('rejects unknown, nested and invalid metadata', async () => {
    const { manager, insert } = managerFor();
    await expect(service.record(manager, { ...base, metadata: { hospital_name: 'private' } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, metadata: { affected_patient_count: -1 } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, metadata: { affected_patient_count: 1.5 } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, metadata: { affected_patient_count: { value: 1 } } })).rejects.toBeInstanceOf(BadRequestException);
    expect(insert).not.toHaveBeenCalled();
  });

  it('propagates persistence failures and requires an EntityManager', async () => {
    const failure = new Error('insert failed');
    const { manager } = managerFor(vi.fn().mockRejectedValue(failure));
    await expect(service.record(manager, base)).rejects.toBe(failure);
    await expect(service.record(null as never, base)).rejects.toBeInstanceOf(BadRequestException);
  });
});
