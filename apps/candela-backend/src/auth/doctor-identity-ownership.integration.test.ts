import { randomUUID } from 'crypto';
import type { Request } from 'express';
import { ForbiddenException } from '@nestjs/common';
import bcrypt from 'bcrypt';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EmergencyAuditService } from '../audit/emergency-audit.service';
import { createIntegrationTestDataSource } from '../common/integration-test-database';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { Organization } from '../entities/organization.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { User } from '../entities/user.entity';
import type { MembershipsService } from '../memberships/memberships.service';
import { ProfilesService } from '../profiles/profiles.service';
import { AuthService } from './auth.service';
import { AdminController } from './role.controllers';

let db: DataSource;

beforeAll(async () => { db = await createIntegrationTestDataSource(); });
afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

const originalPassword = 'placeholder-original';
const request = { headers: { 'x-emergency-reason': 'support request' } } as unknown as Request;
const attempts = [
  { name: 'Changed' },
  { phone: '+919999999999' },
  { email: 'changed@identity.invalid' },
  { password: 'placeholder-changed' },
  { name: 'Changed', phone: '+919999999999', email: 'changed@identity.invalid', password: 'placeholder-changed' },
];

function controller(): AdminController {
  const auth = Object.assign(Object.create(AuthService.prototype), {
    users: db.getRepository(User),
    doctors: db.getRepository(DoctorProfile),
    memberships: { assertAdminManagesDoctor: async () => undefined },
  }) as AuthService;
  return new AdminController(
    auth,
    {} as MembershipsService,
    { record: async () => undefined } as unknown as EmergencyAuditService,
  );
}

async function createUser(role: User['role'], organizationId: string | null = null): Promise<User> {
  return db.getRepository(User).save({
    id: randomUUID(), email: `${randomUUID()}@identity.invalid`,
    passwordHash: role === 'doctor' ? await bcrypt.hash(originalPassword, 4) : null,
    name: role, phone: null, googleId: null, role, organizationId,
  } as User);
}

async function createTwoHospitalDoctor() {
  const organizations: Organization[] = [];
  for (let i = 0; i < 2; i += 1) {
    const id = randomUUID();
    organizations.push(await db.getRepository(Organization).save({ id, name: `Org ${id}`, code: id.slice(0, 12) } as Organization));
  }
  const doctor = await createUser('doctor');
  await db.getRepository(DoctorProfile).save({
    userId: doctor.id, referralCode: doctor.id.replaceAll('-', '').slice(0, 6).toUpperCase(),
  } as DoctorProfile);
  for (const [index, organization] of organizations.entries()) {
    await db.getRepository(DoctorOrganizationMembership).save({
      doctorId: doctor.id, organizationId: organization.id, membershipStatus: 'active',
      isPrimary: index === 0, joinedAt: new Date('2024-01-02T03:04:05.000Z'), endedAt: null,
    } as DoctorOrganizationMembership);
  }
  await db.getRepository(RefreshToken).save({
    userId: doctor.id, tokenHash: randomUUID().replaceAll('-', '').repeat(2),
    expiresAt: new Date(Date.now() + 3_600_000), revokedAt: null,
  } as RefreshToken);
  return { doctor, organizations };
}

async function snapshot(doctorId: string) {
  return {
    user: await db.query('SELECT * FROM users WHERE id = $1', [doctorId]),
    profile: await db.query('SELECT * FROM doctors WHERE user_id = $1', [doctorId]),
    tokens: await db.query('SELECT * FROM refresh_tokens WHERE user_id = $1 ORDER BY id', [doctorId]),
    memberships: await db.query('SELECT * FROM doctor_organization_memberships WHERE doctor_id = $1 ORDER BY id', [doctorId]),
  };
}

describe('PostgreSQL doctor identity ownership', () => {
  it.each(['admin', 'super_admin'] as const)('leaves a two-hospital doctor untouched when %s tries to edit them', async (role) => {
    const { doctor, organizations } = await createTwoHospitalDoctor();
    const actor = await createUser(role, role === 'admin' ? organizations[0].id : null);
    const before = await snapshot(doctor.id);
    expect(before.memberships).toHaveLength(2);
    expect(before.tokens).toHaveLength(1);

    for (const dto of attempts) {
      await expect(controller().updateDoctor(actor, request, doctor.id, dto)).rejects.toBeInstanceOf(ForbiddenException);
    }

    const after = await snapshot(doctor.id);
    expect(after).toEqual(before);
    expect(await bcrypt.compare(originalPassword, after.user[0].password_hash)).toBe(true);
  });

  it('still lets the doctor change their own name and phone', async () => {
    const { doctor } = await createTwoHospitalDoctor();
    const profiles = Object.assign(Object.create(ProfilesService.prototype), {
      users: db.getRepository(User),
      doctors: db.getRepository(DoctorProfile),
      getMeProfile: async () => undefined,
    }) as ProfilesService;
    await profiles.patchMeProfile(doctor, { name: 'Own Name', phone: '+919876543210' });
    const { user } = await snapshot(doctor.id);
    expect(user[0]).toMatchObject({ name: 'Own Name', phone: '+919876543210', email: doctor.email });
  });
});
