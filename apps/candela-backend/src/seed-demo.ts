import 'reflect-metadata';
import { createHash, randomBytes, randomUUID } from 'crypto';
import bcrypt from 'bcrypt';
import {
  GAME_CATALOG,
  buildSessionMetrics,
  computeTrialEnd,
  parseRecordSheetDefinition,
  scoringVersion,
  type RecordSheetDefinition,
  type TherapyModuleId,
} from '@candela/shared';
import { In, type DataSource, type EntityManager } from 'typeorm';
import { isValidReferralCode } from './common/referral-code';
import { AppDataSource } from './data-source';
import { Announcement } from './entities/announcement.entity';
import { DocIdHistory } from './entities/docid-history.entity';
import { DocIdRequest } from './entities/docid-request.entity';
import { DoctorOrganizationMembership } from './entities/doctor-organization-membership.entity';
import { DoctorProfile } from './entities/doctor-profile.entity';
import { GameSession } from './entities/game-session.entity';
import { OrganizationAuditLog, type OrganizationAuditAction, type OrganizationAuditTargetType } from './entities/organization-audit-log.entity';
import { Organization } from './entities/organization.entity';
import { PatientProfile } from './entities/patient-profile.entity';
import { PrescriptionRevision, type StoredAssignment } from './entities/prescription-revision.entity';
import { Prescription } from './entities/prescription.entity';
import { User } from './entities/user.entity';

/**
 * A made-up hospital for looking around. Its administrator, two doctors and one patient can sign in;
 * the other patients fill the lists and graphs. Everyone uses an example.com address, which receives no email.
 *
 * Settings, read from the environment and never saved in the code:
 *   DEMO_PASSWORD           the password for the four accounts.
 *   DEMO_ALLOW_REMOTE=yes   needed when the database is not on this computer.
 * Add `--remove` to take everything away again.
 */
const HOSPITAL = { name: 'Demo Eye Hospital', code: 'DEMO_EYE' };
const ADMIN_EMAIL = 'demo.admin@example.com';
const DOCTOR_EMAIL = 'demo.doctor@example.com';
const SECOND_DOCTOR_EMAIL = 'demo.doctor2@example.com';
const PATIENT_EMAIL = 'demo.patient@example.com';
const DOCTORS = [
  { email: DOCTOR_EMAIL, name: 'Dr. Demo Doctor', code: 'DEM001', phone: '+919000000100', joined: 90, title: 'Consultant', years: 9 },
  { email: SECOND_DOCTOR_EMAIL, name: 'Dr. Second Demo Doctor', code: 'DEM002', phone: '+919000000198', joined: 84, title: 'Optometrist', years: 4 },
];
const FOLDER = 'Demo eye tests';
const CONDITION = 'Demo: convergence difficulty';
const BCRYPT_ROUNDS = 10;
const DAY_MS = 86_400_000;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

type Pattern = 'main' | 'steady' | 'slowing' | 'stopped' | 'gone' | 'lower' | 'new' | 'no_games' | 'invited';

interface Person {
  name: string;
  born: string;
  gender: 'female' | 'male';
  city: string;
  pattern: Pattern;
  games: TherapyModuleId[];
  guardian?: string;
  /** A patient of the second doctor. */
  second?: boolean;
}

