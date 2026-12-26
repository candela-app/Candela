import { randomUUID } from 'crypto';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../auth/auth.service';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { DocIdRequest } from '../entities/docid-request.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { GameSession } from '../entities/game-session.entity';
import { Organization } from '../entities/organization.entity';
import { PasswordResetToken } from '../entities/password-reset-token.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User, type UserRole } from '../entities/user.entity';
import { OrganizationAuditService } from '../historical-records/organization-audit.service';
import { AdministratorsService } from './administrators.service';
import { HospitalReportsService } from './hospital-reports.service';

let db: DataSource;
let admins: AdministratorsService;
let reports: HospitalReportsService;
let sentTo: string[] = [];
let sessionNumber = 0;

beforeAll(async () => {
  db = await createIntegrationTestDataSource();
  const auth = Object.assign(Object.create(AuthService.prototype), {
    dataSource: db, config: { get: () => undefined } as unknown as ConfigService,
    users: db.getRepository(User), passwordResets: db.getRepository(PasswordResetToken),
    mail: { send: async (mail: { to: string }) => { sentTo.push(mail.to); return true; } },
  }) as AuthService;
  admins = new AdministratorsService(db, auth, new OrganizationAuditService());
  reports = new HospitalReportsService(db);
});
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

const code = () => randomUUID().slice(0, 6).toUpperCase();
const hospital = () => db.getRepository(Organization).save({ name: 'Hospital', code: code() });
const person = (role: UserRole, extra: Partial<User> = {}) =>
  db.getRepository(User).save({ email: `${randomUUID()}@example.test`, name: 'Test Person', role, ...extra });
const adminOf = (org: Organization, name = 'First Admin') =>
  person('admin', { organizationId: org.id, name, passwordHash: 'not-a-real-hash' });
const reload = (user: { id: string }) => db.getRepository(User).findOneByOrFail({ id: user.id });
const details = (extra = {}) => ({ name: 'Second Admin', email: `${randomUUID()}@example.test`, phone: '+919876543210', ...extra });

async function doctorAt(org: Organization, extra: Partial<User> = {}): Promise<User> {
  const user = await person('doctor', { name: 'Doctor', ...extra });
  await db.getRepository(DoctorProfile).save({ userId: user.id, referralCode: code() });
  await db.getRepository(DoctorOrganizationMembership).save({
    doctorId: user.id, organizationId: org.id, membershipStatus: 'active', isPrimary: true, joinedAt: new Date(), endedAt: null,
  });
  return user;
}

async function patientAt(org: Organization, name: string, extra: Partial<PatientProfile> = {}): Promise<User> {
  const user = await person('patient', { name });
  await db.getRepository(PatientProfile).save({
    userId: user.id, origin: 'doctor_created', organizationId: org.id, accountActivatedAt: new Date(), ...extra,
  });
  return user;
}

function play(patientId: string, daysAgo: number) {
  sessionNumber += 1;
  return db.getRepository(GameSession).insert({
    patientId, gameId: 'sorting', recordedAt: new Date(Date.now() - daysAgo * 86_400_000), sessionNumber,
    clientEventId: randomUUID(), gameName: 'Sorting', levelId: null, durationSec: 60, correct: 1, wrongTaps: 0, misses: 0,
    timeouts: 0, accuracy: 90, avgReactionSec: 1, medianReactionSec: 1, efficiencyIndex: 1, reactionMs: [], stimuliCount: 1,
  });
}

