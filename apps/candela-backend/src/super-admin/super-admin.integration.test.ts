import { randomUUID } from 'crypto';
import type { ConfigService } from '@nestjs/config';
import { ALL_MODULE_IDS, CONSENT_VERSION, careReason } from '@candela/shared';
import { IsNull, type DataSource } from 'typeorm';
import { AuthService } from '../auth/auth.service';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isStaffOfPausedHospital } from '../common/hospital-pause';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { ConsentsService } from '../consents/consents.service';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { EmergencyAuditLog } from '../entities/emergency-audit-log.entity';
import { GameSession } from '../entities/game-session.entity';
import { Organization } from '../entities/organization.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { Prescription } from '../entities/prescription.entity';
import { PasswordResetToken } from '../entities/password-reset-token.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { UserConsent } from '../entities/user-consent.entity';
import { User, type UserRole } from '../entities/user.entity';
import { PlatformAccountsService } from './platform-accounts.service';
import { PlatformInsightsService } from './platform-insights.service';
import { PlatformPatientsService } from './platform-patients.service';
import { PlatformReportsService } from './platform-reports.service';
import { SuperAdminService } from './super-admin.service';

let db: DataSource;
let service: SuperAdminService;
let platform: PlatformPatientsService;
let consents: ConsentsService;
let auth: AuthService;
let accounts: PlatformAccountsService;
let reports: PlatformReportsService;
const sentMail: string[] = [];
const lastToken = () => /token=([0-9a-f]+)/.exec(sentMail[sentMail.length - 1])![1];

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
  const config = { get: () => undefined } as unknown as ConfigService;
  auth = Object.assign(Object.create(AuthService.prototype), {
    dataSource: db, config,
    users: db.getRepository(User), patients: db.getRepository(PatientProfile), doctors: db.getRepository(DoctorProfile),
    passwordResets: db.getRepository(PasswordResetToken),
    docid: { getPendingForPatient: async () => null, listHistoryCodes: async () => [] },
    mail: { send: async (mail: { text: string }) => { sentMail.push(mail.text); return true; } },
  }) as AuthService;
  service = new SuperAdminService(db, auth);
  accounts = new PlatformAccountsService(db, auth);
  reports = new PlatformReportsService(db, config, auth);
  platform = new PlatformPatientsService(db);
  consents = new ConsentsService(db.getRepository(UserConsent), db.getRepository(PatientProfile));
});
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

const code = () => randomUUID().slice(0, 6).toUpperCase();
const hospital = () => db.getRepository(Organization).save({ name: 'Hospital', code: code() });
const person = (role: UserRole, extra: Partial<User> = {}) =>
  db.getRepository(User).save({ email: `${randomUUID()}@example.test`, name: 'Test Person', role, phone: '+919876543210', ...extra });

async function doctor(...links: Array<[Organization, 'active' | 'ended']>): Promise<User> {
  const user = await person('doctor', { organizationId: links[0][0].id });
  await db.getRepository(DoctorProfile).save({ userId: user.id, referralCode: code() });
  for (const [index, [org, membershipStatus]] of Array.from(links.entries())) {
    await db.getRepository(DoctorOrganizationMembership).save({
      doctorId: user.id, organizationId: org.id, membershipStatus, isPrimary: index === 0 && membershipStatus === 'active',
      joinedAt: new Date(), endedAt: membershipStatus === 'ended' ? new Date() : null,
    });
  }
  return user;
}

async function patient(extra: Partial<PatientProfile> = {}): Promise<User> {
  const user = await person('patient');
  await db.getRepository(PatientProfile).save({ userId: user.id, origin: 'self_signup', ...extra });
  return user;
}

let sessionNumber = 0;
function session(patientId: string, recordedAt: Date) {
  sessionNumber += 1;
  return db.getRepository(GameSession).insert({
    patientId, gameId: 'sorting', recordedAt, sessionNumber, clientEventId: randomUUID(), gameName: 'Sorting', levelId: null,
    durationSec: 60, correct: 1, wrongTaps: 0, misses: 0, timeouts: 0, accuracy: 100, avgReactionSec: 1,
    medianReactionSec: 1, efficiencyIndex: 1, reactionMs: [], stimuliCount: 1,
  });
}
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
const version = async (user: User) => (await db.getRepository(User).findOneByOrFail({ id: user.id })).sessionVersion;

describe('hospital list', () => {
  it('shows basic details only, and says nothing about who works or practises there', async () => {
    const org = await hospital();
    await person('admin', { organizationId: org.id, name: 'Admin' });
    await doctor([org, 'active']);
    await patient({ organizationId: org.id });
    const row = (await service.listOrganizations()).find((item) => item.id === org.id)!;
    expect(await service.getOrganization(org.id)).toEqual(row);
    expect(row).toMatchObject({ name: 'Hospital', adminName: 'Admin', adminInvitationPending: true, pausedAt: null });
    expect(Object.keys(row).sort()).toEqual([
      'adminEmail', 'adminInvitationPending', 'adminName', 'adminPhone', 'code', 'contactEmail', 'createdAt', 'id', 'name', 'pausedAt',
    ]);
  });
});

