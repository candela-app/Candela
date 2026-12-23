import { randomUUID } from 'crypto';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntegrationTestDataSource } from './integration-test-database';
import { Organization } from '../entities/organization.entity';
import { PlatformAuditLog } from '../entities/platform-audit-log.entity';
import { User } from '../entities/user.entity';
import { AddPlatformAuditLogs1805000000000 } from '../migrations/1805000000000-AddPlatformAuditLogs';
import { PlatformAuditService } from '../platform-audit/platform-audit.service';

let db: DataSource;
const service = new PlatformAuditService();

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
});

afterAll(async () => {
  if (db?.isInitialized) await db.destroy();
});

describe('PostgreSQL platform audit foundation', () => {
  it('persists a successful global doctor deletion event with optional organization and restricted metadata', async () => {
    const targetEntityId = randomUUID();
    const operationId = randomUUID();
    const actorId = randomUUID();
    await db.query(`INSERT INTO admin_operations
      (id, organization_id, actor_id, operation_type, idempotency_key, payload_hash, status, completed_at, result_json)
      VALUES ($1, $2, $3, 'test_platform_event', $4, $5, 'completed', NOW(), '{}'::jsonb)`,
    [operationId, randomUUID(), actorId, randomUUID(), 'b'.repeat(64)]);
    await service.record(db.manager, {
      action: 'global_doctor_deleted', actorId, targetEntityType: 'doctor', targetEntityId,
      organizationId: null, outcome: 'success', operationId, metadata: { affected_patient_count: 3 },
    });
    await expect(service.record(db.manager, {
      action: 'global_doctor_deleted', actorId, targetEntityType: 'doctor', targetEntityId: randomUUID(),
      organizationId: null, outcome: 'success', operationId: randomUUID(), metadata: null,
    })).rejects.toMatchObject({ driverError: { code: '23503' } });
    const saved = await db.getRepository(PlatformAuditLog).findOneByOrFail({ targetEntityId });
    expect(saved.operationId).toBe(operationId);
    expect(saved.metadata).toEqual({ affected_patient_count: 3 });
    expect(saved.organizationId).toBeNull();
  });

  it('rolls back the platform audit insert when the caller transaction rolls back', async () => {
    const actorId = randomUUID();
    const targetEntityId = randomUUID();
    await expect(db.transaction(async (manager) => {
      await service.record(manager, {
        action: 'global_doctor_deleted', actorId, targetEntityType: 'doctor', targetEntityId,
        outcome: 'success', metadata: { affected_patient_count: 0 },
      });
      throw new Error('forced caller rollback');
    })).rejects.toThrow('forced caller rollback');
    expect(await db.getRepository(PlatformAuditLog).countBy({ targetEntityId })).toBe(0);
  });

  it('propagates a database foreign-key failure through the supplied manager', async () => {
    await expect(service.record(db.manager, {
      action: 'global_doctor_deleted', actorId: randomUUID(), targetEntityType: 'doctor',
      targetEntityId: randomUUID(), outcome: 'success', operationId: randomUUID(),
    })).rejects.toMatchObject({ driverError: { code: '23503' } });
  });

  it('rejects direct UPDATE and DELETE operations', async () => {
    const result = await db.getRepository(PlatformAuditLog).insert({
      action: 'global_doctor_deleted', actorId: randomUUID(), targetEntityType: 'doctor',
      targetEntityId: randomUUID(), organizationId: null, outcome: 'success', operationId: null, metadata: null,
    });
    const id = result.identifiers[0].id as string;
    await expect(db.query('UPDATE platform_audit_logs SET outcome = $2 WHERE id = $1', [id, 'failure']))
      .rejects.toMatchObject({ driverError: { code: '55000' } });
    await expect(db.query('DELETE FROM platform_audit_logs WHERE id = $1', [id]))
      .rejects.toMatchObject({ driverError: { code: '55000' } });
    expect(await db.getRepository(PlatformAuditLog).countBy({ id })).toBe(1);
  });

  it('preserves actor, target and organization UUIDs after related records are deleted', async () => {
    const organizationId = randomUUID();
    const actorId = randomUUID();
    const targetEntityId = randomUUID();
    await db.getRepository(Organization).save({
      id: organizationId, name: `Platform audit ${organizationId}`, code: organizationId.slice(0, 12), contactEmail: null,
    } as Organization);
    for (const [id, role] of [[actorId, 'super_admin'], [targetEntityId, 'doctor']] as const) {
      await db.getRepository(User).save({
        id, organizationId: null, email: `${id}@platform-audit.test.invalid`, passwordHash: null,
        name: role, phone: null, googleId: null, role,
      } as User);
    }
    const result = await db.getRepository(PlatformAuditLog).insert({
      action: 'global_doctor_deleted', actorId, targetEntityType: 'doctor', targetEntityId,
      organizationId, outcome: 'success', operationId: null, metadata: null,
    });
    const id = result.identifiers[0].id as string;
    await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[actorId, targetEntityId]]);
    await db.query('DELETE FROM organizations WHERE id = $1', [organizationId]);
    const saved = await db.getRepository(PlatformAuditLog).findOneByOrFail({ id });
    expect(saved.actorId).toBe(actorId);
    expect(saved.targetEntityId).toBe(targetEntityId);
    expect(saved.organizationId).toBe(organizationId);
  });

  it('runs the platform audit migration up and down in an isolated PostgreSQL schema', async () => {
    const queryRunner = db.createQueryRunner();
    const schema = `platform_audit_${randomUUID().replaceAll('-', '')}`;
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      await queryRunner.query(`CREATE SCHEMA ${schema}`);
      await queryRunner.query(`SET LOCAL search_path TO ${schema}, public`);
      const migration = new AddPlatformAuditLogs1805000000000();
      await migration.up(queryRunner);
      const table = await queryRunner.query(`SELECT table_name FROM information_schema.tables
        WHERE table_schema = $1 AND table_name = 'platform_audit_logs'`, [schema]);
      expect(table).toHaveLength(1);
      const trigger = await queryRunner.query(`SELECT tgname FROM pg_trigger
        WHERE tgrelid = 'platform_audit_logs'::regclass AND tgname = 'trg_platform_audit_logs_immutable'`);
      expect(trigger).toHaveLength(1);
      await migration.down(queryRunner);
      const removed = await queryRunner.query(`SELECT table_name FROM information_schema.tables
        WHERE table_schema = $1 AND table_name = 'platform_audit_logs'`, [schema]);
      expect(removed).toHaveLength(0);
      await queryRunner.rollbackTransaction();
    } catch (error) {
      if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  });
});
