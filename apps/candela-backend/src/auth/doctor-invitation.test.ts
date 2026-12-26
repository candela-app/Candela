import { createHash } from 'crypto';
import { ConflictException, BadRequestException, NotFoundException } from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../entities/user.entity';
import { AuthService } from './auth.service';
import { CreateAccountDto } from './dto';

type Row = { userId: string; tokenHash: string; purpose: string; expiresAt: Date; usedAt: Date | null };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const admin = { id: 'admin-1', role: 'admin', organizationId: 'org-a' } as User;
const details = { name: 'Asha Rao', phone: '+919999999999', email: 'asha@example.com' };

let users: User[];
let tokens: Row[];
let activeMembership: boolean;
const send = vi.fn(async (_mail: { to: string; text: string }) => true);

function build() {
  const userRepo = {
    findOne: async ({ where }: { where: Partial<User> }) =>
      users.find((u) => Object.entries(where).every(([k, v]) => u[k as keyof User] === v)) ?? null,
    create: (input: Partial<User>) => ({ id: 'doctor-1', googleId: null, createdAt: new Date(), ...input }) as User,
    save: async (user: User) => {
      if (!users.includes(user)) users.push(user);
      return user;
    },
  };
  const tokenRepo = {
    findOne: async ({ where }: { where: { tokenHash: string } }) =>
      tokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
    create: (input: Row) => ({ ...input }),
    save: async (row: Row) => {
      if (!tokens.includes(row)) tokens.push(row);
      return row;
    },
    update: async (where: { userId: string; purpose: string }, patch: Partial<Row>) => {
      for (const t of tokens) {
        if (t.userId === where.userId && t.purpose === where.purpose && !t.usedAt) Object.assign(t, patch);
      }
    },
  };
  const repos: Record<string, unknown> = {
    User: userRepo,
    PasswordResetToken: tokenRepo,
    DoctorOrganizationMembership: { exists: async () => activeMembership },
  };
  const dataSource = {
    getRepository: (entity: { name: string }) => repos[entity.name] ?? {},
    transaction: async (run: (m: unknown) => Promise<unknown>) => run(dataSource),
  };
  const none = {} as never;
  return new AuthService(
    userRepo as never,
    { findOne: async () => ({ id: 'org-a', name: 'Test Hospital' }) } as never,
    { findOne: async () => null, exists: async () => false, save: async (d: unknown) => d, create: (d: unknown) => d } as never,
    none, none, none,
    tokenRepo as never,
    none, none, none, none,
    { send } as never,
    { get: (key: string) => (key === 'FRONTEND_URL' ? 'https://app.example' : undefined) } as never,
    { ensureActiveMembership: async () => ({}) } as never,
    dataSource as never,
  );
}

const lastToken = () => /accept-invitation\?token=([0-9a-f]+)/.exec(send.mock.calls.at(-1)![0].text)![1];

beforeEach(() => {
  users = [];
  tokens = [];
  activeMembership = true;
  send.mockClear();
  send.mockResolvedValue(true);
});

describe('doctor invitations', () => {
  it('accepts a doctor without a password but still refuses a short one', async () => {
    expect(await validate(plainToInstance(CreateAccountDto, details))).toHaveLength(0);
    expect(await validate(plainToInstance(CreateAccountDto, { ...details, password: 'short' }))).toHaveLength(1);
  });

  it('emails a link that sets the first password, once', async () => {
    const auth = build();
    const created = await auth.createDoctor(details, admin.id, 'org-a');
    expect(created.invitation?.emailSent).toBe(true);
    expect(users[0].passwordHash).toBeNull();
    expect(send.mock.calls[0][0].text).toContain('Test Hospital');
    const token = lastToken();
    expect(tokens[0].tokenHash).toBe(hash(token));

    await auth.acceptPatientInvitation({ token, password: 'password1' });
    expect(users[0].passwordHash).toBeTruthy();
    await expect(auth.acceptPatientInvitation({ token, password: 'password2' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(auth.resendDoctorInvitation(admin, 'doctor-1', 'org-a')).rejects.toBeInstanceOf(ConflictException);
  });

  it('sends no email when an older app supplies a password', async () => {
    const created = await build().createDoctor({ ...details, password: 'password1' }, admin.id, 'org-a');
    expect(created.invitation).toBeNull();
    expect(users[0].passwordHash).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps the doctor when the email fails, and a resend replaces the old link', async () => {
    const auth = build();
    send.mockResolvedValueOnce(false);
    expect((await auth.createDoctor(details, admin.id, 'org-a')).invitation?.emailSent).toBe(false);
    const first = lastToken();
    await auth.resendDoctorInvitation(admin, 'doctor-1', 'org-a');
    await expect(auth.acceptPatientInvitation({ token: first, password: 'password1' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(auth.acceptPatientInvitation({ token: lastToken(), password: 'password1' })).resolves.toEqual({ ok: true });
  });

  it('refuses a resend for a doctor outside the admin organisation', async () => {
    const auth = build();
    await auth.createDoctor(details, admin.id, 'org-b');
    activeMembership = false;
    await expect(auth.resendDoctorInvitation(admin, 'doctor-1', 'org-a')).rejects.toBeInstanceOf(NotFoundException);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not accept a doctor link for another role or a reset link as an invitation', async () => {
    const auth = build();
    users.push({ id: 'p1', role: 'patient', passwordHash: null } as User);
    const expiresAt = new Date(Date.now() + 60_000);
    tokens.push(
      { userId: 'p1', tokenHash: hash('a'.repeat(32)), purpose: 'doctor_invitation', expiresAt, usedAt: null },
      { userId: 'p1', tokenHash: hash('b'.repeat(32)), purpose: 'password_reset', expiresAt, usedAt: null },
    );
    for (const token of ['a'.repeat(32), 'b'.repeat(32)]) {
      await expect(auth.acceptPatientInvitation({ token, password: 'password1' })).rejects.toBeInstanceOf(BadRequestException);
    }
  });
});
