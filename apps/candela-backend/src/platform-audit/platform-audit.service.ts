import { BadRequestException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  PlatformAuditLog,
  type PlatformAuditAction,
  type PlatformAuditOutcome,
  type PlatformAuditTargetEntityType,
} from '../entities/platform-audit-log.entity';

export interface RecordPlatformAuditInput {
  action: PlatformAuditAction;
  actorId: string;
  targetEntityType: PlatformAuditTargetEntityType;
  targetEntityId: string;
  organizationId?: string | null;
  outcome: PlatformAuditOutcome;
  operationId?: string | null;
  metadata?: unknown;
}

/** Insert-only platform audit writer; the caller owns the transaction. */
@Injectable()
export class PlatformAuditService {
  async record(manager: EntityManager, input: RecordPlatformAuditInput): Promise<void> {
    if (!manager || typeof manager.getRepository !== 'function') {
      throw new BadRequestException('A transaction EntityManager is required');
    }
    if (input?.action !== 'global_doctor_deleted') throw new BadRequestException('Invalid platform audit action');
    if (input.targetEntityType !== 'doctor') throw new BadRequestException('Invalid platform audit target type');
    if (input.outcome !== 'success') throw new BadRequestException('Invalid platform audit outcome');
    validateUuid(input.actorId, 'actor ID');
    validateUuid(input.targetEntityId, 'target ID');
    if (input.organizationId != null) validateUuid(input.organizationId, 'organization ID');
    if (input.operationId != null) validateUuid(input.operationId, 'operation ID');
    const metadata = validateMetadata(input.metadata);

    await manager.getRepository(PlatformAuditLog).insert({
      action: input.action,
      actorId: input.actorId,
      targetEntityType: input.targetEntityType,
      targetEntityId: input.targetEntityId,
      organizationId: input.organizationId ?? null,
      outcome: input.outcome,
      operationId: input.operationId ?? null,
      metadata,
    });
  }
}

function validateMetadata(value: unknown): { affected_patient_count?: number } | null {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new BadRequestException('Platform audit metadata must be a plain object');
  }
  const object = value as Record<string, unknown>;
  const keys = Reflect.ownKeys(object);
  if (keys.some((key) => typeof key !== 'string')) throw new BadRequestException('Symbol metadata keys are not allowed');
  for (const key of keys as string[]) {
    if (key !== 'affected_patient_count') throw new BadRequestException(`Platform audit metadata field is not allowed: ${key}`);
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (!descriptor?.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      throw new BadRequestException('Platform audit metadata must use enumerable data properties');
    }
  }
  if (!Object.prototype.hasOwnProperty.call(object, 'affected_patient_count')) return {};
  const count = object.affected_patient_count;
  if (!Number.isSafeInteger(count) || (count as number) < 0) {
    throw new BadRequestException('Affected patient count must be a nonnegative safe integer');
  }
  return { affected_patient_count: count as number };
}

function validateUuid(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new BadRequestException(`Invalid ${name}`);
  }
}