describe('inviting a hospital', () => {
  const create = () =>
    service.createOrganization({ name: 'New Hospital', code: code(), contactEmail: `${randomUUID()}@example.test`, adminName: 'Asha' });

  it('emails the administrator a link to set their own password, and the link works once', async () => {
    const created = await create();
    expect(created).toMatchObject({ adminInvitationPending: true, adminPhone: null, invitation: { emailSent: true } });
    const first = lastToken();
    await service.resendAdminInvitation(created.id);
    const second = lastToken();
    await expect(auth.acceptPatientInvitation({ token: first, password: 'long-enough-1' })).rejects.toThrow('invalid or has expired');
    await auth.acceptPatientInvitation({ token: second, password: 'long-enough-1' });
    await expect(auth.acceptPatientInvitation({ token: second, password: 'long-enough-2' })).rejects.toThrow('invalid or has expired');
    expect((await service.getOrganization(created.id)).adminInvitationPending).toBe(false);
    await expect(service.resendAdminInvitation(created.id)).rejects.toThrow('already activated');
  });

  it('leaves no hospital behind when the email address is taken', async () => {
    const taken = await person('patient');
    const before = await db.getRepository(Organization).count();
    await expect(
      service.createOrganization({ name: 'Other', code: code(), contactEmail: taken.email, adminName: 'A' }),
    ).rejects.toThrow('email already exists');
    expect(await db.getRepository(Organization).count()).toBe(before);
  });
});

describe('platform totals', () => {
  it('puts every patient in one trial group', async () => {
    const before = await reports.metrics();
    await patient();
    await patient({ trialStartedAt: daysAgo(1), trialEndsAt: daysAgo(-6) });
    await patient({ trialStartedAt: daysAgo(6), trialEndsAt: daysAgo(-1) });
    const returned = await patient({ trialStartedAt: daysAgo(20), trialEndsAt: daysAgo(13) });
    await session(returned.id, daysAgo(2));
    const { totalPatients, trials } = await reports.metrics();
    expect(totalPatients - before.totalPatients).toBe(4);
    expect(trials).toEqual({
      notStarted: before.trials.notStarted + 1,
      active: before.trials.active + 2,
      endingSoon: before.trials.endingSoon + 1,
      ended: before.trials.ended + 1,
      practisedAfterEnd: before.trials.practisedAfterEnd + 1,
    });
    expect((await reports.trials()).find((row) => row.id === returned.id)?.lastPracticeAt).not.toBeNull();
  });

  it('groups patients by their last practice and follows each starting week', async () => {
    const before = await reports.activity('Asia/Kolkata');
    const [recent, late, gone] = await Promise.all(
      [40, 40, 40].map((days) => patient({ accountActivatedAt: daysAgo(days), trialStartedAt: daysAgo(days), trialEndsAt: daysAgo(days - 7) })),
    );
    await patient({ accountActivatedAt: new Date() });
    await patient(); // an invitation nobody opened is not counted
    await session(recent.id, daysAgo(31)); // week 2 of the trial
    await session(recent.id, new Date());
    await session(late.id, daysAgo(15));
    await session(gone.id, daysAgo(35));
    const after = await reports.activity('Asia/Kolkata');
    const gained = (key: keyof typeof after.groups) => after.groups[key] - before.groups[key];
    expect([gained('last7Days'), gained('last30Days'), gained('longer'), gained('never')]).toEqual([1, 1, 1, 1]);
    expect(after.days).toHaveLength(30);
    expect(after.days[29].sessions - before.days[29].sessions).toBe(1);
    expect(after.sessionsLast7Days - before.sessionsLast7Days).toBe(1);
    expect(after.retention.find((row) => row.patients === 3)?.returned).toEqual([1, 0, 1]);
    await expect(reports.activity('Mars/Base')).rejects.toThrow('Unknown time zone');
  });
});