const MAIN: Person = {
  name: 'Demo Patient',
  born: '1994-06-18',
  gender: 'female',
  city: 'Hyderabad',
  pattern: 'main',
  games: [],
};
const OTHERS: Person[] = [
  { name: 'Anitha Rao Demo', born: '1988-03-12', gender: 'female', city: 'Hyderabad', pattern: 'steady', games: ['sorting', 'pursuit', 'rotatory'] },
  { name: 'Bharat Kumar Demo', born: '1975-11-02', gender: 'male', city: 'Warangal', pattern: 'steady', games: ['rotatory', 'number_search'] },
  {
    name: 'Charitha Devi Demo',
    born: '2014-08-25',
    gender: 'female',
    city: 'Hyderabad',
    pattern: 'steady',
    games: ['bee_tracing', 'peripheral_view', 'geoboard'],
    guardian: 'Lakshmi Devi Demo',
  },
  { name: 'Dinesh Reddy Demo', born: '1999-01-30', gender: 'male', city: 'Vijayawada', pattern: 'slowing', games: ['sorting', 'mobile_target'] },
  { name: 'Esha Nair Demo', born: '1991-07-07', gender: 'female', city: 'Bengaluru', pattern: 'lower', games: ['sorting', 'pattern_match'] },
  { name: 'Farida Begum Demo', born: '1962-04-19', gender: 'female', city: 'Hyderabad', pattern: 'stopped', games: ['pursuit', 'location_memory'] },
  { name: 'Ganesh Iyer Demo', born: '1957-12-09', gender: 'male', city: 'Chennai', pattern: 'gone', games: ['rotatory', 'sorting'] },
  {
    name: 'Harini Joshi Demo',
    born: '2003-09-14',
    gender: 'female',
    city: 'Warangal',
    pattern: 'steady',
    games: ['direction_sense', 'number_search', 'sorting'],
  },
  { name: 'Imran Shaik Demo', born: '1983-02-21', gender: 'male', city: 'Hyderabad', pattern: 'new', games: ['sorting', 'pursuit'] },
  { name: 'Jaya Prakash Demo', born: '1970-10-05', gender: 'male', city: 'Vijayawada', pattern: 'no_games', games: [] },
  { name: 'Kavitha Menon Demo', born: '1996-05-28', gender: 'female', city: 'Bengaluru', pattern: 'invited', games: ['sorting'] },
  { name: 'Lalitha Rani Demo', born: '1979-08-16', gender: 'female', city: 'Hyderabad', pattern: 'steady', games: ['sorting', 'geoboard'], second: true },
  { name: 'Mohan Das Demo', born: '1986-06-03', gender: 'male', city: 'Chennai', pattern: 'steady', games: ['pursuit', 'pattern_match'], second: true },
  { name: 'Nisha Patel Demo', born: '2001-12-22', gender: 'female', city: 'Bengaluru', pattern: 'stopped', games: ['rotatory'], second: true },
];
const patientEmail = (index: number) => (index === 0 ? PATIENT_EMAIL : `demo.p${String(index).padStart(2, '0')}@example.com`);
const PATIENT_EMAILS = [MAIN, ...OTHERS].map((_, index) => patientEmail(index));
const STAFF_EMAILS = [ADMIN_EMAIL, DOCTOR_EMAIL, SECOND_DOCTOR_EMAIL];

const NOTICES = [
  { title: 'Demo: Welcome to Kandela', content: 'This is a made-up notice, so you can see how announcements look.', priority: 'info', days: 12 },
  { title: 'Demo: Planned maintenance on Sunday', content: 'This is a made-up notice marked as a warning.', priority: 'warning', days: 2 },
] as const;

const STATES: Record<string, string> = {
  Hyderabad: 'Telangana',
  Warangal: 'Telangana',
  Vijayawada: 'Andhra Pradesh',
  Bengaluru: 'Karnataka',
  Chennai: 'Tamil Nadu',
};

const LEVELS: Partial<Record<TherapyModuleId, string[]>> = {
  rotatory: ['uppercase', 'numbers'],
  sorting: ['uppercase', 'numbers'],
  bee_tracing: ['straight', 'curve'],
  pursuit: ['linear_bounce', 'circular_orbit'],
  mobile_target: ['uppercase', 'colors'],
  geoboard: ['1', '3'],
  peripheral_view: ['left', 'right'],
  number_search: ['standard'],
  pattern_match: ['standard'],
  location_memory: ['practice', 'standard'],
  direction_sense: ['face', 'flip'],
};

/** The main patient's plan changed twice. `from` and `to` count days back from today. */
const MAIN_PLANS: Array<{ from: number; to: number | null; games: TherapyModuleId[] }> = [
  { from: 76, to: 45, games: ['sorting', 'rotatory', 'pursuit'] },
  { from: 45, to: 15, games: ['sorting', 'rotatory', 'pursuit', 'mobile_target', 'peripheral_view'] },
  { from: 15, to: null, games: ['sorting', 'pursuit', 'mobile_target', 'peripheral_view', 'location_memory', 'direction_sense'] },
];

