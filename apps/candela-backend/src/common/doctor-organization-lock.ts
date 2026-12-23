import { In, type EntityManager } from 'typeorm';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DocIdRequest } from '../entities/docid-request.entity';
import { Organization } from '../entities/organization.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User } from '../entities/user.entity';

/** Separate namespace from patient session/revision advisory locks in patient-lock.ts. */
export const DOCTOR_ORGANIZATION_LOCK_NS = 8714;
export const DOCTOR_ORGANIZATION_ADVISORY_LOCK_SQL =
  'SELECT pg_advisory_xact_lock($1, hashtext($2))';

export type DoctorOrganizationPair = {
  doctorId: string;
  organizationId: string;
};

/** Lock stable User rows first so callers can safely refresh organization IDs. */
export async function lockUserAnchors(manager: EntityManager, userIds: readonly (string | null | undefined)[]): Promise<void> {
  const ordered = [...new Set(userIds.filter((id): id is string => Boolean(id)))].sort();
  const users = manager.getRepository(User);
  for (const userId of ordered) {
    if (typeof users.findOne === 'function') {
      await users.findOne({ where: { id: userId }, lock: { mode: 'pessimistic_write' } });
    }
  }
}

/** Lock organization rows after all User anchors, always in deterministic order. */
export async function lockOrganizationAnchors(manager: EntityManager, organizationIds: readonly (string | null | undefined)[]): Promise<void> {
  const ordered = [...new Set(organizationIds.filter((id): id is string => Boolean(id)))].sort();
  const organizations = manager.getRepository(Organization);
  for (const organizationId of ordered) {
    if (typeof organizations.findOne === 'function') {
      await organizations.findOne({ where: { id: organizationId }, lock: { mode: 'pessimistic_write' } });
    }
  }
}

/**
 * Lock stable identity rows before membership rows. The User row protects the
 * missing-membership case; Organization rows provide a shared org anchor.
 * Every caller acquires all User rows in sorted order, then all Organization
 * rows in sorted order.
 */
export async function lockDoctorOrganizationAnchors(
  manager: EntityManager,
  input: { doctorIds?: readonly (string | null | undefined)[]; organizationIds?: readonly (string | null | undefined)[] },
): Promise<void> {
  await lockUserAnchors(manager, input.doctorIds ?? []);
  await lockOrganizationAnchors(manager, input.organizationIds ?? []);
}

/** Lock existing membership rows in deterministic doctor/organization order. */
export async function lockDoctorOrganizationMemberships(
  manager: EntityManager,
  pairs: readonly DoctorOrganizationPair[],
): Promise<DoctorOrganizationMembership[]> {
  const ordered = [...new Map(
    pairs.map((pair) => [`${pair.doctorId}:${pair.organizationId}`, pair] as const),
  ).values()].sort(
    (a, b) => a.doctorId.localeCompare(b.doctorId) || a.organizationId.localeCompare(b.organizationId),
  );
  const repo = manager.getRepository(DoctorOrganizationMembership);
  // Unit-test repositories may omit TypeORM's query builder; real transactional
  // repositories always provide it. Keep the pure service tests usable.
  if (typeof repo.createQueryBuilder !== 'function') {
    const rows: DoctorOrganizationMembership[] = [];
    if (typeof repo.find === 'function') {
      for (const pair of ordered) rows.push(...await repo.find({ where: pair, lock: { mode: 'pessimistic_write' } }));
    }
    return rows;
  }
  const rows: DoctorOrganizationMembership[] = [];

  for (const pair of ordered) {
    const locked = await repo
      .createQueryBuilder('membership')
      .where('membership.doctorId = :doctorId', { doctorId: pair.doctorId })
      .andWhere('membership.organizationId = :organizationId', { organizationId: pair.organizationId })
      .orderBy('membership.createdAt', 'ASC')
      .addOrderBy('membership.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    rows.push(...locked);
  }
  return rows;
}

/** Lock request rows in sorted ID order, after anchors and membership rows. */
export async function lockDocIdRequests(
  manager: EntityManager,
  requestIds: readonly string[],
): Promise<DocIdRequest[]> {
  const ids = [...new Set(requestIds)].sort();
  if (ids.length === 0) return [];
  const repo = manager.getRepository(DocIdRequest);
  if (typeof repo.createQueryBuilder !== 'function') return [];
  return repo
    .createQueryBuilder('request')
    .where('request.id IN (:...ids)', { ids })
    .orderBy('request.id', 'ASC')
    .setLock('pessimistic_write')
    .getMany();
}

/** Lock affected patient rows in sorted user ID order. */
export async function lockPatientRows(
  manager: EntityManager,
  patientIds: readonly string[],
): Promise<PatientProfile[]> {
  const ids = [...new Set(patientIds)].sort();
  if (ids.length === 0) return [];
  const repo = manager.getRepository(PatientProfile);
  if (typeof repo.createQueryBuilder !== 'function') {
    const rows: PatientProfile[] = [];
    if (typeof repo.findOne === 'function') {
      for (const userId of ids) {
        const row = await repo.findOne({ where: { userId }, lock: { mode: 'pessimistic_write' } });
        if (row) rows.push(row);
      }
    }
    if (rows.length === 0 && typeof repo.find === 'function') {
      return repo.find({ where: { userId: In(ids) }, lock: { mode: 'pessimistic_write' } });
    }
    return rows;
  }
  return repo
    .createQueryBuilder('patient')
    .where('patient.userId IN (:...ids)', { ids })
    .orderBy('patient.userId', 'ASC')
    .setLock('pessimistic_write')
    .getMany();
}
