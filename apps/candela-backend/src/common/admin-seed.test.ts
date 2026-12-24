import bcrypt from 'bcrypt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedAdminUsers } from './admin-seed';

const EMAIL = 'testhospital@candela.com';

function setup(existing: Record<string, unknown> | null) {
  const users = {
    findOne: vi.fn(async () => existing),
    find: vi.fn(async () => [{ id: 'doctor-1', role: 'doctor', organizationId: null }]),
    update: vi.fn(),
    create: vi.fn((v) => v),
    save: vi.fn(async (v) => v),
  };
  const orgs = { findOne: vi.fn(async () => ({ id: 'org-1' })), create: vi.fn((v) => v), save: vi.fn() };
  const run = (overwrite: boolean) => seedAdminUsers(users as never, orgs as never, { overwrite });
  return { users, run };
}

describe('test hospital admin seed', () => {
  beforeEach(() => {
    for (const key of Object.keys(process.env)) {
      if (/^ADMIN_/.test(key)) vi.stubEnv(key, '');
    }
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('leaves an existing account and unassigned doctors untouched', async () => {
    vi.stubEnv('ORG_ADMIN_PASSWORD', 'seed-test-value');
    const { users, run } = setup({ email: EMAIL, passwordHash: 'current' });
    await run(false);
    expect(users.save).not.toHaveBeenCalled();
    expect(users.update).not.toHaveBeenCalled();
  });

  it('does not create the account without a configured password', async () => {
    vi.stubEnv('ORG_ADMIN_PASSWORD', '');
    const { users, run } = setup(null);
    await run(false);
    expect(users.save).not.toHaveBeenCalled();
  });

  it('creates a missing account from the environment', async () => {
    vi.stubEnv('ORG_ADMIN_PASSWORD', 'seed-test-value');
    const { users, run } = setup(null);
    await run(false);
    const saved = users.save.mock.calls[0][0] as { email: string; passwordHash: string };
    expect(saved.email).toBe(EMAIL);
    expect(await bcrypt.compare('seed-test-value', saved.passwordHash)).toBe(true);
  });

  it('rotates the password only when overwrite is on and a password is configured', async () => {
    vi.stubEnv('ORG_ADMIN_PASSWORD', 'seed-test-value');
    const rotated = setup({ email: EMAIL, passwordHash: 'current' });
    await rotated.run(true);
    expect(rotated.users.save).toHaveBeenCalledTimes(1);

    vi.stubEnv('ORG_ADMIN_PASSWORD', '');
    const kept = setup({ email: EMAIL, passwordHash: 'current' });
    await kept.run(true);
    expect(kept.users.save).not.toHaveBeenCalled();
  });
});