/** The same numbers on every run. */
let state = 20261227;
function random(): number {
  state = (state * 1664525 + 1013904223) % 4294967296;
  return state / 4294967296;
}
const between = (low: number, high: number) => low + random() * (high - low);
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
const isoDay = (days: number) => daysAgo(days).toISOString().slice(0, 10);

/** About -1.7 to 1.7, mostly near 0. */
const normal = () => (random() + random() + random() + random() - 2) * 0.87;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** The chance that this patient practises on a day, and how many games. */
function habit(pattern: Pattern, day: number): { chance: number; games: number } {
  switch (pattern) {
    case 'main':
      // Two quiet weeks: a holiday and a cold.
      if (day >= 52 && day < 57) return { chance: 0.1, games: 2 };
      if (day >= 20 && day < 24) return { chance: 0.25, games: 2 };
      return { chance: day < 3 ? 1 : 0.8, games: 5 };
    case 'steady':
      return { chance: 0.68, games: 3 };
    case 'lower':
      return { chance: 0.75, games: 3 };
    case 'slowing':
      return { chance: day < 7 ? (day === 4 ? 1 : 0) : 0.8, games: 3 };
    case 'stopped':
      return { chance: day >= 11 ? 0.7 : 0, games: 3 };
    case 'gone':
      return { chance: day >= 38 ? 0.7 : 0, games: 3 };
    case 'new':
      return { chance: 0.8, games: 2 };
    default:
      return { chance: 0, games: 0 };
  }
}

/**
 * What a session of each game looks like. `share`: usual part right. `targets`: how many in a session.
 * `answer`: seconds to answer. `each`: seconds for one target. `wrong`: part of the errors that are wrong taps.
 */
const GAME_STYLE: Partial<Record<TherapyModuleId, { share: number; targets: [number, number]; answer: number; each: number; wrong: number }>> = {
  rotatory: { share: 0.72, targets: [18, 26], answer: 1.6, each: 2.4, wrong: 0.65 },
  sorting: { share: 0.78, targets: [16, 26], answer: 1.7, each: 2.1, wrong: 0.35 },
  mobile_target: { share: 0.72, targets: [14, 40], answer: 1.05, each: 1.3, wrong: 0.8 },
  pursuit: { share: 0.7, targets: [20, 20], answer: 1.1, each: 1.8, wrong: 0.2 },
  peripheral_view: { share: 0.62, targets: [14, 18], answer: 1.4, each: 2.2, wrong: 0.45 },
  bee_tracing: { share: 0.86, targets: [5, 10], answer: 1.05, each: 9, wrong: 1 },
  location_memory: { share: 0.66, targets: [5, 9], answer: 1.3, each: 3.4, wrong: 0.7 },
  direction_sense: { share: 0.6, targets: [12, 12], answer: 1.9, each: 2.9, wrong: 0.75 },
  number_search: { share: 0.6, targets: [6, 10], answer: 2.6, each: 5, wrong: 0.4 },
  pattern_match: { share: 0.66, targets: [6, 10], answer: 1.8, each: 4, wrong: 0.7 },
  geoboard: { share: 0.64, targets: [5, 10], answer: 4.6, each: 13, wrong: 0.4 },
};

/** How much better (or worse) a game gets over the weeks. The main patient shows every kind of result. */
const MAIN_TRENDS: Partial<Record<TherapyModuleId, number>> = {
  sorting: 0.3,
  rotatory: 0.24,
  pursuit: 0.03,
  mobile_target: 0.32,
  peripheral_view: -0.3,
  location_memory: 0.1,
  direction_sense: 0.1,
};
const trendOf = (pattern: Pattern, game: TherapyModuleId, place: number): number => {
  if (pattern === 'main') return MAIN_TRENDS[game] ?? 0;
  if (pattern === 'lower') return place === 0 ? -0.34 : -0.08;
  return [0.28, 0.05, 0.16][place % 3];
};

interface Plan {
  id: string;
  from: Date;
  to: Date | null;
  assignments: StoredAssignment[];
}

const assign = (games: TherapyModuleId[]): StoredAssignment[] => games.map((moduleId) => ({ moduleId, levels: LEVELS[moduleId] ?? [] }));

