import { BadRequestException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  OrganizationAuditLog,
  type OrganizationAuditAction,
  type OrganizationAuditOutcome,
  type OrganizationAuditTargetType,
} from '../entities/organization-audit-log.entity';

export interface CreateOrganizationAuditInput {
  organizationId: string;
  actorId: string;
  action: OrganizationAuditAction;
  targetEntityType: OrganizationAuditTargetType;
  targetEntityId: string | null;
  outcome: OrganizationAuditOutcome;
  reason?: string | null;
  operationId?: string | null;
  metadata?: unknown;
}

type AuditMetadata = { previous_doctor_id?: string | null; new_doctor_id?: string | null };

const ACTIONS = new Set<OrganizationAuditAction>([
  'doctor_membership_created', 'doctor_membership_suspended', 'doctor_membership_ended',
  'doctor_membership_reactivated', 'patient_initially_assigned', 'patient_reassigned', 'patient_bulk_reassigned',
  'docid_request_cancelled_by_reassignment', 'doctor_emergency_suspended',
  'blocked_membership_change', 'blocked_patient_reassignment',
  'blocked_emergency_suspension', 'blocked_docid_request_cancellation', 'admin_added', 'admin_removed',
]);
const TARGETS = new Set<OrganizationAuditTargetType>(['doctor', 'membership', 'patient', 'docid_request', 'operation', 'admin']);
const METADATA_FIELDS: Partial<Record<OrganizationAuditAction, readonly string[]>> = {
  patient_reassigned: ['previous_doctor_id', 'new_doctor_id'],
  patient_initially_assigned: ['previous_doctor_id', 'new_doctor_id'],
  patient_bulk_reassigned: ['previous_doctor_id', 'new_doctor_id'],
};

/** Scoped, append-only audit inserts that use only the transaction supplied by the business caller. */
@Injectable()
export class OrganizationAuditService {
  async record(manager: EntityManager, input: CreateOrganizationAuditInput): Promise<void> {
    validateUuid(input?.organizationId, 'organization ID');
    validateUuid(input?.actorId, 'actor ID');
    if (!ACTIONS.has(input.action)) throw new BadRequestException('Invalid organization audit action');
    if (!TARGETS.has(input.targetEntityType)) throw new BadRequestException('Invalid organization audit target type');
    if (input.targetEntityId !== null) validateUuid(input.targetEntityId, 'target entity ID');
    if (input.operationId != null) validateUuid(input.operationId, 'operation ID');
    const blocked = input.action.startsWith('blocked_');
    if (input.outcome !== (blocked ? 'blocked' : 'success')) {
      throw new BadRequestException('Audit outcome does not match the action');
    }
    if (input.reason != null && (typeof input.reason !== 'string' || input.reason.trim().length === 0)) {
      throw new BadRequestException('Audit reason must not be blank');
    }
    if (blocked && !input.reason?.trim()) throw new BadRequestException('Blocked audit events require a reason');
    if (!manager || typeof manager.getRepository !== 'function') {
      throw new BadRequestException('A transaction EntityManager is required');
    }
    const metadata = validateMetadata(input.action, input.metadata);

    await manager.getRepository(OrganizationAuditLog).insert({
      organizationId: input.organizationId,
      actorId: input.actorId,
      action: input.action,
      targetEntityType: input.targetEntityType,
      targetEntityId: input.targetEntityId,
      outcome: input.outcome,
      reason: input.reason?.trim() || null,
      operationId: input.operationId ?? null,
      metadata,
    });
  }
}

function validateMetadata(action: OrganizationAuditAction, value: unknown): AuditMetadata | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new BadRequestException('Audit metadata must be a plain object');
  }
  const object = value as Record<string, unknown>;
  const allowed = METADATA_FIELDS[action] ?? [];
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) throw new BadRequestException(`Audit metadata field is not allowed for ${action}`);
  }
  const result: AuditMetadata = {};
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(object, key)) continue;
    const doctorId = object[key];
    if (doctorId !== null) validateUuid(doctorId, key);
    result[key as keyof AuditMetadata] = doctorId as string | null;
  }
  return result;
}

function validateUuid(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new BadRequestException(`Invalid ${name}`);
  }
}