describe('administrators', () => {
  it('adds one, emails them a link, and records it', async () => {
    const org = await hospital();
    const first = await adminOf(org);
    sentTo = [];
    const dto = details();
    const added = await admins.add(first, org.id, { ...dto, email: dto.email.toUpperCase() });
    expect(added).toMatchObject({ email: dto.email, invitation: { emailSent: true } });
    expect(sentTo).toEqual([dto.email]);
    expect(await admins.list(first, org.id)).toMatchObject([
      { name: 'First Admin', isYou: true, invitationPending: false },
      { name: 'Second Admin', isYou: false, invitationPending: true },
    ]);
    const { entries } = await reports.activityLog(org.id);
    expect(entries).toMatchObject([{ action: 'admin_added', actorName: 'First Admin', subjectName: 'Second Admin', byKandela: false }]);
  });

  it('refuses an email that is in use, whoever has it', async () => {
    const [org, other] = [await hospital(), await hospital()];
    const first = await adminOf(org);
    for (const taken of [await person('patient'), await person('super_admin'), await adminOf(other), first]) {
      await expect(admins.add(first, org.id, details({ email: taken.email }))).rejects.toThrow('already exists');
    }
    expect((await admins.list(first, org.id)).length).toBe(1);
  });

  it('takes access away at once, and can give it back', async () => {
    const org = await hospital();
    const first = await adminOf(org);
    const second = await adminOf(org, 'Second Admin');
    await admins.remove(first, org.id, second.id);
    expect(await reload(second)).toMatchObject({ organizationId: null, sessionVersion: 1 });
    await expect(admins.add(second, org.id, details())).rejects.toThrow('no longer run');
    expect((await reports.activityLog(org.id)).entries[0]).toMatchObject({ action: 'admin_removed', subjectName: 'Second Admin' });

    sentTo = [];
    expect(await admins.add(first, org.id, details({ email: second.email }))).toMatchObject({ invitation: null });
    expect(sentTo).toEqual([]);
    expect((await reload(second)).organizationId).toBe(org.id);
  });

  it('never leaves a hospital without an administrator', async () => {
    const org = await hospital();
    const [first, second] = [await adminOf(org), await adminOf(org, 'Second Admin')];
    await expect(admins.remove(first, org.id, first.id)).rejects.toThrow('cannot remove yourself');
    await Promise.allSettled([admins.remove(first, org.id, second.id), admins.remove(second, org.id, first.id)]);
    const left = await db.getRepository(User).count({ where: { role: 'admin', organizationId: org.id } });
    expect(left).toBe(1);
  });

  it('cannot reach another hospital’s administrators, or doctors', async () => {
    const [org, other] = [await hospital(), await hospital()];
    const first = await adminOf(org);
    for (const target of [await adminOf(other), await doctorAt(org)]) {
      await expect(admins.remove(first, org.id, target.id)).rejects.toThrow('not found');
      await expect(admins.resendInvitation(org.id, target.id)).rejects.toThrow('not found');
    }
    await expect(admins.remove(first, other.id, (await adminOf(other)).id)).rejects.toThrow('no longer run');
  });

  it('lets Super Admin add only the first one', async () => {
    const org = await hospital();
    const owner = await person('super_admin', { name: 'Owner' });
    await admins.add(owner, org.id, details());
    await expect(admins.add(owner, org.id, details())).rejects.toThrow('already has an administrator');
    // The hospital sees that Kandela did it, not which person.
    expect((await reports.activityLog(org.id)).entries).toMatchObject([{ byKandela: true, actorName: null }]);
  });
});

