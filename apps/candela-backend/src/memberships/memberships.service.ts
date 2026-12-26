import { createHash, randomBytes } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type {
  DoctorOrganizationInvitationView,
  DoctorOrganizationMembershipView,
} from '@candela/shared';
import { DataSource, IsNull, type EntityManager, Repository } from 'typeorm';
import { HOSPITAL_PAUSED_MESSAGE } from '../common/hospital-pause';
import { assertSameOrganization } from '../common/org-scope';
import { lockDoctorOrganizationAnchors, lockDoctorOrganizationMemberships, lockPatientRows } from '../common/doctor-organization-lock';
import { DoctorOrganizationInvitation } from '../entities/doctor-organization-invitation.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { Organization } from '../entities/organization.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User } from '../entities/user.entity';
import { OrganizationAuditService } from '../historical-records/organization-audit.service';
import { MailService } from '../mail/mail.service';
import { mailLink, renderMail } from '../mail/mail-template';
import { InviteDoctorDto, UpdateMembershipStatusDto } from './memberships.dto';
import { decideDoctorPatientOrgAccess } from './patient-organization';

const DEFAULT_INVITE_TTL_HOURS = 72;

@Injectable()
export class MembershipsService {
  constructor(
    @InjectRepository(DoctorOrganizationMembership)
    private readonly memberships: Repository<DoctorOrganizationMembership>,
    @InjectRepository(DoctorOrganizationInvitation)
    private readonly invitations: Repository<DoctorOrganizationInvitation>,
    @InjectRepository(DoctorProfile) private readonly doctors: Repository<DoctorProfile>,
    @InjectRepository(Organization) private readonly orgs: Repository<Organization>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(PatientProfile) private readonly patients: Repository<PatientProfile>,
    @Inject(DataSource) private readonly dataSource: DataSource,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(OrganizationAuditService) private readonly organizationAudit: OrganizationAuditService,
  ) {}

  /**
   * Doctor patient access (fail closed):
   * - patients.doctor_id === caller
   * - patients.organization_id is non-null (authoritative owning org)
   * - caller has active membership in patients.organization_id
   * Does not grant org-wide patient lists. Does not use doctor primary as fallback.
   */
  async assertDoctorCanAccessPatient(doctorUserId: string, patientId: string): Promise<PatientProfile> {
    const patient = await this.patients.findOne({
      where: { userId: patientId },
    });
    if (!patient || patient.doctorId !== doctorUserId) {
      throw new NotFoundException('Patient not found');
    }
    if (!patient.organizationId) {
      throw new ForbiddenException(
        'Patient has no owning organisation. Associate the patient with an organisation before clinical access.',
      );
    }
    const membership = await this.memberships.findOne({
      where: {
        doctorId: doctorUserId,
        organizationId: patient.organizationId,
        membershipStatus: 'active',
      },
      relations: ['organization'],
    });
    // A doctor who also works elsewhere stays signed in, but loses this hospital's records.
    if (membership?.organization?.pausedAt) throw new ForbiddenException(HOSPITAL_PAUSED_MESSAGE);
    const decision = decideDoctorPatientOrgAccess({
      patientDoctorId: patient.doctorId,
      patientOrganizationId: patient.organizationId,
      callerDoctorId: doctorUserId,
      callerHasActiveMembershipInPatientOrg: Boolean(membership),
    });
    if (decision.ok === false) {
      if (decision.reason === 'not_assigned') {
        throw new NotFoundException('Patient not found');
      }
      if (decision.reason === 'missing_organization') {
        throw new ForbiddenException(
          'Patient has no owning organisation. Associate the patient with an organisation before clinical access.',
        );
      }
      throw new ForbiddenException('No active membership for the patient organisation');
    }
    return patient;
  }

  /** True when doctor owns patient and retains active membership in patient.organization_id. */
  async doctorCanAccessPatient(doctorUserId: string, patientId: string): Promise<boolean> {
    try {
      await this.assertDoctorCanAccessPatient(doctorUserId, patientId);
      return true;
    } catch {
      return false;
    }
  }

  /** Active membership organisation ids for a doctor (never invents a primary). */
  async listActiveMembershipOrganizationIds(doctorUserId: string): Promise<string[]> {
    const rows = await this.memberships.find({
      where: { doctorId: doctorUserId, membershipStatus: 'active' },
    });
    return rows.map((r) => r.organizationId);
  }

