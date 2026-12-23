import { describe, expect, it } from 'vitest';
import { lockDoctorOrganizationAnchors, lockDoctorOrganizationMemberships, lockDocIdRequests, lockPatientRows } from './doctor-organization-lock';
import { User } from '../entities/user.entity';
import { Organization } from '../entities/organization.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DocIdRequest } from '../entities/docid-request.entity';
import { PatientProfile } from '../entities/patient-profile.entity';

function queryBuilder(events: string[], kind: string) {
  const qb = {
    where: () => qb,
    andWhere: () => qb,
    orderBy: () => qb,
    addOrderBy: () => qb,
    setLock: () => { events.push(`${kind}:lock`); return qb; },
    getMany: async () => { events.push(`${kind}:rows`); return []; },
  };
  return qb;
}

describe('doctor-organization lock protocol', () => {
  it('locks anchors, memberships, requests and patients in the shared order', async () => {
    const events: string[] = [];
    const repos = new Map<unknown, unknown>([
      [User, { findOne: async ({ where }: { where: { id: string } }) => { events.push(`doctor:${where.id}`); return null; } }],
      [Organization, { findOne: async ({ where }: { where: { id: string } }) => { events.push(`org:${where.id}`); return null; } }],
      [DoctorOrganizationMembership, { createQueryBuilder: () => queryBuilder(events, 'membership') }],
      [DocIdRequest, { createQueryBuilder: () => queryBuilder(events, 'request') }],
      [PatientProfile, { createQueryBuilder: () => queryBuilder(events, 'patient') }],
    ]);
    const manager = { getRepository: (entity: unknown) => repos.get(entity) } as never;

    await lockDoctorOrganizationAnchors(manager, { doctorIds: ['doctor-b', 'doctor-a'], organizationIds: ['org-b', 'org-a'] });
    await lockDoctorOrganizationMemberships(manager, [
      { doctorId: 'doctor-b', organizationId: 'org-b' },
      { doctorId: 'doctor-a', organizationId: 'org-a' },
    ]);
    await lockDocIdRequests(manager, ['request-b', 'request-a']);
    await lockPatientRows(manager, ['patient-b', 'patient-a']);

    expect(events).toEqual([
      'doctor:doctor-a', 'doctor:doctor-b', 'org:org-a', 'org:org-b',
      'membership:lock', 'membership:rows', 'membership:lock', 'membership:rows',
      'request:lock', 'request:rows', 'patient:lock', 'patient:rows',
    ]);
  });

  it('takes doctor and organization anchors even when the membership row is absent', async () => {
    const events: string[] = [];
    const repos = new Map<unknown, unknown>([
      [User, { findOne: async () => { events.push('doctor-anchor'); return null; } }],
      [Organization, { findOne: async () => { events.push('organization-anchor'); return null; } }],
      [DoctorOrganizationMembership, { createQueryBuilder: () => queryBuilder(events, 'membership') }],
    ]);
    const manager = { getRepository: (entity: unknown) => repos.get(entity) } as never;
    await lockDoctorOrganizationAnchors(manager, { doctorIds: ['doctor-a'], organizationIds: ['org-a'] });
    await lockDoctorOrganizationMemberships(manager, [{ doctorId: 'doctor-a', organizationId: 'org-a' }]);
    expect(events).toEqual(['doctor-anchor', 'organization-anchor', 'membership:lock', 'membership:rows']);
  });
});
