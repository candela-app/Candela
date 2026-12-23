import { randomUUID } from 'crypto';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OperationIdempotencyService } from './operation-idempotency.service';
import { createIntegrationTestDataSource } from './integration-test-database';
import type { User } from '../entities/user.entity';

type Gate = { reached: Promise<void>; release: () => void; wait: () => Promise<void> };
function gate(): Gate {
  let markReached!: () => void;
  let release!: () => void;
  const reached = new Promise<void>((resolve) => { markReached = resolve; });
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  return { reached, release, wait: async () => { markReached(); await waiting; } };
}

let db: DataSource;
let service: OperationIdempotencyService;
const org = () => randomUUID();
const actor = () => randomUUID();

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
  service = new OperationIdempotencyService(db);
  await db.query(`CREATE TABLE admin_operation_test_effects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), operation_id uuid NOT NULL,
    marker varchar(64) NOT NULL
  )`);
});

afterAll(async () => {
  const failures: unknown[] = [];
  try { if (db?.isInitialized) await db.query('DROP TABLE IF EXISTS admin_operation_test_effects'); } catch (error) { failures.push(error); }
  try { if (db?.isInitialized) await db.destroy(); } catch (error) { failures.push(error); }
  if (failures.length) throw new AggregateError(failures, 'Operation integration-test teardown failed');
});

function input(args: {
  organizationId?: string; actorId?: string; actorOrganizationId?: string | null; actorRole?: User['role']; key?: string; payload?: { patient: string; destination: string };
  marker?: string; onExecute?: () => Promise<void>;
} = {}) {
  const organizationId = args.organizationId ?? org();
  const actorId = args.actorId ?? actor();
  const key = args.key ?? randomUUID();
  const marker = args.marker ?? randomUUID();
  return {
    organizationId,
    actor: { id: actorId, role: args.actorRole ?? 'super_admin', organizationId: args.actorOrganizationId ?? null } as User,
    operationType: 'patient_reassignment', idempotencyKey: key,
    payload: args.payload ?? { patient: 'patient-1', destination: 'doctor-2' },
    execute: async (manager: import('typeorm').EntityManager, operationId: string): Promise<{ result: string }> => {
      await args.onExecute?.();
      await manager.query('INSERT INTO admin_operation_test_effects (operation_id, marker) VALUES ($1, $2)', [operationId, marker]);
      return { result: marker };
    },
  };
}

async function waitForInsertWait(): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const [row] = await db.query(`SELECT 1 FROM pg_stat_activity
      WHERE wait_event_type = 'Lock' AND query ILIKE '%INSERT INTO admin_operations%' LIMIT 1`);
    if (row) return;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error('Concurrent operation request did not wait on the PostgreSQL unique index');
}

