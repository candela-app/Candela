import { randomUUID } from 'crypto';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { NO_PERMISSIONS, SUPER_ADMIN_ROLE_ID, type StaffPermissions, type StaffRole } from '@candela/shared';
import type { Response } from 'express';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../auth/auth.service';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { RolesGuard } from '../common/roles.guard';
import { ConsentsService } from '../consents/consents.service';
import { PasswordResetToken } from '../entities/password-reset-token.entity';
import { PatientFollowUp } from '../entities/patient-follow-up.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { UserConsent } from '../entities/user-consent.entity';
import { User } from '../entities/user.entity';
import { PlatformAccountsService } from './platform-accounts.service';
import { PlatformPatientsService } from './platform-patients.service';
import { SuperAdminController } from './super-admin.controller';
import { TeamService } from './team.service';

let db: DataSource;
let team: TeamService;
let auth: AuthService;
let calls: PlatformPatientsService;
let accounts: PlatformAccountsService;
let boss: User;
const mails: Array<{ to: string; text: string }> = [];
const PASSWORD = 'Password-123';
const response = { cookie: () => undefined, clearCookie: () => undefined } as unknown as Response;
const users = () => db.getRepository(User);
const email = () => `${randomUUID()}@example.test`;

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
  const config = { get: () => undefined } as unknown as ConfigService;
  auth = Object.assign(Object.create(AuthService.prototype), {
    dataSource: db, config, users: users(), jwtService: new JwtService({ secret: 'test-only' }),
    passwordResets: db.getRepository(PasswordResetToken), refreshTokens: db.getRepository(RefreshToken),
    mail: { send: async (mail: { to: string; text: string }) => { mails.push(mail); return true; } },
  }) as AuthService;
  team = new TeamService(db, auth);
  calls = new PlatformPatientsService(db);
  accounts = new PlatformAccountsService(db, auth);
  boss = await users().save({ email: email(), name: 'Boss', role: 'super_admin', phone: null, passwordHash: 'x' });
});
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

const makeRole = async (permissions: Partial<StaffPermissions> = {}, showContact = true): Promise<StaffRole> =>
  (await team.saveRole(boss, null, {
    name: randomUUID(), permissions: { ...NO_PERMISSIONS, ...permissions }, showContact, openTestApp: false,
  })).role;

