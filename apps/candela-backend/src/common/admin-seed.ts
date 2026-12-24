import bcrypt from 'bcrypt';
import type { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import { Organization } from '../entities/organization.entity';

const BCRYPT_ROUNDS = 10;
const MAX_NUMBERED_ADMINS = 9;
const MIN_PASSWORD_LENGTH = 8;

export interface AdminSeedAccount {
  email: string;
  password: string;
  name: string;
}

export interface AdminSeedResult {
  created: number;
  updated: number;
  skipped: number;
}

function readSlot(env: NodeJS.ProcessEnv, prefix: string): AdminSeedAccount | null {
  const email = env[`${prefix}EMAIL`]?.trim().toLowerCase();
  const password = env[`${prefix}PASSWORD`] ?? '';
  const name = env[`${prefix}NAME`]?.trim();
  if (!email || !password) {
    return null;
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    console.warn('Admin seed skipped an entry: password is too short');
    return null;
  }
  return {
    email,
    password,
    name: name && name.length > 0 ? name : email.split('@')[0],
  };
}

/** Reads admin credentials from the environment. Never log the returned passwords. */
export function parseAdminSeedFromEnv(env: NodeJS.ProcessEnv = process.env): AdminSeedAccount[] {
  const byEmail = new Map<string, AdminSeedAccount>();

  for (let i = 1; i <= MAX_NUMBERED_ADMINS; i += 1) {
    const account = readSlot(env, `ADMIN_${i}_`);
    if (account) {
      byEmail.set(account.email, account);
    }
  }

  if (byEmail.size === 0) {
    const account = readSlot(env, 'ADMIN_');
    if (account) {
      byEmail.set(account.email, account);
    }
  }

  return [...byEmail.values()];
}

export function adminSeedOverwriteEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = (env.ADMIN_SEED_OVERWRITE || '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}

export async function seedAdminUsers(
  users: Repository<User>,
  orgs?: Repository<Organization>,
  options: { overwrite?: boolean } = {},
): Promise<AdminSeedResult> {
  const overwrite = options.overwrite ?? adminSeedOverwriteEnabled();
  const accounts = parseAdminSeedFromEnv();
  const result: AdminSeedResult = { created: 0, updated: 0, skipped: 0 };

  // 1. Seed super admins from environment
  for (const account of accounts) {
    const existing = await users.findOne({ where: { email: account.email } });
    const passwordHash = await bcrypt.hash(account.password, BCRYPT_ROUNDS);

    if (!existing) {
      await users.save(
        users.create({
          email: account.email,
          passwordHash,
          name: account.name,
          phone: '0000000000',
          role: 'super_admin',
          organizationId: null,
        }),
      );
      result.created += 1;
      continue;
    }

    if (!overwrite) {
      if (existing.role === 'admin') {
        existing.role = 'super_admin';
        await users.save(existing);
      }
      result.skipped += 1;
      continue;
    }

    existing.passwordHash = passwordHash;
    existing.name = account.name;
    existing.role = 'super_admin';
    await users.save(existing);
    result.updated += 1;
  }

  // 2. Ensure Test Hospital organization and Org Admin exist
  if (orgs) {
    let testOrg = await orgs.findOne({ where: { code: 'TEST_HOSPITAL' } });
    if (!testOrg) {
      testOrg = await orgs.save(
        orgs.create({
          name: 'Test Hospital',
          code: 'TEST_HOSPITAL',
          contactEmail: 'testHospital@candela.com',
        }),
      );
    }

    // The account is created once. After that its password, role and organization are left alone,
    // so a password changed in the app survives a restart.
    const hospitalAdminEmail = 'testhospital@candela.com';
    const password = process.env.ORG_ADMIN_PASSWORD ?? '';
    const passwordUsable = password.length >= MIN_PASSWORD_LENGTH;
    const existingHospitalAdmin = await users.findOne({ where: { email: hospitalAdminEmail } });
    if (!existingHospitalAdmin && passwordUsable) {
      await users.save(
        users.create({
          email: hospitalAdminEmail,
          passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
          name: 'Test Hospital Admin',
          phone: '1234567890',
          role: 'admin',
          organizationId: testOrg.id,
        }),
      );
      result.created += 1;
    } else if (existingHospitalAdmin && overwrite && passwordUsable) {
      existingHospitalAdmin.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
      await users.save(existingHospitalAdmin);
      result.updated += 1;
    } else {
      if (!existingHospitalAdmin) {
        console.warn('Test hospital admin not seeded: ORG_ADMIN_PASSWORD is missing or too short');
      }
      result.skipped += 1;
    }
  }

  console.log(
    `Admin & Organization seed complete (created ${result.created}, updated ${result.updated}, skipped ${result.skipped})`,
  );
  return result;
}
