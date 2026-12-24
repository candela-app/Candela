import { createHash, randomUUID } from 'crypto';
import { BadRequestException, ConflictException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Response } from 'express';
import bcrypt from 'bcrypt';
import type { DataSource, Repository } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { PasswordResetToken } from '../entities/password-reset-token.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { User } from '../entities/user.entity';
import { ProfilesService } from '../profiles/profiles.service';
import { ROLES_KEY } from '../common/decorators';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

const oldPassword = 'placeholder-old';
const newPassword = 'placeholder-new';
const jwt = new JwtService({ secret: 'integration-test-only' });
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

let db: DataSource;

beforeAll(async () => { db = await createIntegrationTestDataSource(); });
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

function response() {
  return { cookie: vi.fn(), clearCookie: vi.fn() } as unknown as Response & {
    cookie: ReturnType<typeof vi.fn>; clearCookie: ReturnType<typeof vi.fn>;
  };
}

function service(google?: { googleId: string; email: string }): AuthService {
  return Object.assign(Object.create(AuthService.prototype), {
    users: db.getRepository(User),
    doctors: db.getRepository(DoctorProfile),
    refreshTokens: db.getRepository(RefreshToken),
    passwordResets: db.getRepository(PasswordResetToken),
    jwtService: jwt,
    googleAuth: { verifyIdToken: async () => ({ ...google, name: 'Doctor' }) },
    dataSource: db,
  }) as AuthService;
}

async function createDoctor(): Promise<User> {
  const id = randomUUID();
  await db.getRepository(User).save({
    id, email: `${id}@session.invalid`, passwordHash: await bcrypt.hash(oldPassword, 4),
    name: 'Doctor', phone: null, googleId: null, role: 'doctor', organizationId: null,
  } as User);
  await db.getRepository(DoctorProfile).save({ userId: id, referralCode: id.slice(0, 6).toUpperCase() } as DoctorProfile);
  return db.getRepository(User).findOneByOrFail({ id });
}

const login = (user: User, password = oldPassword) => service().login({ email: user.email, password }, response());

async function authenticate(token: string): Promise<User> {
  const request = { headers: { authorization: `Bearer ${token}` } } as { headers: object; user?: User };
  const guard = new JwtAuthGuard({ getAllAndOverride: () => false } as never, jwt, db.getRepository(User));
  await guard.canActivate({
    getHandler: () => undefined, getClass: () => undefined, switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext);
  return request.user!;
}

const activeTokens = async (userId: string): Promise<number> =>
  (await db.query('SELECT count(*)::int AS n FROM refresh_tokens WHERE user_id = $1 AND revoked_at IS NULL', [userId]))[0].n;

async function createResetLink(userId: string): Promise<string> {
  const raw = randomUUID();
  await db.getRepository(PasswordResetToken).save({
    userId, tokenHash: sha256(raw), purpose: 'password_reset', expiresAt: new Date(Date.now() + 60_000), usedAt: null,
  } as PasswordResetToken);
  return raw;
}

/** Runs `start` until it waits for the user row, commits a new password, then lets it finish. */
async function changePasswordWhileWaiting<T>(userId: string, start: () => Promise<T>): Promise<T | Error> {
  const runner = db.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    await runner.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const pending = start().catch((error: Error) => error);
    const deadline = Date.now() + 8_000;
    for (;;) {
      const [blocked] = await db.query(`SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%"users"%FOR UPDATE%' LIMIT 1`);
      if (blocked) break;
      if (Date.now() > deadline) throw new Error('Nothing waited for the user row');
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    await runner.query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, await bcrypt.hash(newPassword, 4)]);
    await runner.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1', [userId]);
    await runner.commitTransaction();
    return await pending;
  } finally {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
  }
}

