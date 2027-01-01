import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { AddAdministratorResponse, HospitalAdministrator } from '@candela/shared';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import { AuthService } from '../auth/auth.service';
import { lockOrganizationAnchors, lockUserAnchors } from '../common/doctor-organization-lock';
import { isKandelaStaff } from '../common/staff-access';
import { Organization } from '../entities/organization.entity';
import { PasswordResetToken } from '../entities/password-reset-token.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { User } from '../entities/user.entity';
import { OrganizationAuditService } from '../historical-records/organization-audit.service';
import type { AddAdministratorDto } from './hospital-admin.dto';

const EMAIL_TAKEN = 'An account with this email already exists. Use another email address.';
const isPending = (user: User) => !user.passwordHash && !user.googleId;

/** The people who run one hospital's account. Everyone in this list can add and remove the others. */
@Injectable()
export class AdministratorsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(OrganizationAuditService) private readonly audit: OrganizationAuditService,
  ) {}

  async list(actor: User, organizationId: string): Promise<HospitalAdministrator[]> {
    const admins = await this.db
      .getRepository(User)
      .find({ where: { role: 'admin', organizationId }, order: { createdAt: 'ASC' } });
    return admins.map((admin) => ({
      id: admin.id,
      name: admin.name,
      email: admin.email,
      phone: admin.phone,
      invitationPending: isPending(admin),
      isYou: admin.id === actor.id,
      createdAt: admin.createdAt.toISOString(),
    }));
  }

  /** Kandela may only add the first one, so a hospital decides about its own people. */
  async add(actor: User, organizationId: string, dto: AddAdministratorDto): Promise<AddAdministratorResponse> {
    const email = dto.email.trim().toLowerCase();
    let added: { admin: User; organizationName: string };
    try {
      added = await this.db.transaction(async (manager) => {
        const users = manager.getRepository(User);
        const known = await users.findOne({ where: { email } });
        await lockUserAnchors(manager, [actor.id, known?.id]);
        await lockOrganizationAnchors(manager, [organizationId]);
        const organization = await manager.getRepository(Organization).findOne({ where: { id: organizationId } });
        if (!organization) throw new NotFoundException('Hospital not found');
        if (isKandelaStaff(actor)) {
          if (await users.exists({ where: { role: 'admin', organizationId } })) {
            throw new ConflictException('This hospital already has an administrator, who can add others.');
          }
        } else {
          await this.assertRuns(manager, actor, organizationId);
        }

        let admin = await users.findOne({ where: { email } });
        if (admin) {
          // A removed administrator keeps the account, and can be added again.
          if (admin.role !== 'admin' || admin.organizationId) throw new ConflictException(EMAIL_TAKEN);
          await users.update({ id: admin.id }, { organizationId });
        } else {
          admin = await users.save(
            users.create({ email, name: dto.name, phone: dto.phone, role: 'admin', organizationId, passwordHash: null }),
          );
        }
        await this.record(manager, actor, organizationId, 'admin_added', admin.id);
        return { admin, organizationName: organization.name };
      });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new ConflictException(EMAIL_TAKEN);
      throw err;
    }
    return {
      email: added.admin.email,
      invitation: isPending(added.admin)
        ? await this.auth.issueAdminInvitation(added.admin, added.organizationName)
        : null,
    };
  }

  async resendInvitation(organizationId: string, adminId: string) {
    const admin = await this.db.getRepository(User).findOne({
      where: { id: adminId, role: 'admin', organizationId },
      relations: ['organization'],
    });
    if (!admin?.organization) throw new NotFoundException('Administrator not found');
    return this.auth.issueAdminInvitation(admin, admin.organization.name);
  }

  /**
   * Takes away access at once, on every device. The account stays, so the log still shows the name.
   * Nobody can remove themselves, so a hospital always keeps an administrator.
   */
  async remove(actor: User, organizationId: string, adminId: string): Promise<{ ok: true }> {
    if (adminId === actor.id) throw new ConflictException('You cannot remove yourself. Ask another administrator.');
    await this.db.transaction(async (manager) => {
      await lockUserAnchors(manager, [actor.id, adminId]);
      await this.assertRuns(manager, actor, organizationId);
      const users = manager.getRepository(User);
      if (!(await users.exists({ where: { id: adminId, role: 'admin', organizationId } }))) {
        throw new NotFoundException('Administrator not found');
      }
      await manager.query(
        'UPDATE users SET organization_id = NULL, session_version = session_version + 1 WHERE id = $1',
        [adminId],
      );
      const now = new Date();
      await manager.getRepository(RefreshToken).update({ userId: adminId, revokedAt: IsNull() }, { revokedAt: now });
      await manager.getRepository(PasswordResetToken).update({ userId: adminId, usedAt: IsNull() }, { usedAt: now });
      await this.record(manager, actor, organizationId, 'admin_removed', adminId);
    });
    return { ok: true };
  }

  /** Read again under the lock: two administrators may remove each other at the same moment. */
  private async assertRuns(manager: EntityManager, actor: User, organizationId: string): Promise<void> {
    const runs = await manager.getRepository(User).exists({ where: { id: actor.id, role: 'admin', organizationId } });
    if (!runs) throw new ForbiddenException('You no longer run this hospital’s account.');
  }

  private record(
    manager: EntityManager,
    actor: User,
    organizationId: string,
    action: 'admin_added' | 'admin_removed',
    adminId: string,
  ): Promise<void> {
    return this.audit.record(manager, {
      organizationId,
      actorId: actor.id,
      action,
      targetEntityType: 'admin',
      targetEntityId: adminId,
      outcome: 'success',
    });
  }
}
