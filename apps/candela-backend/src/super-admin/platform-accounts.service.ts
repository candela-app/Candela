import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ACCOUNT_SEARCH_LIMIT, ACCOUNT_SEARCH_MIN, type PlatformAccount } from '@candela/shared';
import { DataSource } from 'typeorm';
import { AuthService } from '../auth/auth.service';
import { isKandelaStaff, maySeeContact } from '../common/staff-access';
import { Organization } from '../entities/organization.entity';
import { User, type UserRole } from '../entities/user.entity';

interface AccountRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  has_password: boolean;
  has_google: boolean;
  activated: boolean;
  last_seen_at: Date | null;
  created_at: Date;
}

/** Helps people get back into their accounts. Never says which hospital or doctor an account belongs to. */
@Injectable()
export class PlatformAccountsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  /** Asks for part of a name or email, so the whole list of people cannot be opened. */
  async search(actor: User, text: string | undefined): Promise<PlatformAccount[]> {
    const query = (text ?? '').trim();
    if (query.length < ACCOUNT_SEARCH_MIN) {
      throw new BadRequestException(`Type at least ${ACCOUNT_SEARCH_MIN} letters of the name or email`);
    }
    // Without contact details, a search by email would still tell whose address it is.
    const contact = maySeeContact(actor);
    const isEmployee = actor.role === 'employee';
    const rows: AccountRow[] = await this.db.query(
      `SELECT u.id, u.name, u.email, u.role, u.created_at,
         u.password_hash IS NOT NULL AS has_password, u.google_id IS NOT NULL AS has_google,
         CASE WHEN u.role = 'patient' THEN p.account_activated_at IS NOT NULL
              ELSE u.password_hash IS NOT NULL OR u.google_id IS NOT NULL END AS activated,
         (SELECT MAX(t.created_at) FROM refresh_tokens t WHERE t.user_id = u.id) AS last_seen_at
       FROM users u LEFT JOIN patients p ON p.user_id = u.id
       WHERE (u.name ILIKE $1 OR ($2 AND u.email ILIKE $1)) AND ($3 OR u.role NOT IN ('super_admin', 'employee'))
       ORDER BY u.name, u.email LIMIT ${ACCOUNT_SEARCH_LIMIT}`,
      [`%${query.replace(/[\\%_]/g, '\\$&')}%`, contact, !isEmployee],
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: contact ? row.email : null,
      role: row.role,
      hasPassword: row.has_password,
      hasGoogle: row.has_google,
      invitationPending: !row.activated,
      lastSeenAt: row.last_seen_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
    }));
  }

  /** Employees never reach the account of another employee or a Super Admin. */
  async find(actor: User, id: string): Promise<User> {
    const user = await this.db.getRepository(User).findOne({ where: { id } });
    if (!user || (actor.role === 'employee' && isKandelaStaff(user))) throw new NotFoundException('Account not found');
    return user;
  }

  async resendInvitation(actor: User, account: User) {
    if (account.role === 'patient') return this.auth.resendPatientInvitation(actor, account.id);
    if (account.role === 'doctor') return this.auth.resendDoctorInvitation(actor, account.id, null);
    const org = account.organizationId
      ? await this.db.getRepository(Organization).findOne({ where: { id: account.organizationId } })
      : null;
    if (account.role !== 'admin' || !org) throw new BadRequestException('This account was not invited');
    return this.auth.issueAdminInvitation(account, org.name);
  }
}