describe('PostgreSQL session version', () => {
  it('accepts current tokens, including those issued before the claim existed, and rejects older versions', async () => {
    const user = await createDoctor();
    const { accessToken } = await login(user);
    const legacyToken = await jwt.signAsync({ sub: user.id, role: user.role, email: user.email });
    expect((await authenticate(accessToken)).id).toBe(user.id);
    expect((await authenticate(legacyToken)).id).toBe(user.id);

    await db.query('UPDATE users SET session_version = 1 WHERE id = $1', [user.id]);

    await expect(authenticate(accessToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(authenticate(legacyToken)).rejects.toBeInstanceOf(UnauthorizedException);
    expect((await authenticate((await login(user)).accessToken)).id).toBe(user.id);
  });

  it('cannot lower the version by saving a stale user', async () => {
    const stale = await createDoctor();
    await db.query('UPDATE users SET session_version = 3 WHERE id = $1', [stale.id]);
    await db.getRepository(User).save({ ...stale, name: 'Renamed' });
    expect(await db.getRepository(User).findOneByOrFail({ id: stale.id })).toMatchObject({ name: 'Renamed', sessionVersion: 3 });
  });

  it('does not restore the old password when a profile edit overlaps a password change', async () => {
    const user = await createDoctor();
    const changed = await bcrypt.hash(newPassword, 4);
    const doctors = db.getRepository(DoctorProfile);
    const slowDoctors = Object.assign(Object.create(doctors) as Repository<DoctorProfile>, {
      findOne: async (options: Parameters<typeof doctors.findOne>[0]) => {
        const loaded = await doctors.findOne(options);
        await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, changed]);
        return loaded;
      },
    });
    const profiles = Object.assign(Object.create(ProfilesService.prototype), {
      users: db.getRepository(User), doctors: slowDoctors, getMeProfile: async () => undefined,
    }) as ProfilesService;

    await profiles.patchMeProfile(user, { name: 'Renamed' });

    expect(await db.getRepository(User).findOneByOrFail({ id: user.id })).toMatchObject({ name: 'Renamed', passwordHash: changed });
  });

  it('refuses a login whose password was replaced before its session was created', async () => {
    const user = await createDoctor();
    const result = await changePasswordWhileWaiting(user.id, () => login(user));
    expect(result).toBeInstanceOf(UnauthorizedException);
    expect(await activeTokens(user.id)).toBe(0);
  });

  it('refuses a refresh that overlaps a password change, and clears its cookies', async () => {
    const user = await createDoctor();
    const { refreshToken } = await login(user);
    const res = response();
    const result = await changePasswordWhileWaiting(user.id, () => service().refresh(refreshToken, res));
    expect(result).toBeInstanceOf(UnauthorizedException);
    expect(await activeTokens(user.id)).toBe(0);
    expect(res.cookie).not.toHaveBeenCalled();
    expect(res.clearCookie).toHaveBeenCalled();
  });

  it('replaces the refresh token on refresh and refuses the used one', async () => {
    const user = await createDoctor();
    const { refreshToken } = await login(user);
    const next = await service().refresh(refreshToken, response());
    expect(next.refreshToken).not.toBe(refreshToken);
    expect(await activeTokens(user.id)).toBe(1);
    await expect(service().refresh(refreshToken, response())).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('uses a reset link once, uses up the others and revokes every refresh token', async () => {
    const user = await createDoctor();
    const { accessToken } = await login(user);
    const [link, otherLink] = [await createResetLink(user.id), await createResetLink(user.id)];

    const results = await Promise.allSettled([1, 2].map((n) =>
      service().resetPassword({ token: link, password: `${newPassword}-${n}` })));

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await activeTokens(user.id)).toBe(0);
    await expect(authenticate(accessToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service().resetPassword({ token: otherLink, password: newPassword })).rejects.toThrow(/invalid or has expired/);
    await expect(login(user)).rejects.toBeInstanceOf(UnauthorizedException);
    const winner = results.findIndex((result) => result.status === 'fulfilled') + 1;
    await expect(login(user, `${newPassword}-${winner}`)).resolves.toBeDefined();
  });

  it('ends every other session on a password change and keeps this device signed in', async () => {
    const user = await createDoctor();
    const [here, elsewhere] = [await login(user), await login(user)];
    expect(here.doctor).toMatchObject({ hasPassword: true, suggestPasswordChange: true });
    const link = await createResetLink(user.id);
    const res = response();

    const session = await service().changePassword(
      await authenticate(here.accessToken), { currentPassword: oldPassword, newPassword }, res);

    expect((await authenticate(session.accessToken)).id).toBe(user.id);
    expect(session.doctor).toMatchObject({ hasPassword: true, suggestPasswordChange: false });
    expect(res.cookie).toHaveBeenCalledTimes(2);
    for (const old of [here, elsewhere]) {
      await expect(authenticate(old.accessToken)).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(service().refresh(old.refreshToken, response())).rejects.toBeInstanceOf(UnauthorizedException);
    }
    await expect(service().resetPassword({ token: link, password: oldPassword })).rejects.toThrow(/invalid or has expired/);
    await expect(login(user)).rejects.toBeInstanceOf(UnauthorizedException);
    const refreshed = await service().refresh(session.refreshToken, response());
    expect((await authenticate(refreshed.accessToken)).id).toBe(user.id);
    await expect(login(user, newPassword)).resolves.toBeDefined();
  });

  it('refuses a wrong or unchanged password, and accounts without one, without touching anything', async () => {
    const user = await createDoctor();
    await login(user);
    const change = (actor: User, currentPassword: string, next: string) =>
      service().changePassword(actor, { currentPassword, newPassword: next }, response());

    await expect(change(user, 'placeholder-wrong', newPassword)).rejects.toBeInstanceOf(BadRequestException);
    await expect(change(user, oldPassword, oldPassword)).rejects.toBeInstanceOf(BadRequestException);
    await expect(change({ ...user, passwordHash: null }, oldPassword, newPassword)).rejects.toBeInstanceOf(ConflictException);

    expect(await db.getRepository(User).findOneByOrFail({ id: user.id })).toEqual(user);
    expect(await activeTokens(user.id)).toBe(1);
  });

  it('lets only one of two simultaneous password changes win', async () => {
    const user = await createDoctor();
    const results = await Promise.allSettled([1, 2].map((n) => service().changePassword(
      { ...user }, { currentPassword: oldPassword, newPassword: `${newPassword}-${n}` }, response())));

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({ reason: expect.any(UnauthorizedException) });
    expect((await db.getRepository(User).findOneByOrFail({ id: user.id })).sessionVersion).toBe(1);
    expect(await activeTokens(user.id)).toBe(1);
  });

  it('keeps the old password and sessions when the new session cannot be created', async () => {
    const user = await createDoctor();
    const { accessToken } = await login(user);
    const failing = Object.assign(service(), { jwtService: { signAsync: async () => { throw new Error('signing failed'); } } });

    await expect(failing.changePassword(user, { currentPassword: oldPassword, newPassword }, response())).rejects.toThrow('signing failed');

    expect(await db.getRepository(User).findOneByOrFail({ id: user.id })).toEqual(user);
    expect((await authenticate(accessToken)).id).toBe(user.id);
    expect(await activeTokens(user.id)).toBe(1);
  });

  it('allows only doctors to use the endpoint', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AuthController.prototype.changePassword)).toEqual(['doctor']);
  });

  it('links Google without rewriting the rest of the user', async () => {
    const user = await createDoctor();
    const googleId = randomUUID();
    await service({ googleId, email: user.email }).loginWithGoogle({ idToken: 'placeholder' }, response());
    expect(await db.getRepository(User).findOneByOrFail({ id: user.id })).toEqual({ ...user, googleId });
  });

  it('signing out ends that access token but not other devices', async () => {
    const user = await createDoctor();
    const phone = await login(user);
    const laptop = await login(user);
    await service().logout(phone.refreshToken, response());
    await expect(authenticate(phone.accessToken)).rejects.toThrow();
    expect((await authenticate(laptop.accessToken)).id).toBe(user.id);
  });
});
