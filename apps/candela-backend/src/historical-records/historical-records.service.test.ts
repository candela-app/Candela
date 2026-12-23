import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { EntityManager } from 'typeorm';
import { OrganizationAuditLog } from '../entities/organization-audit-log.entity';
import { PatientAssignmentHistory } from '../entities/patient-assignment-history.entity';
import { OrganizationAuditService } from './organization-audit.service';
import { PatientAssignmentHistoryService } from './patient-assignment-history.service';

const patientId = '11111111-1111-4111-8111-111111111111';
const organizationId = '22222222-2222-4222-8222-222222222222';
const actorId = '33333333-3333-4333-8333-333333333333';
const doctorId = '44444444-4444-4444-8444-444444444444';
const operationId = '55555555-5555-4555-8555-555555555555';

function managerFor(insert = vi.fn().mockResolvedValue({})): { manager: EntityManager; insert: typeof insert } {
  return {
    manager: { getRepository: vi.fn(() => ({ insert })) } as unknown as EntityManager,
    insert,
  };
}

describe('PatientAssignmentHistoryService', () => {
  it('inserts through only the supplied manager with nullable doctors and a normalized reason', async () => {
    const service = new PatientAssignmentHistoryService();
    const { manager, insert } = managerFor();

    await service.record(manager, {
      patientId, organizationId, previousOrganizationId: organizationId, newOrganizationId: organizationId,
      previousDoctorId: null, newDoctorId: doctorId,
      actorId, operationId, operationType: 'individual_reassignment', reason: '  transfer  ',
    });

    expect(manager.getRepository).toHaveBeenCalledExactlyOnceWith(PatientAssignmentHistory);
    expect(insert).toHaveBeenCalledExactlyOnceWith({
      patientId, organizationId, previousOrganizationId: organizationId, newOrganizationId: organizationId,
      previousDoctorId: null, newDoctorId: doctorId,
      actorId, operationId, operationType: 'individual_reassignment', reason: 'transfer',
    });
  });

  it('rejects invalid identifiers and blank reasons before persistence', async () => {
    const service = new PatientAssignmentHistoryService();
    const { manager, insert } = managerFor();
    const base = {
      patientId, organizationId, previousOrganizationId: organizationId, newOrganizationId: organizationId,
      previousDoctorId: null, newDoctorId: doctorId,
      actorId, operationId, operationType: 'bulk_reassignment' as const, reason: 'valid',
    };
    await expect(service.record(manager, { ...base, patientId: 'bad' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, reason: '  ' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, reason: undefined as never })).rejects.toBeInstanceOf(BadRequestException);
    expect(insert).not.toHaveBeenCalled();
  });

  it('propagates duplicate or other database errors', async () => {
    const service = new PatientAssignmentHistoryService();
    const failure = new Error('unique violation');
    const { manager } = managerFor(vi.fn().mockRejectedValue(failure));
    await expect(service.record(manager, {
      patientId, organizationId, previousOrganizationId: organizationId, newOrganizationId: organizationId,
      previousDoctorId: null, newDoctorId: doctorId,
      actorId, operationId, operationType: 'individual_reassignment', reason: 'reason',
    })).rejects.toBe(failure);
  });

  it('accepts nullable organization context and absent AdminOperation IDs for every supported type', async () => {
    const service = new PatientAssignmentHistoryService();
    const { manager, insert } = managerFor();
    for (const operationType of ['initial_assignment', 'individual_reassignment', 'bulk_reassignment', 'bulk_unassignment'] as const) {
      await service.record(manager, {
        patientId,
        organizationId: null,
        previousOrganizationId: null,
        newOrganizationId: null,
        previousDoctorId: null,
        newDoctorId: operationType === 'bulk_unassignment' ? null : doctorId,
        actorId,
        operationType,
        reason: 'Truthful event reason',
      });
    }
    expect(insert).toHaveBeenCalledTimes(4);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ organizationId: null, operationId: null }));
  });
});

describe('OrganizationAuditService', () => {
  const service = new OrganizationAuditService();

  it('writes one bulk parent event and narrow reassignment metadata via the caller manager', async () => {
    const { manager, insert } = managerFor();
    await service.record(manager, {
      organizationId, actorId, action: 'patient_bulk_reassigned',
      targetEntityType: 'operation', targetEntityId: operationId, outcome: 'success',
      operationId, reason: 'bulk transfer',
      metadata: { previous_doctor_id: doctorId, new_doctor_id: null },
    });

    expect(manager.getRepository).toHaveBeenCalledExactlyOnceWith(OrganizationAuditLog);
    expect(insert).toHaveBeenCalledExactlyOnceWith({
      organizationId, actorId, action: 'patient_bulk_reassigned',
      targetEntityType: 'operation', targetEntityId: operationId, outcome: 'success',
      operationId, reason: 'bulk transfer',
      metadata: { previous_doctor_id: doctorId, new_doctor_id: null },
    });
  });

  it('accepts the initial assignment event using only allowed doctor metadata', async () => {
    const { manager, insert } = managerFor();
    await service.record(manager, {
      organizationId, actorId, action: 'patient_initially_assigned',
      targetEntityType: 'patient', targetEntityId: patientId, outcome: 'success',
      metadata: { previous_doctor_id: null, new_doctor_id: doctorId },
    });
    expect(insert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ action: 'patient_initially_assigned' }));
  });

  it('requires blocked outcome and reason, and rejects unknown action/target values', async () => {
    const { manager, insert } = managerFor();
    const blocked = {
      organizationId, actorId, action: 'blocked_membership_change' as const,
      targetEntityType: 'membership' as const, targetEntityId: operationId, outcome: 'blocked' as const,
    };
    await expect(service.record(manager, blocked)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...blocked, reason: 'blocked', action: 'not_real' as never })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...blocked, reason: 'blocked', targetEntityType: 'clinical_record' as never })).rejects.toBeInstanceOf(BadRequestException);
    expect(insert).not.toHaveBeenCalled();
  });

  it('rejects metadata fields outside an explicit action allowlist, including clinical data', async () => {
    const { manager, insert } = managerFor();
    const base = {
      organizationId, actorId, action: 'patient_reassigned' as const,
      targetEntityType: 'patient' as const, targetEntityId: patientId, outcome: 'success' as const,
    };
    await expect(service.record(manager, { ...base, metadata: { prescription: 'secret' } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, metadata: { previous_doctor_id: { id: doctorId } } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.record(manager, { ...base, metadata: { previous_doctor_id: doctorId } })).resolves.toBeUndefined();
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('propagates persistence errors and never opens its own transaction', async () => {
    const failure = new Error('database unavailable');
    const insert = vi.fn().mockRejectedValue(failure);
    const { manager } = managerFor(insert);
    const transaction = vi.fn();
    Object.assign(manager, { transaction });
    await expect(service.record(manager, {
      organizationId, actorId, action: 'doctor_membership_created',
      targetEntityType: 'membership', targetEntityId: operationId, outcome: 'success',
    })).rejects.toBe(failure);
    expect(transaction).not.toHaveBeenCalled();
  });
});
