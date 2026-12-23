import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DocIdRequest, DOCID_REQUEST_RESOLUTION_REASONS } from '../entities/docid-request.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { Organization } from '../entities/organization.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User } from '../entities/user.entity';
import { DocIdService } from './docid.service';

function serviceWith(overrides: Record<string, unknown> = {}) {
  return new DocIdService(
    (overrides.requests ?? {}) as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    (overrides.mail ?? {}) as never,
    (overrides.config ?? { get: () => undefined }) as never,
    {} as never,
    overrides.dataSource as never,
  );
}

describe('DocID historical read and resolution metadata', () => {
  it('serializes historical identifiers without live source, target, recipient, or organization relations', () => {
    const service = serviceWith() as unknown as {
      toPreview: (request: DocIdRequest) => Record<string, unknown>;
    };
    const createdAt = new Date('2025-01-02T03:04:05.000Z');
    const resolvedAt = new Date('2025-01-03T03:04:05.000Z');
    const request = {
      id: 'request-id',
      source: 'change',
      status: 'accepted',
      patientId: 'patient-id',
      fromDoctorId: 'deleted-source-id',
      toDoctorId: 'deleted-target-id',
      recipientUserId: 'deleted-recipient-id',
      targetOrganizationId: 'deleted-organization-id',
      fromReferralCode: 'ABC123',
      createdAt,
      resolvedAt,
      expiresAt: createdAt,
      resolutionReason: null,
      patient: { user: { name: 'Patient' } },
      fromDoctor: null,
      toDoctor: null,
      recipient: null,
      targetOrganization: null,
    } as unknown as DocIdRequest;

    expect(service.toPreview(request)).toMatchObject({
      id: 'request-id',
      targetDoctorId: 'deleted-target-id',
      targetReferralCode: null,
      targetDoctorName: null,
      patientName: 'Patient',
      status: 'accepted',
      resolutionReason: null,
      createdAt: createdAt.toISOString(),
      resolvedAt: resolvedAt.toISOString(),
    });
  });

  it('accepts each explicitly supported resolution reason and rejects unsupported runtime values', () => {
    const service = serviceWith() as unknown as {
      markRejected: (request: DocIdRequest, reason: string) => void;
    };
    for (const reason of DOCID_REQUEST_RESOLUTION_REASONS) {
      const request = { status: 'pending', resolvedAt: null, resolutionReason: null } as unknown as DocIdRequest;
      service.markRejected(request, reason);
      expect(request).toMatchObject({ status: 'rejected', resolutionReason: reason });
      expect(request.resolvedAt).toBeInstanceOf(Date);
    }
    expect(() => service.markRejected({} as DocIdRequest, 'not-a-reason')).toThrow(BadRequestException);
  });

  it('does not settle a pending request when its target doctor has been deleted', async () => {
    const request = {
      id: 'request-id', patientId: 'patient-id', fromDoctorId: 'source-id', toDoctorId: 'deleted-target-id',
      targetOrganizationId: 'org-id', source: 'change', status: 'pending',
      expiresAt: new Date(Date.now() + 60_000), resolvedAt: null, resolutionReason: null,
      recipientUserId: 'recipient-id', tokenHash: 'token-hash', createdAt: new Date(),
    } as unknown as DocIdRequest;
    const patient = { userId: 'patient-id', doctorId: 'source-id', organizationId: 'org-id' };
    const lockedRequestRepo = {
      findOne: vi.fn().mockResolvedValue(request),
      save: vi.fn(),
      createQueryBuilder: vi.fn(() => ({
        where: () => ({ orderBy: () => ({ setLock: () => ({ getMany: async () => [request] }) }) }),
      })),
    };
    const patientRepo = {
      findOne: vi.fn().mockResolvedValue(patient),
      createQueryBuilder: vi.fn(() => ({
        where: () => ({ orderBy: () => ({ setLock: () => ({ getMany: async () => [patient] }) }) }),
      })),
    };
    const emptyRepo = { findOne: vi.fn().mockResolvedValue(null), find: vi.fn().mockResolvedValue([]) };
    const manager: any = {
      getRepository: (entity: unknown) => {
        if (entity === DocIdRequest) return lockedRequestRepo;
        if (entity === PatientProfile) return patientRepo;
        if (entity === DoctorProfile || entity === User || entity === Organization || entity === DoctorOrganizationMembership) return emptyRepo;
        return emptyRepo;
      },
    };
    const dataSource = { transaction: (fn: (em: unknown) => unknown) => fn(manager) };
    const service = serviceWith({ dataSource, requests: { findOne: vi.fn().mockResolvedValue(request) } });
    await expect(service.settleByToken('token', true)).rejects.toThrow(NotFoundException);
    expect(lockedRequestRepo.save).not.toHaveBeenCalled();
    expect(request.status).toBe('pending');
  });

  it('propagates lock timeout and deadlock failures without retrying or sending email', async () => {
    for (const code of ['55P03', '40P01']) {
      const databaseError = Object.assign(new Error(`database lock failure ${code}`), { code });
      const transaction = vi.fn().mockRejectedValue(databaseError);
      const send = vi.fn();
      const service = serviceWith({ dataSource: { transaction }, mail: { send }, config: { get: () => undefined } }) as unknown as {
        createAndNotify: (patientId: string, doctorId: string, source: 'self') => Promise<unknown>;
      };
      await expect(service.createAndNotify('patient-id', 'doctor-id', 'self')).rejects.toBe(databaseError);
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(send).not.toHaveBeenCalled();
    }
  });
});