function sessionsFor(patientId: string, pattern: Pattern, plans: Plan[]): Array<Partial<GameSession>> {
  const sessions: Array<Partial<GameSession>> = [];
  const talent = between(-0.05, 0.05);
  const pace = between(0.88, 1.2);
  const usualHour = between(12, 14.5); // Early evening in India.
  const device = random() < 0.6 ? 'tablet' : 'mobile';
  const order = Array.from(new Set(plans.flatMap(({ assignments }) => assignments.map(({ moduleId }) => moduleId))));
  for (let day = 75; day >= 0; day -= 1) {
    const { chance, games } = habit(pattern, day);
    const start = daysAgo(day);
    const weekend = [0, 6].includes(start.getUTCDay());
    if (random() >= chance * (weekend && chance < 1 ? 0.8 : 1)) continue;
    start.setUTCHours(0, 0, 0, 0);
    // Now and then before work or school instead.
    let at = start.getTime() + (random() < 0.2 ? between(1.5, 3.5) : usualHour + between(-1, 1.5)) * 3_600_000;
    const plan = plans.find(({ from, to }) => from.getTime() <= at && (!to || to.getTime() > at));
    if (!plan || plan.assignments.length === 0) continue;
    const mood = normal() * 0.04;
    // The weeks from the first day until now, as 0 to 1. Most of the change is in the last month.
    const time = clamp((58 - day) / 45, 0, 1);
    const first = Math.floor(random() * plan.assignments.length);
    const count = Math.max(1, Math.round(games * between(0.6, 1.2)));
    for (let index = 0; index < count; index += 1) {
      const { moduleId, levels } = plan.assignments[(first + index) % plan.assignments.length];
      const game = moduleId as TherapyModuleId;
      const style = GAME_STYLE[game];
      if (!style) continue;
      const trend = trendOf(pattern, game, order.indexOf(moduleId));
      const level = random() < 0.62 ? 0 : Math.floor(random() * levels.length);
      // Tired after a few games, and sometimes interrupted.
      let share = style.share + talent + trend * (time - 0.5) + mood - level * 0.04 - index * 0.01 + normal() * 0.06;
      if (random() < 0.05) share -= between(0.1, 0.25);
      share = clamp(share, 0.2, 0.98);
      const stimuli = Math.round(between(...style.targets));
      const correct = clamp(Math.round(stimuli * share + normal() * 0.6), 1, stimuli);
      const errors = stimuli - correct;
      const wrongTaps = Math.round(errors * clamp(style.wrong + normal() * 0.15, 0, 1));
      // These two games count what was not answered in time. The others count taps beside the target.
      const timed = game === 'location_memory' || game === 'direction_sense';
      const usual = style.answer * pace * (1 - trend * 1.1 * (time - 0.5)) * (1 - mood) * between(0.9, 1.12);
      const reactionMs = Array.from({ length: correct }, () =>
        Math.round(clamp(usual * (1 + normal() * 0.25) * (random() < 0.06 ? between(1.6, 2.8) : 1), 0.35, 20) * 1000),
      );
      const metrics = buildSessionMetrics({
        correct,
        wrongTaps,
        misses: timed ? 0 : errors - wrongTaps,
        timeouts: timed ? errors - wrongTaps : 0,
        reactionMs,
        // This game is scored by how well the path was followed.
        accuracyPercent: game === 'bee_tracing' ? share * 100 : undefined,
      });
      const durationSec = Math.round(stimuli * style.each * between(0.8, 1.3));
      const recordedAt = new Date(at + durationSec * 1000);
      at = recordedAt.getTime() + between(15, 100) * 1000;
      if (recordedAt.getTime() > Date.now()) continue;
      sessions.push({
        patientId,
        sessionNumber: sessions.length + 1,
        clientEventId: randomUUID(),
        gameId: moduleId,
        gameName: GAME_CATALOG[game].name,
        levelId: levels[level] ?? null,
        deviceTier: random() < 0.93 ? device : device === 'tablet' ? 'mobile' : 'tablet',
        recordedAt,
        durationSec,
        correct,
        wrongTaps: metrics.wrongTaps,
        misses: metrics.misses,
        timeouts: metrics.timeouts,
        accuracy: metrics.accuracy,
        avgReactionSec: metrics.avgReactionSec,
        medianReactionSec: metrics.medianReactionSec,
        efficiencyIndex: metrics.efficiencyIndex,
        reactionMs: metrics.reactionMs,
        stimuliCount: stimuli,
        metricsVersion: scoringVersion(game),
        prescriptionRevisionId: plan.id,
      });
    }
  }
  return sessions;
}