  /**
   * Administrative ownership repair. Fail closed: never falls back to doctor primary.
   * - admin: may assign ownership only when patient.organization_id IS NULL, and only
   *   into the admin's organisation. Same-org is a no-op. Changing from another org
   *   is forbidden (super_admin only).
   * - super_admin: may set/change organisation; if the patient is assigned, the doctor
   *   must have an active membership in the destination organisation.
   */
  async repairPatientOrganization(
    actor: User,
    patientId: string,
    organizationId: string,
  ): Promise<PatientProfile> {
    if (actor.role !== 'admin' && actor.role !== 'super_admin') {
      throw new ForbiddenException('Administrator access required');
    }

    return this.dataSource.transaction(async (manager) => {
      const orgRepo = manager.getRepository(Organization);
      const patientRepo = manager.getRepository(PatientProfile);
      const membershipRepo = manager.getRepository(DoctorOrganizationMembership);
      const discovered = await patientRepo.findOne({ where: { userId: patientId } });
      if (!discovered) throw new NotFoundException('Patient not found');
      await lockDoctorOrganizationAnchors(manager, {
        doctorIds: [discovered.doctorId], organizationIds: [discovered.organizationId, organizationId],
      });
      if (discovered.doctorId) await lockDoctorOrganizationMemberships(manager, [
        { doctorId: discovered.doctorId, organizationId },
        ...(discovered.organizationId ? [{ doctorId: discovered.doctorId, organizationId: discovered.organizationId }] : []),
      ]);
      const [patient] = await lockPatientRows(manager, [patientId]);
      const org = await orgRepo.findOne({ where: { id: organizationId } });
      if (!org) throw new NotFoundException('Organisation not found');
      if (!patient) {
        throw new NotFoundException('Patient not found');
      }

      if (patient.organizationId === organizationId) {
        return patient;
      }

      if (actor.role === 'admin') {
        if (!actor.organizationId || actor.organizationId !== organizationId) {
          throw new ForbiddenException(
            'Hospital administrators may only repair ownership into their own organisation',
          );
        }
        if (patient.organizationId != null) {
          throw new ForbiddenException(
            'Patient already belongs to another organisation. Cross-organisation ownership changes require a super administrator.',
          );
        }
        if (!patient.doctorId) {
          throw new BadRequestException(
            'Unassigned patients cannot be ownership-repaired by hospital admins; complete DocID association first or use super admin',
          );
        }
        const membership = await membershipRepo.findOne({
          where: {
            doctorId: patient.doctorId,
            organizationId,
            membershipStatus: 'active',
          },
        });
        if (!membership) {
          throw new ForbiddenException(
            'Assigned doctor has no active membership in the destination organisation',
          );
        }
      } else if (patient.doctorId) {
        const membership = await membershipRepo.findOne({
          where: {
            doctorId: patient.doctorId,
            organizationId,
            membershipStatus: 'active',
          },
        });
        if (!membership) {
          throw new ForbiddenException(
            'Assigned doctor has no active membership in the requested organisation',
          );
        }
      }

      patient.organizationId = organizationId;
      return patientRepo.save(patient);
    });
  }

  /**
   * Hospital admin may manage a doctor only when that doctor has an active membership
   * in the admin's organisation. Super admin unrestricted.
   * `allowSuspended` is for moving patients away from a suspended doctor.
   */
  async assertAdminManagesDoctor(
    actor: User,
    doctorUserId: string,
    { allowSuspended = false }: { allowSuspended?: boolean } = {},
  ): Promise<void> {
    if (actor.role === 'super_admin') return;
    if (actor.role !== 'admin' || !actor.organizationId) {
      throw new ForbiddenException('Administrator access required');
    }
    const rows = await this.memberships.find({
      where: { doctorId: doctorUserId, organizationId: actor.organizationId },
    });
    if (rows.length === 0) {
      throw new ForbiddenException('You cannot manage doctors outside your organisation');
    }
    const statuses = rows.map((row) => row.membershipStatus);
    if (statuses.includes('active')) return;
    const suspended = statuses.includes('suspended');
    if (suspended && allowSuspended) return;
    throw new ForbiddenException(
      `This doctor's membership in your organisation ${suspended ? 'is suspended' : 'has ended'}`,
    );
  }