describe('insights', () => {
  it('counts games, places, ages and weeks, and names no patient, hospital or doctor', async () => {
    const insights = new PlatformInsightsService(db, platform);
    const org = await hospital();
    const before = await insights.insights('Asia/Kolkata');
    const activated = { accountActivatedAt: new Date() };
    const player = await patient({ ...activated, city: ' warangal', dateOfBirth: '1990-01-01' });
    await patient({ ...activated, city: 'WARANGAL ', origin: 'doctor_created', organizationId: org.id });
    await patient({ city: 'Warangal' }); // an invitation nobody opened is not counted
    await db.getRepository(Prescription).insert({ patientId: player.id, moduleId: 'sorting', levels: [] });
    await session(player.id, daysAgo(1));
    await session(player.id, daysAgo(8));
    await session(player.id, daysAgo(40));

    const after = await insights.insights('Asia/Kolkata');
    const sorting = (list: typeof after) => list.games.find((game) => game.gameId === 'sorting')!;
    expect(sorting(after).sessions - sorting(before).sessions).toBe(2);
    expect(sorting(after).patients - sorting(before).patients).toBe(1);
    expect(sorting(after).prescribedTo - sorting(before).prescribedTo).toBe(1);
    expect(after.games).toHaveLength(ALL_MODULE_IDS.length);
    expect(after.places.find((place) => place.name === 'Warangal')).toEqual({ name: 'Warangal', patients: 2, practising: 1 });
    expect(after.sessions.now - before.sessions.now).toBe(1);
    expect(after.sessions.before - before.sessions.before).toBe(1);
    expect(after.newPatients.now - before.newPatients.now).toBe(2);
    const age = (list: typeof after, label: string) => list.ages.find((row) => row.label === label)!.patients;
    expect(age(after, '18 to 39') - age(before, '18 to 39')).toBe(1);
    expect(age(after, 'Not given') - age(before, 'Not given')).toBe(1);
    expect(after.joined).toHaveLength(8);
    expect(after.joined[7].hospital - before.joined[7].hospital).toBe(1);
    expect(after.joined[7].direct - before.joined[7].direct).toBe(1);
    const sum = (list: number[]) => list.reduce((total, value) => total + value, 0);
    expect(sum(after.weekdays)).toBe(sum(after.dayParts));
    expect(sum(after.weekdays) - sum(before.weekdays)).toBe(2);
    expect(after.care.no_games - before.care.no_games).toBe(1);
    expect(JSON.stringify(after)).not.toMatch(new RegExp(`${org.id}|${player.id}|Test Person`));
  });

  it('opens a call list of the same length as each number', async () => {
    const { care } = await new PlatformInsightsService(db, platform).insights();
    const list = await platform.list();
    for (const [reason, total] of Object.entries(care)) {
      expect(list.filter((row) => careReason(row) === reason)).toHaveLength(total);
    }
  });
});

describe('accounts', () => {
  it('finds people by part of a name or email, without saying where they belong', async () => {
    const org = await hospital();
    const found = await doctor([org, 'active']);
    await expect(accounts.search(' a ')).rejects.toThrow('at least 3');
    expect(await accounts.search('%%%')).toEqual([]);
    const [row] = await accounts.search(found.email.slice(0, 20).toUpperCase());
    expect(row).toMatchObject({ id: found.id, role: 'doctor', invitationPending: true, lastSeenAt: null });
    expect(JSON.stringify(row)).not.toContain(org.id);
    expect(Object.keys(row).filter((key) => /org|hospital|referral|patient/i.test(key))).toEqual([]);
  });

  it('sends a reset link only to accounts with a password, and signs a person out everywhere', async () => {
    const user = await person('patient', { passwordHash: 'x' });
    await expect(auth.sendPasswordReset(await person('patient'))).rejects.toThrow('no password');
    expect(await auth.sendPasswordReset(user)).toEqual({ emailSent: true });
    await db.getRepository(RefreshToken).save({
      userId: user.id, tokenHash: randomUUID().replaceAll('-', '').repeat(2), expiresAt: daysAgo(-1), revokedAt: null,
    });
    await auth.signOutEverywhere(user.id);
    expect(await version(user)).toBe(1);
    expect(await db.getRepository(RefreshToken).countBy({ userId: user.id, revokedAt: IsNull() })).toBe(0);
  });
});

describe('turning a game off', () => {
  it('can be repeated, undone, and reaches patients', async () => {
    const [actor, user] = [await person('super_admin'), await patient({ accountActivatedAt: new Date() })];
    await expect(service.setGameOn(actor, 'chess', false)).rejects.toThrow('Unknown game');
    await service.setGameOn(actor, 'sorting', false);
    expect(await service.setGameOn(actor, 'sorting', false)).toEqual(['sorting']);
    const session = await auth.toSession(user);
    expect(session.allowedModuleIds).toHaveLength(ALL_MODULE_IDS.length - 1);
    expect(session.disabledModuleIds).toEqual(['sorting']);
    await expect(auth.addPrescription(actor.id, user.id, 'sorting')).rejects.toThrow('turned this game off');
    expect(await service.setGameOn(actor, 'sorting', true)).toEqual([]);
    expect((await auth.toSession(user)).allowedModuleIds).toHaveLength(ALL_MODULE_IDS.length);
  });
});

