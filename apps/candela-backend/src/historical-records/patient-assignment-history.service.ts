import { BadRequestException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  PatientAssignmentHistory,
  type PatientAssignmentOperationType,
} from '../entities/patient-assignment-history.entity';

export interface CreatePatientAssignmentHistoryInput {
  patientId: string;
  /** Event scope used by existing consumers; transition sides are recorded separately below. */
  organizationId: string | null;
  previousOrganizationId: string | null;
  newOrganizationId: string | null;
  previousDoctorId: string | null;
  newDoctorId: string | null;
  actorId: string;
  operationId?: string | null;
  operationType: PatientAssignmentOperationType;
  reason: string;
}

/** Immutable assignment-history inserts that participate in the caller's transaction. */
@Injectable()
export class PatientAssignmentHistoryService {
  async record(manager: EntityManager, input: CreatePatientAssignmentHistoryInput): Promise<void> {
    validateUuid(input?.patientId, 'patient ID');
    if (input?.organizationId !== null) validateUuid(input?.organizationId, 'organization ID');
    if (input?.previousOrganizationId !== null) validateUuid(input?.previousOrganizationId, 'previous organization ID');
    if (input?.newOrganizationId !== null) validateUuid(input?.newOrganizationId, 'new organization ID');
    validateUuid(input?.actorId, 'actor ID');
    if (input?.operationId != null) validateUuid(input.operationId, 'operation ID');
    if (input.previousDoctorId !== null) validateUuid(input.previousDoctorId, 'previous doctor ID');
    if (input.newDoctorId !== null) validateUuid(input.newDoctorId, 'new doctor ID');
    if (!['initial_assignment', 'individual_reassignment', 'bulk_reassignment', 'bulk_unassignment'].includes(input.operationType)) {
      throw new BadRequestException('Invalid assignment operation type');
    }
    if (typeof input.reason !== 'string' || input.reason.trim().length === 0) {
      throw new BadRequestException('Assignment history reason must not be blank');
    }
    if (!manager || typeof manager.getRepository !== 'function') {
      throw new BadRequestException('A transaction EntityManager is required');
    }

    await manager.getRepository(PatientAssignmentHistory).insert({
      patientId: input.patientId,
      organizationId: input.organizationId,
      previousOrganizationId: input.previousOrganizationId,
      newOrganizationId: input.newOrganizationId,
      previousDoctorId: input.previousDoctorId,
      newDoctorId: input.newDoctorId,
      actorId: input.actorId,
      operationId: input.operationId ?? null,
      operationType: input.operationType,
      reason: input.reason.trim(),
    });
  }
}

function validateUuid(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new BadRequestException(`Invalid ${name}`);
  }
}