const SHEET: RecordSheetDefinition = {
  fields: [
    { id: 'npc', label: 'Near point of convergence', type: 'number', required: true, unit: 'cm', min: 0, max: 40, targetMin: 0, targetMax: 6, better: 'lower' },
    { id: 'right', label: 'Reading speed, right eye', type: 'number', required: false, unit: 'words/min', min: 0, max: 400, better: 'higher', eye: 'right' },
    { id: 'left', label: 'Reading speed, left eye', type: 'number', required: false, unit: 'words/min', min: 0, max: 400, better: 'higher', eye: 'left' },
  ],
  graphs: [
    {
      id: 'npc_graph',
      title: 'Near point of convergence',
      type: 'line',
      view: 'value',
      x: 'date',
      series: [{ fieldId: 'npc', label: 'NPC' }],
      yLabel: 'cm',
      showTarget: true,
      showTrend: true,
    },
    {
      id: 'speed_graph',
      title: 'Reading speed',
      type: 'line',
      view: 'value',
      x: 'date',
      series: [
        { fieldId: 'right', label: 'Right eye' },
        { fieldId: 'left', label: 'Left eye' },
      ],
      yLabel: 'words/min',
      showTarget: false,
      showTrend: false,
    },
  ],
  expectedEveryDays: 14,
  visitValue: 'average',
};

async function addHospitalResults(db: EntityManager, organizationId: string, patients: Array<{ id: string; doctorId: string }>) {
  const checked = parseRecordSheetDefinition(SHEET);
  if (!('definition' in checked)) throw new Error('The demo sheet is not valid');
  const [[condition], [folder]] = [
    await db.query('INSERT INTO record_conditions (organization_id, name) VALUES ($1, $2) RETURNING id', [organizationId, CONDITION]),
    await db.query('INSERT INTO record_folders (organization_id, name, for_everyone) VALUES ($1, $2, true) RETURNING id', [organizationId, FOLDER]),
  ];
  const [sheet] = await db.query(
    `INSERT INTO record_sheets (organization_id, folder_id, name, description, definition, visible_to_patient)
     VALUES ($1, $2, 'Convergence and reading', 'Made-up results for looking around.', $3, true) RETURNING id`,
    [organizationId, folder.id, JSON.stringify(checked.definition)],
  );
  for (const [index, { id: patientId, doctorId }] of patients.entries()) {
    await db.query('INSERT INTO patient_record_conditions (patient_id, condition_id, started_on) VALUES ($1, $2, $3)', [patientId, condition.id, isoDay(80)]);
    const [npc, right, left] = [between(12, 16), between(95, 135), between(85, 125)];
    const visits = index === 0 ? 6 : 3 + Math.floor(random() * 2);
    for (let visit = 0; visit < visits; visit += 1) {
      const values = {
        npc: Math.round((npc - visit * between(0.5, 1.4)) * 2) / 2,
        right: Math.round(right + visit * 6 + between(-9, 9)),
        left: Math.round(left + visit * 7 + between(-9, 9)),
      };
      await db.query(
        `INSERT INTO record_entries (id, organization_id, patient_id, sheet_id, entered_by_id, tested_on, status, "values", fields)
         VALUES ($1, $2, $3, $4, $5, $6, 'completed', $7, $8)`,
        [
          randomUUID(),
          organizationId,
          patientId,
          sheet.id,
          doctorId,
          isoDay(Math.round(62 - visit * (56 / (visits - 1)) + between(-2, 2))),
          JSON.stringify(values),
          JSON.stringify(checked.definition.fields),
        ],
      );
    }
  }
}

