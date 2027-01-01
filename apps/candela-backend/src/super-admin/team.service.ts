import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  SUPER_ADMIN_ROLE_ID,
  SUPER_ADMIN_ROLE_NAME,
  canTakeCallBacks,
  readPermissions,
  type Employee as EmployeeView,
  type StaffRole as StaffRoleView,
  type StaffRoleInput,
  type Team,
} from '@candela/shared';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import { AuthService } from '../auth/auth.service';
import { lockUserAnchors } from '../common/doctor-organization-lock';
import { Employee } from '../entities/employee.entity';
import { PasswordResetToken } from '../entities/password-reset-token.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { StaffRole } from '../entities/staff-role.entity';
import { User } from '../entities/user.entity';
import type { AddEmployeeDto } from './team.dto';

interface EmployeeRow {
  id: string;
  name: string;
  email: string;
  role: 'super_admin' | 'employee';
  has_row: boolean;
  role_id: string | null;
  pending: boolean;
  inactive_at: Date | null;
  waiting: number;
  last_seen_at: Date | null;
  created_at: Date;
}

/** The newest call of each Spark, where it is a promise to call back. */
const WAITING_CALL_BACKS = `
  SELECT latest.id, latest.call_back_by FROM (
    SELECT DISTINCT ON (patient_id) id, outcome, call_back_by FROM patient_follow_ups
    ORDER BY patient_id, created_at DESC
  ) latest WHERE latest.outcome = 'call_back'`;

const roleView = (role: StaffRole): StaffRoleView => ({
  id: role.id,
  name: role.name,
  permissions: readPermissions(role.permissions),
  showContact: role.showContact,
  openTestApp: role.openTestApp,
});

const isUniqueProblem = (err: unknown) => (err as { code?: string }).code === '23505';

