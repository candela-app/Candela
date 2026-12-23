import { createHash } from 'crypto';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import type { User } from '../entities/user.entity';
import { assertSameOrganization, assertSuperAdminOrOrgAdmin } from './org-scope';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface ExecuteIdempotentOperation<T extends JsonValue> {
  organizationId: string;
  actor: User;
  operationType: string;
  idempotencyKey: string;
  payload: JsonValue;
  /** Run business writes using this transaction manager. Must return a JSON value. */
  execute: (manager: EntityManager, operationId: string) => Promise<T>;
}

/**
 * Atomic operation reservation, business callback, and result persistence.
 * Checks the authenticated actor's role and organization scope on every call,
 * including replays. Callers must pass the authenticated request principal.
 * Callback writes must use the supplied manager, acquire Phase 2 locks in their
 * established order, and avoid external side effects or independent transactions.
 */
@Injectable()
export class OperationIdempotencyService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async execute<T extends JsonValue>(input: ExecuteIdempotentOperation<T>): Promise<T> {
    this.validate(input);
    assertSuperAdminOrOrgAdmin(input.actor);
    assertSameOrganization(input.actor, input.organizationId);
    const payloadHash = hashCanonicalJson(input.payload);

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      // ON CONFLICT waits for an uncommitted competing insert. At READ COMMITTED,
      // the following SELECT sees its completed row after that transaction commits.
      const inserted: Array<{ id: string }> = await manager.query(
        `INSERT INTO admin_operations
          (organization_id, actor_id, operation_type, idempotency_key, payload_hash, status)
         VALUES ($1, $2, $3, $4, $5, 'in_progress')
         ON CONFLICT ON CONSTRAINT uq_admin_operations_org_type_key DO NOTHING
         RETURNING id`,
        [input.organizationId, input.actor.id, input.operationType, input.idempotencyKey, payloadHash],
      );

      if (inserted.length === 0) {
        const rows: Array<{
          id: string;
          actor_id: string;
          payload_hash: string;
          status: 'in_progress' | 'completed';
          result_json: T | null;
        }> = await manager.query(
          `SELECT id, actor_id, payload_hash, status, result_json
             FROM admin_operations
            WHERE organization_id = $1 AND operation_type = $2 AND idempotency_key = $3`,
          [input.organizationId, input.operationType, input.idempotencyKey],
        );
        const existing = rows[0];
        if (!existing) throw new ConflictException('Operation is still resolving; retry with the same idempotency key');
        if (existing.actor_id !== input.actor.id) {
          throw new ConflictException('Idempotency key is already associated with another actor');
        }
        if (existing.payload_hash !== payloadHash) {
          throw new ConflictException('Idempotency key was already used with a different request payload');
        }
        if (existing.status !== 'completed' || existing.result_json === null) {
          throw new ConflictException('Operation is still resolving; retry with the same idempotency key');
        }
        return existing.result_json;
      }

      const operationId = inserted[0].id;
      const result = input.execute ? await input.execute(manager, operationId) : undefined;
      if (result === null || result === undefined) {
        throw new BadRequestException('Operation result must be a non-null JSON value');
      }
      const persistedResult = cloneJsonValue(result);
      await manager.query(
        `UPDATE admin_operations
            SET status = 'completed', completed_at = NOW(), result_json = $2::jsonb
          WHERE id = $1`,
        [operationId, JSON.stringify(persistedResult)],
      );
      return persistedResult as T;
    });
  }

  private validate(input: ExecuteIdempotentOperation<JsonValue>): void {
    if (!input || typeof input !== 'object' || typeof input.execute !== 'function') {
      throw new BadRequestException('A transactional operation callback is required');
    }
    for (const [name, value, max] of [
      ['organization ID', input.organizationId, 64],
      ['actor ID', input.actor?.id, 64],
      ['operation type', input.operationType, 64],
      ['idempotency key', input.idempotencyKey, 128],
    ] as const) {
      if (typeof value !== 'string' || value.trim() !== value || value.length === 0 || value.length > max) {
        throw new BadRequestException(`Invalid ${name}`);
      }
    }
    canonicalJson(input.payload);
  }
}

/**
 * Canonical JSON contract: object keys sort lexically; array order is preserved;
 * absent properties differ from explicit null; only finite JS numbers are
 * accepted and JSON number formatting normalizes equivalent JS values (-0 to
 * 0). Dates must be converted by callers to an intentional ISO string. Values
 * that JSON.stringify could omit or coerce (undefined, BigInt, symbols,
 * accessors, sparse arrays, cycles, non-finite numbers) are rejected.
 */
export function hashCanonicalJson(value: JsonValue): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}

function canonicalJson(value: unknown, ancestors = new Set<object>()): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) {
    if (ancestors.has(value)) throw new BadRequestException('Cyclic operation payloads and results are not supported');
    ancestors.add(value);
    try {
      for (const key of Reflect.ownKeys(value)) {
        if (typeof key === 'symbol' || (key !== 'length' && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length))) {
          throw new BadRequestException('Operation payload and result must contain only JSON values');
        }
      }
      const values: string[] = [];
      for (let index = 0; index < value.length; index += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, index)) {
          throw new BadRequestException('Sparse arrays are not valid operation payloads or results');
        }
        values.push(canonicalJson(value[index], ancestors));
      }
      return `[${values.join(',')}]`;
    } finally {
      ancestors.delete(value);
    }
  }
  if (typeof value === 'object') {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new BadRequestException('Operation payload and result must contain only JSON values');
    }
    if (ancestors.has(value)) throw new BadRequestException('Cyclic operation payloads and results are not supported');
    ancestors.add(value);
    const object = value as Record<string, unknown>;
    try {
      const keys = Reflect.ownKeys(object);
      if (keys.some((key) => typeof key === 'symbol')) {
        throw new BadRequestException('Symbol keys are not valid operation payloads or results');
      }
      const entries = (keys as string[]).sort().map((key) => {
        const descriptor = Object.getOwnPropertyDescriptor(object, key);
        if (!descriptor?.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
          throw new BadRequestException('Operation payload and result must use enumerable JSON data properties');
        }
        return `${JSON.stringify(key)}:${canonicalJson(descriptor.value, ancestors)}`;
      });
      return `{${entries.join(',')}}`;
    } finally {
      ancestors.delete(value);
    }
  }
  throw new BadRequestException('Operation payload and result must contain only JSON values');
}

function cloneJsonValue(value: unknown): JsonValue {
  const canonical = canonicalJson(value);
  return JSON.parse(canonical) as JsonValue;
}