/** The hospital's own activity log. */
const logEntry = (
  db: EntityManager,
  organizationId: string,
  actorId: string,
  action: OrganizationAuditAction,
  target: [OrganizationAuditTargetType, string],
  createdAt = new Date(),
) =>
  db.getRepository(OrganizationAuditLog).insert({
    organizationId,
    actorId,
    action,
    targetEntityType: target[0],
    targetEntityId: target[1],
    outcome: 'success',
    createdAt,
  });

/** Two requests are waiting, one for each doctor, and one patient has already moved. */
async function addTransfers(db: EntityManager, organizationId: string, doctorIds: string[], patientIds: Map<string, string>) {
  const patient = (name: string) => {
    const id = patientIds.get(name);
    if (!id) throw new Error('A demo patient is missing');
    return id;
  };
  const request = (patientId: string, from: number, to: number, days: number) => ({
    patientId,
    fromDoctorId: doctorIds[from],
    fromReferralCode: DOCTORS[from].code,
    toDoctorId: doctorIds[to],
    targetOrganizationId: organizationId,
    // Nobody receives this link. The request is answered on the Transfers page.
    tokenHash: createHash('sha256').update(randomBytes(32)).digest('hex'),
    createdAt: daysAgo(days),
  });
  const moved = patient('Harini Joshi Demo');
  await db.getRepository(DocIdRequest).insert([
    {
      ...request(patient('Lalitha Rani Demo'), 1, 0, 1),
      source: 'change',
      status: 'pending',
      recipientUserId: doctorIds[0],
      expiresAt: daysAgo(-30),
    },
    {
      ...request(patient('Bharat Kumar Demo'), 0, 1, 2),
      source: 'change',
      status: 'pending',
      recipientUserId: doctorIds[1],
      expiresAt: daysAgo(-30),
    },
    {
      ...request(moved, 1, 0, 21),
      source: 'internal',
      status: 'accepted',
      recipientUserId: moved,
      expiresAt: daysAgo(14),
      resolvedAt: daysAgo(20),
    },
  ]);
  await db.getRepository(DocIdHistory).insert({
    patientId: moved,
    referralCode: DOCTORS[1].code,
    doctorId: doctorIds[1],
    organizationId,
    source: 'internal',
    createdAt: daysAgo(20),
  });
}