/** Kandela's employees and their roles. Only Super Admin reaches this. */
@Injectable()
export class TeamService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  async list(actor: User): Promise<Team> {
    const roles = await this.db.getRepository(StaffRole).find({ order: { createdAt: 'ASC', name: 'ASC' } });
    return { roles: roles.map(roleView), employees: await this.employees(this.db.manager, actor) };
  }

  private async employees(manager: EntityManager, actor: User): Promise<EmployeeView[]> {
    const rows: EmployeeRow[] = await manager.query(`
      SELECT u.id, u.name, u.email, u.role, u.created_at, e.user_id IS NOT NULL AS has_row, e.role_id, e.inactive_at,
        u.password_hash IS NULL AND u.google_id IS NULL AS pending, COALESCE(w.waiting, 0) AS waiting,
        (SELECT MAX(t.created_at) FROM refresh_tokens t WHERE t.user_id = u.id) AS last_seen_at
      FROM users u LEFT JOIN employees e ON e.user_id = u.id
      LEFT JOIN (
        SELECT call_back_by, COUNT(*)::int AS waiting FROM (${WAITING_CALL_BACKS}) calls GROUP BY call_back_by
      ) w ON w.call_back_by = u.id
      WHERE u.role IN ('super_admin', 'employee')
      ORDER BY u.name, u.email`);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      roleId: row.role === 'super_admin' ? SUPER_ADMIN_ROLE_ID : row.role_id!,
      isYou: row.id === actor.id,
      canChange: row.has_row && row.id !== actor.id,
      invitationPending: row.pending,
      inactiveAt: row.inactive_at?.toISOString() ?? null,
      waitingCallBacks: row.waiting,
      lastSeenAt: row.last_seen_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async saveRole(actor: User, id: string | null, input: StaffRoleInput): Promise<{ before: StaffRoleView | null; role: StaffRoleView }> {
    if (input.name.toLowerCase() === SUPER_ADMIN_ROLE_NAME.toLowerCase()) {
      throw new ConflictException('There is already a role with this name.');
    }
    const values = {
      name: input.name,
      permissions: readPermissions(input.permissions),
      showContact: input.showContact,
      openTestApp: input.openTestApp,
    };
    try {
      return await this.db.transaction(async (manager) => {
        await this.assertSuperAdmin(manager, actor);
        const roles = manager.getRepository(StaffRole);
        const current = id ? await roles.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }) : null;
        if (id && !current) throw new NotFoundException('Role not found');
        const before = current ? roleView(current) : null;
        return { before, role: roleView(await roles.save(roles.merge(current ?? roles.create(), values))) };
      });
    } catch (err) {
      if (isUniqueProblem(err)) throw new ConflictException('There is already a role with this name.');
      throw err;
    }
  }

  /** A role somebody still has is only deleted together with moving those people to another one. */
  async deleteRole(actor: User, id: string, moveTo?: string): Promise<StaffRoleView> {
    return this.db.transaction(async (manager) => {
      await this.assertSuperAdmin(manager, actor);
      const roles = manager.getRepository(StaffRole);
      const role = await roles.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!role) throw new NotFoundException('Role not found');
      const employees = manager.getRepository(Employee);
      if (await employees.exists({ where: { roleId: id } })) {
        if (!moveTo) throw new ConflictException('Some employees have this role. Choose another role for them first.');
        if (moveTo === id || !(await roles.exists({ where: { id: moveTo } }))) {
          throw new BadRequestException('Choose another role for these employees.');
        }
        await employees.update({ roleId: id }, { roleId: moveTo });
      }
      await roles.delete({ id });
      return roleView(role);
    });
  }

  async add(actor: User, dto: AddEmployeeDto) {
    const email = dto.email.trim().toLowerCase();
    let user: User;
    try {
      user = await this.db.transaction(async (manager) => {
        await this.assertSuperAdmin(manager, actor);
        const users = manager.getRepository(User);
        const known = await users.findOne({ where: { email } });
        if (known) {
          throw new ConflictException(
            (await manager.getRepository(Employee).exists({ where: { userId: known.id } }))
              ? 'This person is already in the list.'
              : 'An account with this email already exists. Use another email address.',
          );
        }
        const roleId = await this.roleFor(manager, dto.roleId);
        const added = await users.save(
          users.create({
            email,
            name: dto.name,
            phone: null,
            role: roleId ? 'employee' : 'super_admin',
            organizationId: null,
            passwordHash: null,
          }),
        );
        await manager.getRepository(Employee).insert({ userId: added.id, roleId });
        return added;
      });
    } catch (err) {
      if (isUniqueProblem(err)) throw new ConflictException('An account with this email already exists. Use another email address.');
      throw err;
    }
    return { id: user.id, ...(await this.auth.issueEmployeeInvitation(user)) };
  }

  async resendInvitation(actor: User, id: string) {
    const { user } = await this.db.transaction(async (manager) => {
      const found = await this.lockEmployee(manager, actor, id);
      if (found.employee.inactiveAt) throw new ConflictException('Make this employee active again first.');
      return found;
    });
    return this.auth.issueEmployeeInvitation(user);
  }

  /** Counts from their next request. */
  async changeRole(actor: User, id: string, roleId: string): Promise<{ ok: true }> {
    await this.db.transaction(async (manager) => {
      await this.lockEmployee(manager, actor, id);
      const saved = await this.roleFor(manager, roleId);
      await manager.getRepository(Employee).update({ userId: id }, { roleId: saved });
      await manager.getRepository(User).update({ id }, { role: saved ? 'employee' : 'super_admin' });
    });
    return { ok: true };
  }

  /** Signs them out everywhere at once. The account stays, so old records still show the name. */
  async makeInactive(actor: User, id: string, callBacksTo?: string): Promise<{ ok: true }> {
    await this.db.transaction(async (manager) => {
      await this.lockEmployee(manager, actor, id);
      if (callBacksTo) await this.assertTakesCallBacks(manager, actor, id, callBacksTo);
      const now = new Date();
      await manager.getRepository(Employee).update({ userId: id, inactiveAt: IsNull() }, { inactiveAt: now });
      await manager.query('UPDATE users SET session_version = session_version + 1 WHERE id = $1', [id]);
      await manager.getRepository(RefreshToken).update({ userId: id, revokedAt: IsNull() }, { revokedAt: now });
      await manager.getRepository(PasswordResetToken).update({ userId: id, usedAt: IsNull() }, { usedAt: now });
      await manager.query(
        `UPDATE patient_follow_ups SET call_back_by = $2
         WHERE id IN (SELECT id FROM (${WAITING_CALL_BACKS}) calls WHERE call_back_by = $1)`,
        [id, callBacksTo ?? null],
      );
    });
    return { ok: true };
  }

  async makeActive(actor: User, id: string): Promise<{ ok: true }> {
    await this.db.transaction(async (manager) => {
      await this.lockEmployee(manager, actor, id);
      await manager.getRepository(Employee).update({ userId: id }, { inactiveAt: null });
    });
    return { ok: true };
  }

  private async assertTakesCallBacks(manager: EntityManager, actor: User, from: string, to: string): Promise<void> {
    await lockUserAnchors(manager, [to]);
    const roles = (await manager.getRepository(StaffRole).find()).map(roleView);
    const person = (await this.employees(manager, actor)).find((row) => row.id === to);
    if (to === from || !person || !canTakeCallBacks(person, roles)) {
      throw new BadRequestException('Choose an active person who can save calls.');
    }
  }

  /** The stored role id, or null for Super Admin. */
  private async roleFor(manager: EntityManager, roleId: string): Promise<string | null> {
    if (roleId === SUPER_ADMIN_ROLE_ID) return null;
    const [role]: Array<{ id: string }> = await manager.query(
      'SELECT id FROM staff_roles WHERE id::text = $1 FOR KEY SHARE',
      [roleId],
    );
    if (!role) throw new BadRequestException('This role no longer exists. Choose another one.');
    return role.id;
  }

  /** Nobody can change themselves, so there is always a Super Admin left. */
  private async lockEmployee(manager: EntityManager, actor: User, id: string): Promise<{ user: User; employee: Employee }> {
    if (id === actor.id) throw new ConflictException('You cannot change your own access. Ask another Super Admin.');
    await lockUserAnchors(manager, [actor.id, id]);
    await this.assertSuperAdmin(manager, actor);
    const employee = await manager.getRepository(Employee).findOne({ where: { userId: id } });
    const user = employee && (await manager.getRepository(User).findOne({ where: { id } }));
    if (!employee || !user) throw new NotFoundException('Employee not found');
    return { user, employee };
  }

  /** Read again inside the change: two Super Admins may change each other at the same moment. */
  private async assertSuperAdmin(manager: EntityManager, actor: User): Promise<void> {
    await lockUserAnchors(manager, [actor.id]);
    const rows: unknown[] = await manager.query(
      `SELECT 1 FROM users u WHERE u.id = $1 AND u.role = 'super_admin'
         AND NOT EXISTS (SELECT 1 FROM employees e WHERE e.user_id = u.id AND e.inactive_at IS NOT NULL)`,
      [actor.id],
    );
    if (rows.length === 0) throw new ForbiddenException('Only a Super Admin can change the team.');
  }
}