  async listMyOrganizations(doctorUserId: string): Promise<DoctorOrganizationMembershipView[]> {
    const rows = await this.memberships.find({
      where: { doctorId: doctorUserId },
      relations: ['organization'],
      order: { isPrimary: 'DESC', joinedAt: 'ASC' },
    });
    return rows.map((row) => this.toMembershipView(row));
  }

  async listActiveMembershipsForDoctor(doctorUserId: string): Promise<DoctorOrganizationMembershipView[]> {
    const rows = await this.memberships.find({
      where: { doctorId: doctorUserId, membershipStatus: 'active' },
      relations: ['organization'],
      order: { isPrimary: 'DESC', joinedAt: 'ASC' },
    });
    return rows.map((row) => this.toMembershipView(row));
  }

  /**
   * Changes which membership is primary for the doctor / legacy users.organization_id.
   * Must never modify patients.organization_id.
   */
  async setPrimary(doctorUserId: string, organizationId: string): Promise<DoctorOrganizationMembershipView[]> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(DoctorOrganizationMembership);
      await lockDoctorOrganizationAnchors(manager, { doctorIds: [doctorUserId], organizationIds: [organizationId] });
      const allMemberships = await repo.find({ where: { doctorId: doctorUserId } });
      await lockDoctorOrganizationMemberships(manager, allMemberships.map((row) => ({ doctorId: doctorUserId, organizationId: row.organizationId })));
      const target = await repo.findOne({
        where: { doctorId: doctorUserId, organizationId, membershipStatus: 'active' },
        relations: ['organization'],
      });
      if (!target) {
        throw new NotFoundException('Active membership not found for that organisation');
      }
      await repo
        .createQueryBuilder()
        .update(DoctorOrganizationMembership)
        .set({ isPrimary: false })
        .where('doctor_id = :doctorId AND membership_status = :status', {
          doctorId: doctorUserId,
          status: 'active',
        })
        .execute();
      target.isPrimary = true;
      await repo.save(target);

      await this.syncLegacyOrganizationId(manager, doctorUserId);