async function add(db: EntityManager, password: string): Promise<{ patients: number; sessions: number }> {
  const users = db.getRepository(User);
  const organizations = db.getRepository(Organization);
  if (
    (await organizations.exists({ where: { code: HOSPITAL.code } })) ||
    (await users.exists({ where: { email: In([...STAFF_EMAILS, ...PATIENT_EMAILS]) } }))
  ) {
    throw new Error('The demo hospital or its people are already there. Run again with --remove first.');
  }
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const now = new Date();
  const organization = await organizations.save({
    ...HOSPITAL,
    contactEmail: ADMIN_EMAIL,
    contactPhone: '+919000000199',
    organizationType: 'hospital',
    addressLine1: '1 Demo Street',
    city: 'Hyderabad',
    state: 'Telangana',
    country: 'IN',
    identityProfileCompletedAt: now,
    createdAt: daysAgo(95),
  });
  const admin = await users.save({
    email: ADMIN_EMAIL,
    name: 'Demo Administrator',
    role: 'admin',
    phone: '+919000000199',
    organizationId: organization.id,
    passwordHash,
    createdAt: daysAgo(95),
  } as Partial<User>);

  const doctorIds: string[] = [];
  for (const person of DOCTORS) {
    // A code in another format can be saved, but every transfer to that doctor would fail.
    if (!isValidReferralCode(person.code)) throw new Error(`${person.code} is not a valid DocID.`);
    const doctor = await users.save({
      email: person.email,
      name: person.name,
      role: 'doctor',
      phone: person.phone,
      passwordHash,
      createdAt: daysAgo(person.joined),
    } as Partial<User>);
    await db.getRepository(DoctorProfile).save({
      userId: doctor.id,
      referralCode: person.code,
      professionalTitle: person.title,
      specialization: 'Vision therapy',
      qualifications: ['B.Optom'],
      preferredLanguage: 'en',
      yearsExperience: person.years,
      identityProfileCompletedAt: now,
    });
    const membership = await db.getRepository(DoctorOrganizationMembership).save({
      doctorId: doctor.id,
      organizationId: organization.id,
      membershipStatus: 'active',
      isPrimary: true,
      joinedAt: daysAgo(person.joined),
      endedAt: null,
    });
    await logEntry(db, organization.id, admin.id, 'doctor_membership_created', ['membership', membership.id], daysAgo(person.joined));
    doctorIds.push(doctor.id);
  }

  let total = 0;
  const withResults: Array<{ id: string; doctorId: string }> = [];
  const patientIds = new Map<string, string>();
  for (const [index, person] of [MAIN, ...OTHERS].entries()) {
    const main = person.pattern === 'main';
    const invited = person.pattern === 'invited';
    const doctorId = doctorIds[person.second ? 1 : 0];
    const joined = person.pattern === 'new' || person.pattern === 'no_games' ? 5 : invited ? 2 : 77 - index;
    const phone = `+9190000001${String(index + 1).padStart(2, '0')}`;
    const user = await users.save({
      email: patientEmail(index),
      name: person.name,
      role: 'patient',
      phone,
      passwordHash: main ? passwordHash : null,
      createdAt: daysAgo(joined),
    } as Partial<User>);
    patientIds.set(person.name, user.id);
    // The main patient's trial starts at the first sign-in, like everyone's.
    const trialStart = main || invited ? null : daysAgo(joined);
    await db.getRepository(PatientProfile).save({
      userId: user.id,
      doctorId,
      organizationId: organization.id,
      origin: 'doctor_created',
      dateOfBirth: person.born,
      gender: person.gender,
      preferredLanguage: 'en',
      city: person.city,
      state: STATES[person.city],
      country: 'IN',
      guardianName: person.guardian ?? null,
      guardianPhone: person.guardian ? phone : null,
      guardianRelationship: person.guardian ? 'parent' : null,
      accountActivatedAt: invited ? null : daysAgo(joined),
      identityProfileCompletedAt: invited ? null : now,
      trialStartedAt: trialStart,
      trialEndsAt: trialStart && computeTrialEnd(trialStart),
      // These numbers are made up, so nobody should call them.
      supportCallsOffAt: now,
      gamesPerDay: main ? 4 : null,
    });
    const windows = main ? MAIN_PLANS : person.games.length > 0 ? [{ from: joined, to: null, games: person.games }] : [];
    const plans: Plan[] = [];
    for (const window of windows) {
      const from = daysAgo(window.from);
      const to = window.to === null ? null : daysAgo(window.to);
      const assignments = assign(window.games);
      const saved = await db.getRepository(PrescriptionRevision).save({
        patientId: user.id,
        actorDoctorId: doctorId,
        effectiveFrom: from,
        effectiveTo: to,
        assignments,
      });
      plans.push({ id: saved.id, from, to, assignments });
    }
    const current = plans[plans.length - 1];
    if (current) await db.getRepository(Prescription).save(current.assignments.map((game) => ({ patientId: user.id, ...game })));

    const sessions = sessionsFor(user.id, person.pattern, plans);
    if (sessions.length > 0) await db.getRepository(GameSession).insert(sessions as never);
    total += sessions.length;

    if (main || person.pattern === 'steady') withResults.push({ id: user.id, doctorId });
    if (main) {
      for (const [days, area] of [
        [30, 'profile'],
        [15, 'results'],
        [6, 'device_records'],
        [1, 'results'],
      ] as const) {
        await db.query('INSERT INTO record_access_logs (actor_id, patient_id, area, created_at) VALUES ($1, $2, $3, $4)', [
          doctorId,
          user.id,
          area,
          daysAgo(days),
        ]);
      }
    }
  }
  await addHospitalResults(db, organization.id, withResults);
  await addTransfers(db, organization.id, doctorIds, patientIds);
  const readers = [admin.id, ...doctorIds, patientIds.get(MAIN.name)];
  await db.getRepository(Announcement).insert(
    NOTICES.map(({ days, ...notice }) => ({
      ...notice,
      targetType: 'selected_users' as const,
      targetUserIds: JSON.stringify(readers),
      createdAt: daysAgo(days),
    })),
  );
  return { patients: OTHERS.length + 1, sessions: total };
}

/**
 * Removes the demo hospital and its people, and nothing else. The doctors' memberships are ended and
 * kept, and so is the hospital's activity log, like for any deleted doctor.
 */