describe('hospital pages', () => {
  it('cover only this hospital, and never show results', async () => {
    const [org, other] = [await hospital(), await hospital()];
    const doctor = await doctorAt(org, { passwordHash: 'not-a-real-hash' });
    const waitingDoctor = await doctorAt(org, { name: 'Waiting Doctor' });
    const active = await patientAt(org, 'Active', { doctorId: doctor.id });
    const waiting = await patientAt(org, 'Waiting', { doctorId: doctor.id, accountActivatedAt: null });
    const outside = await patientAt(other, 'Outside');
    await doctorAt(other);
    for (const day of [0.01, 0.02, 3, 40]) await play(active.id, day);
    await play(outside.id, 1);

    const invitations = await reports.invitations(org.id);
    expect(invitations.map((row) => [row.id, row.kind, row.doctorName]).sort()).toEqual(
      [[waitingDoctor.id, 'doctor', null], [waiting.id, 'patient', 'Doctor']].sort(),
    );

    const activity = await reports.patientActivity(org.id, 'UTC');
    expect(activity.map((row) => row.name)).toEqual(['Active', 'Waiting']);
    expect(Object.keys(activity[0]).sort()).toEqual([
      'accountActivated', 'daysPractisedLast30', 'doctorId', 'doctorName', 'id', 'lastPracticeOn', 'name',
    ]);
    expect(activity[0].daysPractisedLast30).toBeGreaterThanOrEqual(2);
    expect(activity[1]).toMatchObject({ lastPracticeOn: null, daysPractisedLast30: 0, accountActivated: false });

    const months = await reports.monthlyReport(org.id, 'UTC');
    expect(months).toHaveLength(12);
    expect(months.reduce((sum, month) => sum + month.sessions, 0)).toBe(4);
    expect(months[0].newPatients).toBe(2);
    await expect(reports.monthlyReport(org.id, 'Nowhere')).rejects.toThrow('Unknown time zone');
  });

  it('draws the hospital as totals, without games, times of day or results', async () => {
    const [org, other] = [await hospital(), await hospital()];
    const [busy, free] = [await doctorAt(org, { name: 'Busy' }), await doctorAt(org, { name: 'Free' })];
    const active = await patientAt(org, 'Active', { doctorId: busy.id });
    const stopped = await patientAt(org, 'Stopped', { doctorId: busy.id });
    await patientAt(org, 'Waiting', { accountActivatedAt: null });
    const outside = await patientAt(other, 'Outside', { doctorId: (await doctorAt(other)).id });
    for (const day of [0, 1, 2, 9]) await play(active.id, day);
    await play(stopped.id, 10);
    await play(outside.id, 0);

    const data = await reports.insights(org.id, 'UTC');
    expect(Object.keys(data).sort()).toEqual([
      'days', 'doctors', 'patients', 'practising', 'regularity', 'statuses', 'weekdays', 'weeks', 'withoutDoctor',
    ]);
    expect(data).toMatchObject({
      patients: 3, practising: { now: 1, before: 2 }, statuses: [1, 1, 0, 0, 1], regularity: [0, 2, 0, 0, 0], withoutDoctor: 1,
      doctors: [
        { id: busy.id, name: 'Busy', patients: 2, practising: 1 },
        { id: free.id, name: 'Free', patients: 0, practising: 0 },
      ],
    });
    expect(data.days).toHaveLength(30);
    expect(data.days.reduce((sum, day) => sum + day.sessions, 0)).toBe(5);
    expect(data.weekdays.reduce((sum, sessions) => sum + sessions, 0)).toBe(5);
    expect(data.weeks).toHaveLength(8);
    expect(data.weeks[7]).toMatchObject({ practised: 1, joined: 2 });

    const empty = await reports.insights((await hospital()).id, 'UTC');
    expect(empty).toMatchObject({ patients: 0, practising: { now: 0, before: 0 }, doctors: [] });
    expect(empty.days.every((day) => day.sessions === 0)).toBe(true);
    await expect(reports.insights(org.id, 'Nowhere')).rejects.toThrow('Unknown time zone');
  });

  it('shows a patient’s move in the log of the hospital it belongs to', async () => {
    const [org, other] = [await hospital(), await hospital()];
    const doctor = await doctorAt(org, { name: 'New Doctor' });
    const patient = await patientAt(org, 'Mover');
    await db.getRepository(DocIdRequest).save({
      patientId: patient.id, toDoctorId: doctor.id, targetOrganizationId: org.id, source: 'internal', status: 'accepted',
      tokenHash: randomUUID(), recipientUserId: patient.id, expiresAt: new Date(), resolvedAt: new Date(),
    });
    expect((await reports.activityLog(org.id)).entries).toMatchObject([
      { action: 'patient_moved', subjectName: 'Mover', doctorName: 'New Doctor', actorName: 'Mover' },
    ]);
    expect((await reports.activityLog(other.id)).entries).toEqual([]);
  });
});