      const rows = await repo.find({
        where: { doctorId: doctorUserId },
        relations: ['organization'],
        order: { isPrimary: 'DESC', joinedAt: 'ASC' },
      });
      return rows.map((row) => this.toMembershipView(row));
    });
  }

  /**
   * Validates that the doctor has an active membership for the given organisation.
   * Used for every X-Organization-Id scoped operation.
   */
  async assertActiveMembership(doctorUserId: string, organizationId: string): Promise<DoctorOrganizationMembership> {
    const membership = await this.memberships.findOne({
      where: { doctorId: doctorUserId, organizationId, membershipStatus: 'active' },
      relations: ['organization'],
    });
    // Membership rows outlive a deleted organization; they must not grant scope to it.
    if (!membership?.organization) {
      throw new ForbiddenException('No active membership for the requested organisation');
    }
    return membership;
  }

  async listOrganizationMemberships(
    actor: User,
    organizationId: string,
  ): Promise<DoctorOrganizationMembershipView[]> {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only hospital administrators can view organisation memberships');
    }
    assertSameOrganization(actor, organizationId);
    const rows = await this.memberships.find({
      where: { organizationId },
      relations: ['organization', 'doctor'],
      order: { membershipStatus: 'ASC', joinedAt: 'ASC' },
    });
    return rows.map((row) => this.toMembershipView(row));
  }

  async inviteDoctor(
    actor: User,
    organizationId: string,
    dto: InviteDoctorDto,
  ): Promise<{ invitation: DoctorOrganizationInvitationView; emailSent: boolean }> {
    this.assertAdminCanManageOrg(actor, organizationId);
    const org = await this.orgs.findOne({ where: { id: organizationId } });
    if (!org) throw new NotFoundException('Organisation not found');

    const doctor = await this.doctors.findOne({
      where: { userId: dto.doctorId },
      relations: ['user'],
    });
    if (!doctor || doctor.user.role !== 'doctor') {
      throw new NotFoundException('Doctor not found');
    }

    const rawToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + this.inviteTtlHours() * 60 * 60 * 1000);

    let invitation: DoctorOrganizationInvitation;
    try {
      invitation = await this.dataSource.transaction(async (manager) => {
        const membershipRepo = manager.getRepository(DoctorOrganizationMembership);
        const inviteRepo = manager.getRepository(DoctorOrganizationInvitation);
        await lockDoctorOrganizationAnchors(manager, { doctorIds: [doctor.userId], organizationIds: [organizationId] });
        await lockDoctorOrganizationMemberships(manager, [{ doctorId: doctor.userId, organizationId }]);

        const existingMemberships = await membershipRepo.find({
          where: { doctorId: doctor.userId, organizationId },
          order: { createdAt: 'DESC' },
        });
        if (existingMemberships.some((row) => row.membershipStatus === 'active')) {
          throw new ConflictException('Doctor already has an active membership with this organisation');
        }
        if (existingMemberships.some((row) => row.membershipStatus === 'suspended')) {
          throw new ConflictException(
            'A suspended membership must be explicitly resolved before inviting this doctor again',
          );
        }

        await inviteRepo.update(
          { doctorId: doctor.userId, organizationId, status: 'pending' },
          { status: 'revoked', resolvedAt: new Date() },
        );

        return inviteRepo.save(
          inviteRepo.create({
            doctorId: doctor.userId,
            organizationId,
            invitedByUserId: actor.id,
            tokenHash: hashToken(rawToken),
            status: 'pending',
            expiresAt,
            resolvedAt: null,
          }),
        );
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('A pending invitation already exists for this doctor and organisation');
      }
      throw err;
    }

    // Single authenticated acceptance page — membership is never activated by opening the link.
    const inviteUrl = mailLink(this.config, '/org-invitation', rawToken);
    let emailSent = false;
    try {
      emailSent = await this.mail.send({
        to: doctor.user.email,
        subject: `Invitation to join ${org.name} on Kandela`,
        ...renderMail(this.config, {
          preview: `${org.name} has invited you to join them.`,
          heading: `Join ${org.name}`,
          greeting: `Hello ${doctor.user.name},`,
          paragraphs: [
            `${org.name} has invited you to join them on Kandela. Sign in with your doctor account, then accept or decline.`,
          ],
          details: [
            { label: 'Hospital', value: org.name },
            { label: 'Your account', value: doctor.user.email },
          ],
          action: { label: 'Review invitation', url: inviteUrl },
          notes: ['Opening this link does not accept the invitation.'],
        }),
      });
    } catch {
      emailSent = false;
    }

    return {
      invitation: await this.toInvitationView(invitation, doctor.user.name, org.name),
      emailSent,
    };
  }

  /**
   * Public preview — never activates membership. Omits token material.
   */
  async previewInvitationByToken(token: string): Promise<DoctorOrganizationInvitationView> {
    const tokenHash = hashToken(token.trim());
    const invitation = await this.invitations.findOne({
      where: { tokenHash },
      relations: ['organization', 'doctor', 'doctor.user'],
    });
    if (!invitation) {
      throw new NotFoundException('Invitation link is invalid');
    }
    await this.persistExpiredIfNeeded(this.invitations, invitation);
    if (invitation.status === 'expired' || invitation.expiresAt.getTime() < Date.now()) {
      throw new GoneException('This invitation has expired');
    }
    if (invitation.status === 'revoked') {
      throw new GoneException('This invitation has been revoked');
    }
    return this.toInvitationView(
      invitation,
      invitation.doctor?.user?.name ?? '',
      invitation.organization?.name ?? '',
    );
  }

  /**
   * Accept only when the authenticated doctor is the intended invitee.
   * Opening the link alone never activates membership.
   */
  async acceptInvitationByToken(
    actor: User,
    token: string,
  ): Promise<DoctorOrganizationMembershipView> {
    this.assertAuthenticatedInvitee(actor);
    const tokenHash = hashToken(token.trim());
    return this.dataSource.transaction(async (manager) => {
      const inviteRepo = manager.getRepository(DoctorOrganizationInvitation);
      const membershipRepo = manager.getRepository(DoctorOrganizationMembership);
      // Discover invitation identity without a row lock, then serialize missing membership rows.
      const discovered = await inviteRepo.findOne({ where: { tokenHash }, relations: ['doctor', 'organization'] });
      if (!discovered) throw new NotFoundException('Invitation not found');
      this.assertInviteeMatches(actor, discovered);
      await lockDoctorOrganizationAnchors(manager, {
        doctorIds: [discovered.doctorId], organizationIds: [discovered.organizationId],
      });
      await lockDoctorOrganizationMemberships(manager, [{ doctorId: discovered.doctorId, organizationId: discovered.organizationId }]);
      const invitation = await this.lockInvitation(inviteRepo, tokenHash);
      this.assertInviteeMatches(actor, invitation);

      if (invitation.status === 'accepted') {
        const existing = await membershipRepo.findOne({
          where: {
            doctorId: invitation.doctorId,
            organizationId: invitation.organizationId,
            membershipStatus: 'active',
          },
          relations: ['organization'],
        });
        if (existing) return this.toMembershipView(existing);
      }
      await this.assertInvitationPending(inviteRepo, invitation);

      if (!invitation.organization) {
        throw new NotFoundException('Organisation not found');
      }

      const existingMemberships = await membershipRepo.find({
        where: { doctorId: invitation.doctorId, organizationId: invitation.organizationId },
        order: { createdAt: 'DESC' },
      });
      const activeMemberships = existingMemberships.filter((row) => row.membershipStatus === 'active');
      const suspendedMemberships = existingMemberships.filter((row) => row.membershipStatus === 'suspended');
      if (activeMemberships.length > 1 || suspendedMemberships.length > 0) {
        throw new ConflictException(
          suspendedMemberships.length > 0
            ? 'A suspended membership must be explicitly resolved before this invitation can be accepted'
            : 'Membership data requires review before this invitation can be accepted',
        );
      }

      if (activeMemberships.length === 1) {
        invitation.status = 'accepted';
        invitation.resolvedAt = new Date();
        await inviteRepo.save(invitation);
        await this.syncLegacyOrganizationId(manager, invitation.doctorId);
        const withOrg = await membershipRepo.findOne({
          where: { id: activeMemberships[0].id },
          relations: ['organization'],
        });
        return this.toMembershipView(withOrg!);
      }

      const activeCount = await membershipRepo.count({
        where: { doctorId: invitation.doctorId, membershipStatus: 'active' },
      });
      const membership = await membershipRepo.save(
        membershipRepo.create({
          doctorId: invitation.doctorId,
          organizationId: invitation.organizationId,
          membershipStatus: 'active',
          isPrimary: activeCount === 0,
          joinedAt: new Date(),
          endedAt: null,
        }),
      );

      await this.organizationAudit.record(manager, {
        organizationId: invitation.organizationId,
        actorId: actor.id,
        action: 'doctor_membership_created',
        targetEntityType: 'membership',
        targetEntityId: membership.id,
        outcome: 'success',
      });

      invitation.status = 'accepted';
      invitation.resolvedAt = new Date();
      await inviteRepo.save(invitation);

      await this.syncLegacyOrganizationId(manager, invitation.doctorId);

      const withOrg = await membershipRepo.findOne({
        where: { id: membership.id },
        relations: ['organization'],
      });
      return this.toMembershipView(withOrg!);
    });
  }

  async declineInvitationByToken(
    actor: User,
    token: string,
  ): Promise<DoctorOrganizationInvitationView> {
    this.assertAuthenticatedInvitee(actor);
    const tokenHash = hashToken(token.trim());
    return this.dataSource.transaction(async (manager) => {
      const inviteRepo = manager.getRepository(DoctorOrganizationInvitation);
      const invitation = await this.lockInvitation(inviteRepo, tokenHash);
      this.assertInviteeMatches(actor, invitation);
      if (invitation.status === 'declined') {
        return this.toInvitationView(
          invitation,
          invitation.doctor?.user?.name ?? '',
          invitation.organization?.name ?? '',
        );
      }
      await this.assertInvitationPending(inviteRepo, invitation);
      invitation.status = 'declined';
      invitation.resolvedAt = new Date();
      await inviteRepo.save(invitation);
      return this.toInvitationView(
        invitation,
        invitation.doctor?.user?.name ?? '',
        invitation.organization?.name ?? '',
      );
    });
  }

  private assertAuthenticatedInvitee(actor: User): void {
    if (actor.role !== 'doctor') {
      throw new ForbiddenException('Only the invited doctor can respond to this invitation');
    }
  }

  private assertInviteeMatches(actor: User, invitation: DoctorOrganizationInvitation): void {
    if (actor.id !== invitation.doctorId) {
      throw new ForbiddenException(
        'This organisation invitation was issued to a different doctor account',
      );
    }
  }

  /**
   * Keep legacy users.organization_id aligned with the active primary membership.
   * Never grants access by itself. Never mutates patients.organization_id / doctor_id.
   * Does not auto-promote another membership to primary.
   */
  private async syncLegacyOrganizationId(manager: EntityManager, doctorId: string): Promise<void> {
    const membershipRepo = manager.getRepository(DoctorOrganizationMembership);
    const userRepo = manager.getRepository(User);
    const primary = await membershipRepo.findOne({
      where: { doctorId, membershipStatus: 'active', isPrimary: true },
    });
    await userRepo.update({ id: doctorId }, { organizationId: primary?.organizationId ?? null });
  }

  private async lockInvitation(
    inviteRepo: Repository<DoctorOrganizationInvitation>,
    tokenHash: string,
  ): Promise<DoctorOrganizationInvitation> {
    // PostgreSQL rejects FOR UPDATE across the LEFT JOINs that relations produce, so
    // lock the invitation row alone, then load relations in the same transaction.
    const locked = await inviteRepo.findOne({
      where: { tokenHash },
      lock: { mode: 'pessimistic_write' },
    });
    if (!locked) {
      throw new NotFoundException('Invitation link is invalid');
    }
    const invitation = await inviteRepo.findOne({
      where: { id: locked.id },
      relations: ['organization', 'doctor', 'doctor.user'],
    });
    if (!invitation) {
      throw new NotFoundException('Invitation link is invalid');
    }
    return invitation;
  }

  private async persistExpiredIfNeeded(
    inviteRepo: Repository<DoctorOrganizationInvitation>,
    invitation: DoctorOrganizationInvitation,
  ): Promise<void> {
    if (invitation.status === 'pending' && invitation.expiresAt.getTime() < Date.now()) {
      invitation.status = 'expired';
      invitation.resolvedAt = new Date();
      await inviteRepo.save(invitation);
    }
  }

  private async assertInvitationPending(
    inviteRepo: Repository<DoctorOrganizationInvitation>,
    invitation: DoctorOrganizationInvitation,
  ): Promise<void> {
    if (invitation.status === 'revoked') {
      throw new GoneException('This invitation has been revoked');
    }
    await this.persistExpiredIfNeeded(inviteRepo, invitation);
    if (invitation.status === 'expired' || invitation.expiresAt.getTime() < Date.now()) {
      throw new GoneException('This invitation has expired');
    }
    if (invitation.status !== 'pending') {
      throw new ConflictException(`Invitation is already ${invitation.status}`);
    }
  }

  async updateMembershipStatus(
    actor: User,
    organizationId: string,
    doctorId: string,
    dto: UpdateMembershipStatusDto,
  ): Promise<DoctorOrganizationMembershipView> {
    this.assertAdminCanManageOrg(actor, organizationId);
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(DoctorOrganizationMembership);
      await lockDoctorOrganizationAnchors(manager, { doctorIds: [doctorId], organizationIds: [organizationId] });
      await lockDoctorOrganizationMemberships(manager, [{ doctorId, organizationId }]);
      const patientRepo = manager.getRepository(PatientProfile);
      const rows = this.membershipsVisibleTo(actor, await repo.find({
        where: { doctorId, organizationId },
        relations: ['organization', 'doctor'],
        order: { createdAt: 'DESC' },
      }));
      if (rows.length === 0) {
        throw new NotFoundException('Membership not found');
      }

      const activeRows = rows.filter((row) => row.membershipStatus === 'active');
      const suspendedRows = rows.filter((row) => row.membershipStatus === 'suspended');
      if (activeRows.length > 1 || suspendedRows.length > 1 || (activeRows.length && suspendedRows.length)) {
        throw new ConflictException('Membership data requires review before it can be changed');
      }
      const currentMembership = activeRows[0] ?? suspendedRows[0] ?? null;

      if (!currentMembership) {
        const latest = rows[0];
        if (dto.status === 'ended' && latest.membershipStatus === 'ended') {
          return this.toMembershipView(latest);
        }
        throw new ConflictException('Ended memberships cannot be reactivated or changed');
      }

      if (dto.status === currentMembership.membershipStatus) {
        return this.toMembershipView(currentMembership);
      }

      if (dto.status === 'active' && currentMembership.membershipStatus !== 'suspended') {
        throw new ConflictException('Only a suspended membership can be explicitly reactivated');
      }

      if (dto.status === 'suspended' && currentMembership.membershipStatus !== 'active') {
        throw new ConflictException('Only an active membership can be suspended');
      }

      // Suspending cuts access at once and keeps the patients listed under the doctor, so they
      // can be transferred or the doctor reactivated. Only ending needs them moved first.
      if (dto.status === 'ended') {
        const discoveredAssignments = await patientRepo.find({
          where: [
            { doctorId, organizationId },
            { doctorId, organizationId: IsNull() },
          ],
          select: { userId: true },
        });
        const assignments = await lockPatientRows(manager, discoveredAssignments.map((row) => row.userId));
        if (assignments.some((patient) => patient.organizationId == null)) {
          throw new ConflictException(
            'Membership cannot be changed while this doctor has patients with ambiguous organization ownership',
          );
        }
        if (assignments.some((patient) => patient.organizationId === organizationId)) {
          throw new ConflictException(
            'Transfer all of this doctor\'s patients in this organisation before ending the membership',
          );
        }
      }

      const membership = currentMembership;

      if (dto.status === 'ended') {
        membership.membershipStatus = 'ended';
        membership.endedAt = new Date();
        membership.isPrimary = false;
      } else if (dto.status === 'suspended') {
        membership.membershipStatus = 'suspended';
        membership.endedAt = null;
        membership.isPrimary = false;
      } else if (dto.status === 'active') {
        const conflict = await repo.findOne({
          where: { doctorId, organizationId, membershipStatus: 'active' },
        });
        if (conflict && conflict.id !== membership.id) {
          throw new ConflictException('Doctor already has an active membership with this organisation');
        }
        membership.membershipStatus = 'active';
        membership.endedAt = null;
        const activeCount = await repo.count({
          where: { doctorId, membershipStatus: 'active' },
        });
        // If this row was not active, count may include others only.
        if (activeCount === 0) {
          membership.isPrimary = true;
        }
      }

      await repo.save(membership);

      const auditAction = dto.status === 'ended'
        ? 'doctor_membership_ended'
        : dto.status === 'suspended'
          ? 'doctor_membership_suspended'
          : 'doctor_membership_reactivated';
      await this.organizationAudit.record(manager, {
        organizationId,
        actorId: actor.id,
        action: auditAction,
        targetEntityType: 'membership',
        targetEntityId: membership.id,
        outcome: 'success',
        reason: dto.reason ?? null,
      });

      // Ending membership must not delete doctor, patients, prescriptions, or sessions.
      // Patient assignment (patients.doctor_id) / patients.organization_id intentionally untouched.
      // Sync legacy users.organization_id to active primary (or clear when none).
      await this.syncLegacyOrganizationId(manager, doctorId);

      const saved = await repo.findOne({
        where: { id: membership.id },
        relations: ['organization'],
      });
      return this.toMembershipView(saved!);
    });
  }

  /** Called when a doctor is created under an organisation — Wave 2 authoritative membership. */
  async ensureActiveMembership(
    doctorId: string,
    organizationId: string,
    opts: { primary?: boolean; actorId: string },
  ): Promise<void> {
    let membershipSaved = false;
    try {
      await this.dataSource.transaction(async (manager) => {
        const repo = manager.getRepository(DoctorOrganizationMembership);
        await lockDoctorOrganizationAnchors(manager, { doctorIds: [doctorId], organizationIds: [organizationId] });
        await lockDoctorOrganizationMemberships(manager, [{ doctorId, organizationId }]);
        const existingRows = await repo.find({
          where: { doctorId, organizationId },
        });
        const activeRows = existingRows.filter((row) => row.membershipStatus === 'active');
        const suspendedRows = existingRows.filter((row) => row.membershipStatus === 'suspended');
        if (activeRows.length > 1 || suspendedRows.length > 1 || (activeRows.length > 0 && suspendedRows.length > 0)) {
          throw new ConflictException('Membership data requires review before a new membership can be created');
        }
        if (activeRows.length === 1) return;
        if (suspendedRows.length > 0) {
          throw new ConflictException(
            'A suspended membership must be explicitly resolved before a new membership can be created',
          );
        }
        // No FK backs these UUIDs, so recheck both identities under the anchor locks:
        // a doctor deleted while this call waited must not gain a new membership.
        const doctor = await manager.getRepository(DoctorProfile).findOne({ where: { userId: doctorId } });
        if (!doctor) throw new NotFoundException('Doctor not found');
        const organization = await manager.getRepository(Organization).findOne({ where: { id: organizationId } });
        if (!organization) throw new NotFoundException('Organisation not found');
        const activeCount = await repo.count({
          where: { doctorId, membershipStatus: 'active' },
        });
        const created = await repo.save(
          repo.create({
            doctorId,
            organizationId,
            membershipStatus: 'active',
            isPrimary: opts.primary ?? activeCount === 0,
            joinedAt: new Date(),
            endedAt: null,
          }),
        );
        membershipSaved = true;
        await this.organizationAudit.record(manager, {
          organizationId,
          actorId: opts.actorId,
          action: 'doctor_membership_created',
          targetEntityType: 'membership',
          targetEntityId: created.id,
          outcome: 'success',
        });
      });
    } catch (err) {
      if (isUniqueViolation(err) && !membershipSaved) {
        // Concurrent create — treat as success if active row now exists.
        const existing = await this.memberships.findOne({
          where: { doctorId, organizationId, membershipStatus: 'active' },
        });
        if (existing) return;
        throw new ConflictException('Could not create organisation membership');
      }
      throw err;
    }
  }

  /**
   * Deleted doctors' retained memberships are organization-owned history and are
   * never exposed to Super Admin. Rows must be loaded with the doctor relation.
   */
  private membershipsVisibleTo(
    actor: User,
    rows: DoctorOrganizationMembership[],
  ): DoctorOrganizationMembership[] {
    return actor.role === 'super_admin' ? rows.filter((row) => Boolean(row.doctor)) : rows;
  }

  private assertAdminCanManageOrg(actor: User, organizationId: string): void {
    if (actor.role === 'super_admin') return;
    if (actor.role === 'admin') {
      assertSameOrganization(actor, organizationId);
      return;
    }
    throw new ForbiddenException('Only organisation administrators can manage memberships');
  }

  private inviteTtlHours(): number {
    const raw = Number(this.config.get<string>('ORG_INVITE_TTL_HOURS'));
    if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_INVITE_TTL_HOURS;
    return raw;
  }

  private toMembershipView(row: DoctorOrganizationMembership): DoctorOrganizationMembershipView {
    return {
      id: row.id,
      doctorId: row.doctorId,
      organizationId: row.organizationId,
      // `doctor` is null only when it was loaded and the account no longer exists.
      ...(row.doctor === null ? { deletedDoctorLabel: `Deleted doctor · ${row.doctorId}` } : {}),
      organizationName: row.organization?.name ?? `Deleted organization · ${row.organizationId}`,
      organizationCode: row.organization?.code ?? '',
      membershipStatus: row.membershipStatus,
      isPrimary: row.isPrimary,
      joinedAt: row.joinedAt.toISOString(),
      endedAt: row.endedAt ? row.endedAt.toISOString() : null,
    };
  }

  private async toInvitationView(
    invitation: DoctorOrganizationInvitation,
    doctorName: string,
    organizationName: string,
  ): Promise<DoctorOrganizationInvitationView> {
    return {
      id: invitation.id,
      doctorId: invitation.doctorId,
      doctorName,
      organizationId: invitation.organizationId,
      organizationName,
      status: invitation.status,
      expiresAt: invitation.expiresAt.toISOString(),
      createdAt: invitation.createdAt.toISOString(),
    };
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  if (code === '23505') return true;
  const driver = (err as { driverError?: { code?: string } }).driverError;
  return driver?.code === '23505';
}
