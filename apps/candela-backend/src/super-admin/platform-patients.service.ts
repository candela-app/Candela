import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ageFromIsoDate, type PatientFollowUp as FollowUpView, type PlatformPatient } from '@candela/shared';
import { DataSource, In } from 'typeorm';
import { PatientFollowUp } from '../entities/patient-follow-up.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User } from '../entities/user.entity';
import type { CreateFollowUpDto } from './super-admin.dto';

interface PatientRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  created_at: Date;
  date_of_birth: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  organization_id: string | null;
  organization_name: string | null;
  account_activated_at: Date | null;
  trial_started_at: Date | null;
  trial_ends_at: Date | null;
  support_calls_off_at: Date | null;
  guardian_agreed: boolean;
  prescribed_games: number;
  session_count: number;
  last_practice_at: Date | null;
  last_7: number;
  previous_7: number;
}

function callContact(row: PatientRow): PlatformPatient['call'] {
  if (row.support_calls_off_at) return null;
  const age = row.date_of_birth ? ageFromIsoDate(row.date_of_birth) : null;
  const isGuardian = row.guardian_agreed || (age !== null && age < 18);
  const phone = (isGuardian ? row.guardian_phone : null) ?? row.phone;
  if (!phone) return null;
  return { name: (isGuardian ? row.guardian_name : row.name) ?? 'Parent or guardian', phone, isGuardian };
}

function followUpView(row: PatientFollowUp, names: Map<string, string>): FollowUpView {
  return {
    id: row.id,
    outcome: row.outcome,
    note: row.note,
    callBackOn: row.callBackOn,
    callerName: names.get(row.actorId) ?? null,
    callBackBy: (row.callBackBy && names.get(row.callBackBy)) || null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Contact and practice dates for follow-up. The hospital name is included so callers know who they speak for.
 * The doctor, results, scores and hospital records are never read here.
 */
@Injectable()
export class PlatformPatientsService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** With `contact` false, phone numbers and email addresses are left out. */
  async list(contact: boolean): Promise<PlatformPatient[]> {
    const rows: PatientRow[] = await this.db.query(`
      SELECT u.id, u.name, u.email, u.phone, u.created_at,
        p.date_of_birth::text AS date_of_birth, p.organization_id, p.account_activated_at,
        p.trial_started_at, p.trial_ends_at, p.support_calls_off_at, p.guardian_phone,
        COALESCE(p.guardian_name, consent.guardian_name) AS guardian_name,
        COALESCE(consent.given_by = 'guardian', false) AS guardian_agreed,
        o.name AS organization_name,
        (SELECT COUNT(*)::int FROM prescriptions rx WHERE rx.patient_id = u.id) AS prescribed_games,
        COALESCE(practice.session_count, 0) AS session_count, practice.last_practice_at,
        COALESCE(practice.last_7, 0) AS last_7, COALESCE(practice.previous_7, 0) AS previous_7
      FROM patients p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN organizations o ON o.id = p.organization_id
      LEFT JOIN (
        SELECT patient_id, COUNT(*)::int AS session_count, MAX(recorded_at) AS last_practice_at,
          COUNT(*) FILTER (WHERE recorded_at > now() - interval '7 days')::int AS last_7,
          COUNT(*) FILTER (WHERE recorded_at <= now() - interval '7 days' AND recorded_at > now() - interval '14 days')::int AS previous_7
        FROM game_sessions GROUP BY patient_id
      ) practice ON practice.patient_id = u.id
      LEFT JOIN LATERAL (
        SELECT given_by, guardian_name FROM user_consents c
        WHERE c.user_id = u.id ORDER BY c.created_at DESC LIMIT 1
      ) consent ON true
      ORDER BY u.created_at DESC
    `);
    const calls = await this.db.getRepository(PatientFollowUp).find({ order: { createdAt: 'DESC' } });
    const staffIds = new Set(calls.flatMap((call) => [call.actorId, ...(call.callBackBy ? [call.callBackBy] : [])]));
    const staff = await this.db.getRepository(User).find({ where: { id: In(Array.from(staffIds)) }, select: { id: true, name: true } });
    const names = new Map(staff.map(({ id, name }) => [id, name]));
    const callsByPatient = new Map<string, FollowUpView[]>();
    for (const call of calls) {
      const list = callsByPatient.get(call.patientId) ?? [];
      list.push(followUpView(call, names));
      callsByPatient.set(call.patientId, list);
    }
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: contact ? row.email : null,
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      accountActivated: row.account_activated_at != null,
      createdAt: row.created_at.toISOString(),
      trialStartedAt: row.trial_started_at?.toISOString() ?? null,
      trialEndsAt: row.trial_ends_at?.toISOString() ?? null,
      prescribedGames: row.prescribed_games,
      sessionCount: row.session_count,
      lastPracticeAt: row.last_practice_at?.toISOString() ?? null,
      sessionsLast7Days: row.last_7,
      sessionsPrevious7Days: row.previous_7,
      callsOff: row.support_calls_off_at != null,
      call: contact ? callContact(row) : null,
      followUps: callsByPatient.get(row.id) ?? [],
    }));
  }

  async addFollowUp(actor: User, patientId: string, dto: CreateFollowUpDto): Promise<FollowUpView> {
    return this.db.transaction(async (manager) => {
      const patients = manager.getRepository(PatientProfile);
      const patient = await patients.findOne({ where: { userId: patientId }, lock: { mode: 'pessimistic_write' } });
      if (!patient) throw new NotFoundException('Spark not found');
      if (patient.supportCallsOffAt) {
        throw new ForbiddenException('This Spark asked not to be called.');
      }
      const calls = manager.getRepository(PatientFollowUp);
      const saved = await calls.save(
        calls.create({
          patientId,
          actorId: actor.id,
          outcome: dto.outcome,
          note: dto.note || null,
          callBackOn: dto.outcome === 'call_back' ? dto.callBackOn! : null,
          callBackBy: dto.outcome === 'call_back' ? actor.id : null,
        }),
      );
      if (dto.outcome === 'do_not_call') await patients.update({ userId: patientId }, { supportCallsOffAt: new Date() });
      return followUpView(saved, new Map([[actor.id, actor.name]]));
    });
  }
}
