import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { CreateOrganizationResponse, OrganizationSummary } from '@candela/shared';
import bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { AuthService } from '../auth/auth.service';
import type { CreateOrganizationDto } from '../auth/dto';
import { isTherapyModuleId } from '../common/catalog';
import { disabledGameIds } from '../common/disabled-games';
import { signOutPausedStaff } from '../common/hospital-pause';
import { DisabledGame } from '../entities/disabled-game.entity';
import { maySeeContact } from '../common/staff-access';
import { Organization } from '../entities/organization.entity';
import { User } from '../entities/user.entity';

const BCRYPT_ROUNDS = 10;

const forActor = (actor: User, org: OrganizationSummary): OrganizationSummary =>
  maySeeContact(actor) ? org : { ...org, contactEmail: null, adminEmail: null, adminPhone: null };

function summary(org: Organization, admin: User | undefined): OrganizationSummary {
  return {
    id: org.id,
    name: org.name,
    code: org.code,
    contactEmail: org.contactEmail,
    adminName: admin?.name ?? null,
    adminEmail: admin?.email ?? null,
    adminPhone: admin?.phone ?? null,
    adminInvitationPending: Boolean(admin && !admin.passwordHash && !admin.googleId),
    pausedAt: org.pausedAt?.toISOString() ?? null,
    createdAt: org.createdAt.toISOString(),
  };
}

/** Hospitals and games as a whole. Who works at or attends a hospital, and how many, is never read here. */
@Injectable()
export class SuperAdminService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  async listOrganizations(actor: User): Promise<OrganizationSummary[]> {
    const orgs = await this.db.getRepository(Organization).find({ order: { createdAt: 'ASC' } });
    const admins = await this.db.getRepository(User).find({ where: { role: 'admin' }, order: { createdAt: 'ASC' } });
    return orgs.map((org) => forActor(actor, summary(org, admins.find((user) => user.organizationId === org.id))));
  }

  async getOrganization(actor: User, id: string): Promise<OrganizationSummary> {
    const { org, admin } = await this.findOrganization(id);
    return forActor(actor, summary(org, admin));
  }

  private async findOrganization(id: string): Promise<{ org: Organization; admin: User | undefined }> {
    const org = await this.db.getRepository(Organization).findOne({ where: { id } });
    if (!org) throw new NotFoundException('Organization not found');
    const admin = await this.db
      .getRepository(User)
      .findOne({ where: { role: 'admin', organizationId: id }, order: { createdAt: 'ASC' } });
    return { org, admin: admin ?? undefined };
  }

  /** Pausing also ends the open sessions of the staff it locks out. Patients are not affected. */
  async setOrganizationPaused(id: string, paused: boolean): Promise<{ pausedAt: string | null }> {
    return this.db.transaction(async (manager) => {
      const orgs = manager.getRepository(Organization);
      const org = await orgs.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!org) throw new NotFoundException('Organization not found');
      if (paused !== Boolean(org.pausedAt)) {
        org.pausedAt = paused ? new Date() : null;
        await orgs.update({ id }, { pausedAt: org.pausedAt });
        if (paused) await signOutPausedStaff(manager, id);
      }
      return { pausedAt: org.pausedAt?.toISOString() ?? null };
    });
  }

  /** Without a password the administrator is emailed a link to set their own. */
  async createOrganization(dto: CreateOrganizationDto): Promise<CreateOrganizationResponse> {
    const code = dto.code.trim().toUpperCase();
    const email = dto.contactEmail.trim().toLowerCase();
    const passwordHash = dto.adminPassword ? await bcrypt.hash(dto.adminPassword, BCRYPT_ROUNDS) : null;
    const { org, admin } = await this.db.transaction(async (manager) => {
      const orgs = manager.getRepository(Organization);
      const users = manager.getRepository(User);
      if (await orgs.exists({ where: { code } })) {
        throw new ConflictException('An organization with this code already exists');
      }
      if (await users.exists({ where: { email } })) {
        throw new ConflictException('An account with this email already exists');
      }
      const org = await orgs.save(orgs.create({ name: dto.name.trim(), code, contactEmail: email }));
      const admin = await users.save(
        users.create({
          email,
          passwordHash,
          name: dto.adminName.trim(),
          phone: dto.adminPhone?.trim() || null,
          role: 'admin',
          organizationId: org.id,
        }),
      );
      return { org, admin };
    });
    const invitation = passwordHash ? null : await this.auth.issueAdminInvitation(admin, org.name);
    return { ...summary(org, admin), invitation };
  }

  async resendAdminInvitation(id: string) {
    const { org, admin } = await this.findOrganization(id);
    if (!admin) throw new NotFoundException('This hospital has no administrator');
    return this.auth.issueAdminInvitation(admin, org.name);
  }

  disabledGames(): Promise<string[]> {
    return disabledGameIds(this.db.manager);
  }

  /** Prescriptions and saved results stay as they are, so turning the game on again restores everything. */
  async setGameOn(actor: User, moduleId: string, on: boolean): Promise<string[]> {
    if (!isTherapyModuleId(moduleId)) throw new BadRequestException('Unknown game');
    const games = this.db.getRepository(DisabledGame);
    if (on) await games.delete({ moduleId });
    else await games.createQueryBuilder().insert().values({ moduleId, disabledBy: actor.id }).orIgnore().execute();
    return this.disabledGames();
  }
}