async function remove(db: EntityManager): Promise<number> {
  const organization = await db.getRepository(Organization).findOne({ where: HOSPITAL });
  if (!organization) throw new Error('The demo hospital is not there.');
  const users = db.getRepository(User);
  const patients = await users.find({ where: { email: In(PATIENT_EMAILS), role: 'patient' } });
  const doctors = await users.find({ where: { email: In(DOCTORS.map(({ email }) => email)), role: 'doctor' } });
  const admin = await users.findOne({ where: { email: ADMIN_EMAIL, role: 'admin', organizationId: organization.id } });
  const ids = [...patients, ...doctors, ...(admin ? [admin] : [])].map(({ id }) => id);

  const [{ others }] = await db.query(
    `SELECT (SELECT count(*) FROM users WHERE organization_id = $1 AND id <> ALL($2::uuid[]))
       + (SELECT count(*) FROM patients WHERE (organization_id = $1 OR doctor_id = ANY($2::uuid[])) AND user_id <> ALL($2::uuid[]))
       + (SELECT count(*) FROM doctor_organization_memberships
          WHERE organization_id = $1 AND membership_status <> 'ended' AND doctor_id <> ALL($2::uuid[])) AS others`,
    [organization.id, ids],
  );
  if (Number(others) > 0) throw new Error('Other people were added to the demo hospital or its doctors. Move or remove them first.');

  const memberships = db.getRepository(DoctorOrganizationMembership);
  for (const doctor of doctors) {
    for (const membership of await memberships.find({ where: { doctorId: doctor.id, membershipStatus: In(['active', 'suspended']) } })) {
      await memberships.update(membership.id, { membershipStatus: 'ended', endedAt: new Date(), isPrimary: false });
      await logEntry(db, membership.organizationId, admin?.id ?? doctor.id, 'doctor_membership_ended', ['membership', membership.id]);
    }
  }
  await db.getRepository(Announcement).delete({ title: In(NOTICES.map(({ title }) => title)), targetType: 'selected_users' });
  await db.query('DELETE FROM record_access_logs WHERE patient_id = ANY($1::uuid[])', [patients.map(({ id }) => id)]);
  if (ids.length > 0) await users.delete(ids);
  await db.query('DELETE FROM record_sheets WHERE organization_id = $1', [organization.id]);
  // A folder can only go after the folders inside it.
  let deleted: number;
  do {
    [, deleted] = await db.query(
      `DELETE FROM record_folders f WHERE organization_id = $1
       AND NOT EXISTS (SELECT 1 FROM record_folders inside WHERE inside.parent_id = f.id)`,
      [organization.id],
    );
  } while (deleted > 0);
  await db.query('DELETE FROM record_conditions WHERE organization_id = $1', [organization.id]);
  await db.getRepository(Organization).delete(organization.id);
  return ids.length;
}

function checkDatabase(ds: DataSource) {
  const { url } = ds.options as { url?: string };
  const host = url ? new URL(url).hostname : '';
  if (!LOCAL_HOSTS.includes(host) && process.env.DEMO_ALLOW_REMOTE !== 'yes') {
    throw new Error('This database is not on this computer. Set DEMO_ALLOW_REMOTE=yes if you are sure.');
  }
}

async function run() {
  checkDatabase(AppDataSource);
  const ds = await AppDataSource.initialize();
  try {
    if (process.argv.includes('--remove')) {
      console.log(`Removed ${await ds.transaction((db) => remove(db))} demo accounts and the demo hospital.`);
      return;
    }
    const password = process.env.DEMO_PASSWORD ?? '';
    if (password.length < 8) throw new Error('Set DEMO_PASSWORD to at least 8 characters.');
    const { patients, sessions } = await ds.transaction((db) => add(db, password));
    console.log(`Added 1 hospital, 1 administrator, ${DOCTORS.length} doctors, ${patients} patients and ${sessions} sessions.`);
  } finally {
    await ds.destroy();
  }
}

run().catch((err) => {
  // Only the message: a database error object can hold the values that were being saved.
  console.error(err instanceof Error ? err.message : 'The demo data could not be saved.');
  process.exit(1);
});