describe('PostgreSQL durable admin operation idempotency', () => {
  it('creates once, persists a result, and replays it after commit without executing again', async () => {
    const request = input();
    const result = await service.execute(request);
    const replay = await service.execute({
      ...request,
      payload: { destination: 'doctor-2', patient: 'patient-1' },
      execute: async () => { throw new Error('must not execute on replay'); },
    });
    expect(replay).toEqual(result);
    expect(await db.query('SELECT COUNT(*)::int AS n FROM admin_operation_test_effects WHERE marker = $1', [result.result]))
      .toEqual([{ n: 1 }]);
    const [row] = await db.query('SELECT status, result_json FROM admin_operations WHERE organization_id = $1 AND idempotency_key = $2', [request.organizationId, request.idempotencyKey]);
    expect(row.status).toBe('completed');
    expect(row.result_json).toEqual(result);
  });

  it('rejects changed payloads and actors, while isolating identical keys across organizations', async () => {
    const request = input();
    await service.execute(request);
    await expect(service.execute({ ...request, payload: { patient: 'patient-1', destination: 'doctor-3' } }))
      .rejects.toThrow(/different request payload/);
    await expect(service.execute({ ...request, actor: { ...request.actor, id: actor() } })).rejects.toThrow(/another actor/);
    const differentOrganizationId = org();
    const differentOrg = await service.execute({ ...request, organizationId: differentOrganizationId });
    const differentOrgReplay = await service.execute({ ...request, organizationId: differentOrganizationId, execute: async () => { throw new Error('must replay within organization'); } });
    expect(differentOrgReplay).toEqual(differentOrg);
    const scopedRows = await db.query('SELECT COUNT(*)::int AS n FROM admin_operations WHERE idempotency_key = $1', [request.idempotencyKey]);
    expect(scopedRows[0].n).toBe(2);

    const unauthorized = input({ actorId: actor(), actorRole: 'admin', actorOrganizationId: org(), key: randomUUID() });
    await expect(service.execute(unauthorized)).rejects.toThrow();
    const unauthorizedRows = await db.query('SELECT COUNT(*)::int AS n FROM admin_operations WHERE actor_id = $1', [unauthorized.actor.id]);
    expect(unauthorizedRows[0].n).toBe(0);

    const authorizedOrg = org();
    const scopedAdmin = input({ actorRole: 'admin', actorOrganizationId: authorizedOrg, organizationId: authorizedOrg });
    const original = await service.execute(scopedAdmin);
    await expect(service.execute({
      ...scopedAdmin,
      actor: { ...scopedAdmin.actor, organizationId: org() },
      execute: async () => { throw new Error('unauthorized replay must not execute'); },
    })).rejects.toThrow();
    await expect(service.execute({ ...scopedAdmin, execute: async () => { throw new Error('authorized replay must not execute'); } }))
      .resolves.toEqual(original);
  });

  it('serializes concurrent same-key requests and executes the callback only once', async () => {
    const blocker = gate();
    const request = input({ onExecute: () => blocker.wait() });
    const first = service.execute(request);
    await blocker.reached;
    const second = service.execute({ ...request, execute: async () => { throw new Error('duplicate callback executed'); } });
    try { await waitForInsertWait(); } finally { blocker.release(); }
    const [one, two] = await Promise.all([first, second]);
    expect(two).toEqual(one);
    const rows = await db.query('SELECT COUNT(*)::int AS n FROM admin_operation_test_effects WHERE marker = $1', [one.result]);
    expect(rows[0].n).toBe(1);
  });

  it('lets a waiting same-key request proceed when the first transaction rolls back', async () => {
    const blocker = gate();
    const request = input({ onExecute: async () => { await blocker.wait(); throw new Error('first operation rolled back'); } });
    const first = service.execute(request);
    await blocker.reached;
    const second = service.execute({
      ...request,
      execute: async (manager, operationId) => {
        await manager.query('INSERT INTO admin_operation_test_effects (operation_id, marker) VALUES ($1, $2)', [operationId, 'retry-succeeded']);
        return { result: 'retry-succeeded' };
      },
    });
    const outcomes = Promise.allSettled([first, second]);
    try { await waitForInsertWait(); } finally { blocker.release(); }
    const [firstResult, secondResult] = await outcomes;
    expect(firstResult.status).toBe('rejected');
    expect(secondResult.status).toBe('fulfilled');
    const result = (secondResult as PromiseFulfilledResult<{ result: string }>).value;
    const [operation] = await db.query('SELECT status, result_json FROM admin_operations WHERE organization_id = $1 AND idempotency_key = $2', [request.organizationId, request.idempotencyKey]);
    expect(operation.status).toBe('completed');
    expect(operation.result_json).toEqual(result);
    const effects = await db.query('SELECT COUNT(*)::int AS n FROM admin_operation_test_effects WHERE operation_id = (SELECT id FROM admin_operations WHERE organization_id = $1 AND idempotency_key = $2)', [request.organizationId, request.idempotencyKey]);
    expect(effects[0].n).toBe(1);
  });

  it('rolls back reservation and business effects, allowing a retry with the same key', async () => {
    const request = input();
    const fail = {
      ...request,
      execute: async (manager: import('typeorm').EntityManager, operationId: string) => {
        await manager.query('INSERT INTO admin_operation_test_effects (operation_id, marker) VALUES ($1, $2)', [operationId, 'rolled-back']);
        throw new Error('forced failure after reservation');
      },
    };
    await expect(service.execute(fail)).rejects.toThrow('forced failure after reservation');
    expect(await db.query('SELECT COUNT(*)::int AS n FROM admin_operations WHERE organization_id = $1 AND idempotency_key = $2', [request.organizationId, request.idempotencyKey]))
      .toEqual([{ n: 0 }]);
    expect(await db.query("SELECT COUNT(*)::int AS n FROM admin_operation_test_effects WHERE marker = 'rolled-back'"))
      .toEqual([{ n: 0 }]);
    const retried = await service.execute(request);
    expect(typeof retried.result).toBe('string');
    expect(await db.query('SELECT COUNT(*)::int AS n FROM admin_operation_test_effects WHERE marker = $1', [retried.result]))
      .toEqual([{ n: 1 }]);
  });

  it('enforces the unique key in PostgreSQL and allows distinct keys to create distinct operations', async () => {
    const request = input();
    await service.execute(request);
    const [existing] = await db.query('SELECT actor_id, payload_hash FROM admin_operations WHERE organization_id = $1 AND operation_type = $2 AND idempotency_key = $3', [request.organizationId, request.operationType, request.idempotencyKey]);
    await expect(db.query(`INSERT INTO admin_operations
      (organization_id, actor_id, operation_type, idempotency_key, payload_hash, status, completed_at, result_json)
      VALUES ($1, $2, $3, $4, $5, 'completed', NOW(), '{}'::jsonb)`, [request.organizationId, existing.actor_id, request.operationType, request.idempotencyKey, existing.payload_hash]))
      .rejects.toMatchObject({ driverError: { code: '23505' } });
    // input() fixes one marker per callback, so a distinct operation needs its own callback.
    const second = await service.execute({ ...request, idempotencyKey: randomUUID(), execute: input().execute });
    expect(second.result).not.toBe((await service.execute(request)).result);
    await service.execute({ ...request, operationType: 'another_operation' });
    const rows = await db.query('SELECT COUNT(*)::int AS n FROM admin_operations WHERE organization_id = $1', [request.organizationId]);
    expect(rows[0].n).toBe(3);
  });
});