/** Adds someone, and accepts the invitation from the email. */
async function employee(roleId: string) {
  const address = email();
  const { id } = await team.add(boss, { name: 'Asha', email: address, roleId });
  const token = /token=([0-9a-f]+)/.exec(mails.find((mail) => mail.to === address)!.text)![1];
  await auth.acceptPatientInvitation({ token, password: PASSWORD });
  return { id, email: address, user: await users().findOneByOrFail({ id }) };
}
const signIn = (address: string) => auth.login({ email: address, password: PASSWORD }, response, randomUUID());
const row = async (id: string) => (await team.list(boss)).employees.find((item) => item.id === id)!;
async function spark() {
  const user = await users().save({ email: email(), name: 'Spark', role: 'patient', phone: '+919876543210' });
  await db.getRepository(PatientProfile).save({ userId: user.id, origin: 'self_signup' });
  return user;
}
const mayListSparks = (user: User) =>
  new RolesGuard(new Reflector(), db).canActivate({
    getHandler: () => SuperAdminController.prototype.listPatients,
    getClass: () => SuperAdminController,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext);

describe('roles', () => {
  it('starts with Support and Tester, and a tester can open nothing', async () => {
    const { roles } = await team.list(boss);
    const support = roles.find((role) => role.name === 'Support')!;
    const tester = roles.find((role) => role.name === 'Tester')!;
    expect(support).toMatchObject({ permissions: { ...NO_PERMISSIONS, patients: 'manage' }, showContact: true, openTestApp: false });
    expect(tester).toMatchObject({ permissions: NO_PERMISSIONS, showContact: false, openTestApp: true });
  });

  it('refuses a name that is taken, whatever its capital letters, and the name Super Admin', async () => {
    const input = { permissions: NO_PERMISSIONS, showContact: false, openTestApp: false };
    await expect(team.saveRole(boss, null, { ...input, name: 'SUPPORT' })).rejects.toThrow('already a role');
    await expect(team.saveRole(boss, null, { ...input, name: 'super admin' })).rejects.toThrow('already a role');
  });

  it('moves employees to another role before a role in use is deleted', async () => {
    const [old, next] = [await makeRole(), await makeRole()];
    const person = await employee(old.id);
    await expect(team.deleteRole(boss, old.id)).rejects.toThrow('Choose another role');
    await expect(team.deleteRole(boss, old.id, old.id)).rejects.toThrow('Choose another role');
    await team.deleteRole(boss, old.id, next.id);
    expect((await row(person.id)).roleId).toBe(next.id);
  });
});

describe('employees', () => {
  it('invites someone, and counts a changed role from the next request', async () => {
    const support = await makeRole({ patients: 'view' });
    const person = await employee(support.id);
    const session = await signIn(person.email);
    expect(session.user.role).toBe('employee');
    expect(session).toMatchObject({ staff: { roleName: support.name, permissions: { ...NO_PERMISSIONS, patients: 'view' } } });
    expect(await mayListSparks(person.user)).toBe(true);
    await team.saveRole(boss, support.id, { ...support, permissions: NO_PERMISSIONS });
    await expect(mayListSparks(person.user)).rejects.toThrow('do not have access');
    const consents = new ConsentsService(db.getRepository(UserConsent), db.getRepository(PatientProfile));
    expect((await consents.status(person.user)).required).toBe(false);
  });

  it('refuses an email address that has an account', async () => {
    const { id } = await makeRole();
    const patient = await spark();
    await expect(team.add(boss, { name: 'A', email: patient.email.toUpperCase(), roleId: id })).rejects.toThrow('already exists');
    const person = await employee(id);
    await expect(team.add(boss, { name: 'A', email: person.email, roleId: id })).rejects.toThrow('already in the list');
  });

  it('can be a Super Admin, and lose that again', async () => {
    const { id: roleId } = await makeRole();
    const person = await employee(SUPER_ADMIN_ROLE_ID);
    expect(person.user.role).toBe('super_admin');
    expect((await row(person.id)).roleId).toBe(SUPER_ADMIN_ROLE_ID);
    await team.changeRole(boss, person.id, roleId);
    await expect(team.changeRole(person.user, boss.id, roleId)).rejects.toThrow('Only a Super Admin');
    expect((await row(person.id)).roleId).toBe(roleId);
  });

  it('cannot change themselves, or a Super Admin set up on the server', async () => {
    const { id: roleId } = await makeRole();
    const person = await employee(SUPER_ADMIN_ROLE_ID);
    await expect(team.makeInactive(person.user, person.id)).rejects.toThrow('your own access');
    await expect(team.changeRole(person.user, boss.id, roleId)).rejects.toThrow('Employee not found');
    expect((await row(boss.id)).canChange).toBe(false);
  });

  it('is signed out and kept out while inactive, and can come back with the same password', async () => {
    const person = await employee((await makeRole({ patients: 'manage' })).id);
    await signIn(person.email);
    await team.makeInactive(boss, person.id);
    expect(await db.getRepository(RefreshToken).count({ where: { userId: person.id } })).toBe(1);
    const [{ revoked_at: revoked }] = await db.query('SELECT revoked_at FROM refresh_tokens WHERE user_id = $1', [person.id]);
    expect(revoked).not.toBeNull();
    expect((await users().findOneByOrFail({ id: person.id })).sessionVersion).toBe(person.user.sessionVersion + 1);
    await expect(signIn(person.email)).rejects.toThrow('no longer active');
    await expect(mayListSparks(person.user)).rejects.toThrow('do not have access');
    await team.makeActive(boss, person.id);
    expect((await signIn(person.email)).user.id).toBe(person.id);
  });

  it('keeps an inactive Super Admin out too', async () => {
    const person = await employee(SUPER_ADMIN_ROLE_ID);
    await team.makeInactive(boss, person.id);
    await expect(signIn(person.email)).rejects.toThrow('no longer active');
  });

  it('cannot use an invitation from before they were made inactive', async () => {
    const address = email();
    const { id } = await team.add(boss, { name: 'B', email: address, roleId: (await makeRole()).id });
    await team.makeInactive(boss, id);
    const token = /token=([0-9a-f]+)/.exec(mails.find((mail) => mail.to === address)!.text)![1];
    await expect(auth.acceptPatientInvitation({ token, password: PASSWORD })).rejects.toThrow('invalid or has expired');
    await expect(team.resendInvitation(boss, id)).rejects.toThrow('active again first');
  });
});

describe('calls', () => {
  const callBack = { outcome: 'call_back', callBackOn: '2030-01-01' } as const;

  it('shows who called, and hands waiting call-backs over', async () => {
    const support = await makeRole({ patients: 'manage' });
    const [leaving, staying, reader] = [
      await employee(support.id), await employee(support.id), await employee((await makeRole({ patients: 'view' })).id),
    ];
    const [waiting, answered] = [await spark(), await spark()];
    await calls.addFollowUp(leaving.user, waiting.id, callBack);
    await calls.addFollowUp(leaving.user, answered.id, callBack);
    await calls.addFollowUp(leaving.user, answered.id, { outcome: 'reached' });
    expect((await row(leaving.id)).waitingCallBacks).toBe(1);

    await expect(team.makeInactive(boss, leaving.id, reader.id)).rejects.toThrow('who can save calls');
    expect((await row(leaving.id)).inactiveAt).toBeNull();
    await users().update({ id: staying.id }, { name: 'Ravi' });
    await team.makeInactive(boss, leaving.id, staying.id);

    const [call] = (await calls.list(true)).find((item) => item.id === waiting.id)!.followUps;
    expect(call).toMatchObject({ callerName: 'Asha', callBackBy: 'Ravi' });
    expect((await row(staying.id)).waitingCallBacks).toBe(1);
    const old = await db.getRepository(PatientFollowUp).find({ where: { patientId: answered.id, outcome: 'call_back' } });
    expect(old[0].callBackBy).toBe(leaving.id);
  });

  it('leaves phone numbers and email addresses out when the role hides them', async () => {
    const patient = await spark();
    const hidden = (await calls.list(false)).find((item) => item.id === patient.id)!;
    expect(hidden).toMatchObject({ name: 'Spark', email: null, call: null });
    expect(JSON.stringify(hidden)).not.toContain('9876543210');
    const actor = { id: randomUUID(), role: 'employee', access: { showContact: false } } as User;
    expect(await accounts.search(actor, patient.email)).toEqual([]);
  });

  it('never lets an employee reach another employee or a Super Admin', async () => {
    const actor = { id: randomUUID(), role: 'employee', access: { showContact: true } } as User;
    const person = await employee((await makeRole()).id);
    expect(await accounts.search(actor, person.email)).toEqual([]);
    expect(await accounts.search(boss, person.email)).toHaveLength(1);
    await expect(accounts.find(actor, person.id)).rejects.toThrow('not found');
    await expect(accounts.find(actor, boss.id)).rejects.toThrow('not found');
    expect((await accounts.find(boss, person.id)).id).toBe(person.id);
  });
});