describe('audit log', () => {
  it('pages newest first, names the record, and leaves out hospital events and saved details', async () => {
    const [actor, org] = [await person('super_admin', { name: 'Owner' }), await hospital()];
    const logs = db.getRepository(EmergencyAuditLog);
    const base = { actorUserId: actor.id, actorRole: 'super_admin' as const, outcome: 'success' as const };
    for (let i = 0; i < 52; i += 1) {
      await logs.save({ ...base, resourceType: 'organization', resourceId: org.id, action: 'pause_organization', reason: `r${i}`, afterJson: { doctorCount: 9 } });
    }
    await logs.save({ ...base, resourceType: 'announcement', resourceId: randomUUID(), action: 'delete_announcement', reason: null, afterJson: { title: 'Old news' } });
    await db.query(
      `INSERT INTO platform_audit_logs (action, actor_id, target_entity_type, target_entity_id, outcome)
       VALUES ('global_doctor_deleted', $1, 'doctor', $2, 'success')`, [actor.id, randomUUID()]);

    const [newest] = (await reports.auditLogs({ kind: 'announcements' })).entries;
    expect(newest).toMatchObject({ actorName: 'Owner', resourceName: 'Old news', reason: null });
    expect((await reports.auditLogs({ kind: 'accounts' })).entries[0].action).toBe('global_doctor_deleted');

    const first = await reports.auditLogs({ kind: 'hospitals' });
    expect(first.entries).toHaveLength(50);
    expect(first.entries[0]).toMatchObject({ resourceName: 'Hospital', reason: 'r51' });
    const second = await reports.auditLogs({ kind: 'hospitals', before: first.nextBefore! });
    expect(second.entries.map((entry) => entry.reason)).toEqual(['r1', 'r0']);
    expect(second.nextBefore).toBeNull();
    expect(JSON.stringify(first)).not.toContain('doctorCount');
  });
});

describe('pausing a hospital', () => {
  it('locks out its staff only, and can be undone', async () => {
    const [paused, running] = [await hospital(), await hospital()];
    const admin = await person('admin', { organizationId: paused.id });
    const only = await doctor([paused, 'active']);
    const both = await doctor([paused, 'active'], [running, 'active']);
    const elsewhere = await doctor([running, 'active'], [paused, 'ended']);
    const sick = await patient({ organizationId: paused.id });
    const people = [admin, only, both, elsewhere, sick];
    const locked = () => Promise.all(people.map((user) => isStaffOfPausedHospital(db.manager, user)));

    await service.setOrganizationPaused(paused.id, true);
    expect(await locked()).toEqual([true, true, false, false, false]);
    expect(await Promise.all(people.map(version))).toEqual([1, 1, 0, 0, 0]);

    await service.setOrganizationPaused(paused.id, true); // a second click signs nobody out again
    expect(await version(admin)).toBe(1);

    expect(await service.setOrganizationPaused(paused.id, false)).toEqual({ pausedAt: null });
    expect(await locked()).toEqual([false, false, false, false, false]);
  });
});

describe('follow-up calls', () => {
  const find = async (user: User) => (await platform.list()).find((row) => row.id === user.id)!;

  it('shows the phone number until the patient asks not to be called', async () => {
    const [user, actor] = [await patient(), await person('super_admin')];
    await session(user.id, daysAgo(9));
    expect(await find(user)).toMatchObject({
      call: { name: 'Test Person', phone: '+919876543210', isGuardian: false },
      callsOff: false, sessionCount: 1, organizationName: null, followUps: [],
    });

    await platform.addFollowUp(actor, user.id, { outcome: 'call_back', note: 'Evening', callBackOn: '2026-12-30' });
    await platform.addFollowUp(actor, user.id, { outcome: 'do_not_call', callBackOn: '2026-12-30' });
    const row = await find(user);
    expect(row).toMatchObject({ call: null, callsOff: true });
    await expect(platform.addFollowUp(actor, user.id, { outcome: 'reached' })).rejects.toThrow('asked not to be called');
    expect(row.followUps.map((call) => [call.outcome, call.note, call.callBackOn])).toEqual([
      ['do_not_call', null, null],
      ['call_back', 'Evening', '2026-12-30'],
    ]);
    expect(await consents.supportCalls(user)).toEqual({ allowed: false });
  });

  it('calls the guardian of a child, and the patient can turn calls off and on', async () => {
    const child = await patient({ dateOfBirth: '2020-01-01', guardianName: 'Asha Rao', guardianPhone: '+919000000000' });
    await consents.give(child, { version: CONSENT_VERSION, givenBy: 'guardian', guardianName: 'Asha Rao', guardianRelationship: 'parent' });
    await consents.setSupportCalls(child, false);
    expect((await find(child)).call).toBeNull();
    await consents.setSupportCalls(child, true);
    expect((await find(child)).call).toEqual({ name: 'Asha Rao', phone: '+919000000000', isGuardian: true });
  });
});
