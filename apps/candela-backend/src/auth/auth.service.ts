import { createHash, randomBytes, randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcrypt';
import { Response } from 'express';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import { seedAdminUsers } from '../common/admin-seed';
import {
  lockDoctorOrganizationAnchors,
  lockDoctorOrganizationMemberships,
  lockDocIdRequests,
  lockOrganizationAnchors,
  lockPatientRows,
  lockUserAnchors,
} from '../common/doctor-organization-lock';
import { PATIENT_ADVISORY_LOCK_NS, PATIENT_ADVISORY_LOCK_SQL } from '../common/patient-lock';
import { disabledGameIds } from '../common/disabled-games';
import { ALL_MODULE_IDS } from '../common/catalog';
import { ACCESS_MAX_AGE_SEC, clearAuthCookies, REFRESH_COOKIE, REFRESH_MAX_AGE_SEC, setAuthCookies } from '../common/cookies';
import { generateReferralCode } from '../common/referral-code';
import { DocIdService } from '../docid/docid.service';
import { DocIdRequest } from '../entities/docid-request.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { PasswordResetToken, type PasswordTokenPurpose } from '../entities/password-reset-token.entity';
import { GoogleInvitationChallenge } from '../entities/google-invitation-challenge.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { Prescription } from '../entities/prescription.entity';
import { PrescriptionRevision } from '../entities/prescription-revision.entity';
import { EMPLOYEE_INACTIVE_MESSAGE, isInactiveEmployee, isKandelaStaff, loadStaffAccess } from '../common/staff-access';
import { HOSPITAL_PAUSED_MESSAGE, isStaffOfPausedHospital } from '../common/hospital-pause';
import { commitPrescriptionRevision, type LivePrescriptionChange, type PrescriptionRevisionStore } from '../prescriptions/commit-prescription-revision';
import { revisionRecord } from '../prescriptions/revision-record';
import { RefreshToken } from '../entities/refresh-token.entity';
import { User, type UserRole } from '../entities/user.entity';
import { Organization } from '../entities/organization.entity';
import { MailService } from '../mail/mail.service';
import { hoursLabel, mailBaseUrl, mailLink, renderMail } from '../mail/mail-template';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { PatientAssignmentHistoryService } from '../historical-records/patient-assignment-history.service';
import { OrganizationAuditService } from '../historical-records/organization-audit.service';
import { PlatformAuditService } from '../platform-audit/platform-audit.service';
import { LoginAttemptLimiter } from './login-attempt-limiter';
import { decideDoctorPatientOrgAccess } from '../memberships/patient-organization';
import { MembershipsService } from '../memberships/memberships.service';
import { computeTrialEnd, toPatientTrialStatus } from '@candela/shared';
import { GoogleAuthService } from './google-auth.service';
import {
  AcceptGooglePatientInvitationDto,
  AcceptPatientInvitationDto,
  ChangePasswordDto,
  CreateAccountDto,
  CreatePatientDto,
  ForgotPasswordDto,
  GoogleAuthDto,
  LoginDto,
  ResetPasswordDto,
  SignupDto,
} from './dto';

const BCRYPT_ROUNDS = 10;
const DEFAULT_RESET_TTL_HOURS = 1;
const DEFAULT_INVITATION_TTL_HOURS = 72;
const DEFAULT_GOOGLE_ACCEPT_TTL_MINUTES = 15;
const FORGOT_PASSWORD_OK = { ok: true as const };
/** Opaque password-login failure — do not reveal activation / registration state (L4). */
/** The roles each invitation can activate. */
const INVITED_ROLES: Record<Exclude<PasswordTokenPurpose, 'password_reset'>, UserRole[]> = {
  patient_invitation: ['patient'],
  doctor_invitation: ['doctor'],
  admin_invitation: ['admin'],
  employee_invitation: ['employee', 'super_admin'],
};
const INVALID_CREDENTIALS = 'Invalid email or password';

export type PatientInvitationIssueResult = {
  emailSent: boolean;
  expiresAt: string;
};

const loginAttempts = new LoginAttemptLimiter();

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Organization) private readonly orgs: Repository<Organization>,
    @InjectRepository(DoctorProfile) private readonly doctors: Repository<DoctorProfile>,
    @InjectRepository(PatientProfile) private readonly patients: Repository<PatientProfile>,
    @InjectRepository(Prescription) private readonly prescriptions: Repository<Prescription>,
    @InjectRepository(RefreshToken) private readonly refreshTokens: Repository<RefreshToken>,
    @InjectRepository(PasswordResetToken) private readonly passwordResets: Repository<PasswordResetToken>,
    @InjectRepository(GoogleInvitationChallenge)
    private readonly googleInviteChallenges: Repository<GoogleInvitationChallenge>,
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(DocIdService) private readonly docid: DocIdService,
    @Inject(GoogleAuthService) private readonly googleAuth: GoogleAuthService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(DataSource) private readonly dataSource: DataSource,
    @Inject(PatientAssignmentHistoryService)
    private readonly assignmentHistory: PatientAssignmentHistoryService = new PatientAssignmentHistoryService(),
    @Inject(OrganizationAuditService)
    private readonly organizationAudit: OrganizationAuditService = new OrganizationAuditService(),
    @Inject(PlatformAuditService)
    private readonly platformAudit: PlatformAuditService = new PlatformAuditService(),
  ) {}

  async onModuleInit(): Promise<void> {
    await seedAdminUsers(this.users, this.orgs);
  }

  async signup(dto: SignupDto, res: Response) {
    const user = await this.createUser({
      ...dto,
      role: 'patient',
    });
    await this.patients.save(
      this.patients.create({
        userId: user.id,
        doctorId: null,
        organizationId: null,
        origin: 'self_signup',
        accountActivatedAt: new Date(),
      }),
    );
    return this.issueSession(user, res);
  }

  async login(dto: LoginDto, res: Response, address = '') {
    const email = dto.email.trim().toLowerCase();
    // Counted for unknown emails too, so the limit does not reveal which accounts exist.
    const waitSeconds = loginAttempts.begin(email, address);
    if (waitSeconds !== null) {
      res.setHeader('Retry-After', String(waitSeconds));
      const minutes = Math.ceil(waitSeconds / 60);
      throw new HttpException(
        `Too many failed sign-in attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const user = await this.users.findOne({ where: { email } });
    // L4: identical external response for missing / unactivated / Google-only / wrong password.
    if (!user?.passwordHash) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    loginAttempts.succeed(email, address);
    return this.issueSession(user, res);
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.users.findOne({ where: { email } });
    // Unactivated (null password) and missing accounts: same opaque OK response.
    if (!user?.passwordHash) {
      return FORGOT_PASSWORD_OK;
    }

    await this.sendPasswordReset(user);
    return FORGOT_PASSWORD_OK;
  }

  /** For an account that already has a password. Earlier links stop working. */
  async sendPasswordReset(user: User): Promise<{ emailSent: boolean }> {
    if (!user.passwordHash) {
      throw new ConflictException('This account has no password to reset.');
    }
    await this.passwordResets.update(
      { userId: user.id, purpose: 'password_reset', usedAt: IsNull() },
      { usedAt: new Date() },
    );

    const rawToken = randomBytes(32).toString('hex');
    const ttlHours = this.resetTtlHours();
    await this.passwordResets.save(
      this.passwordResets.create({
        userId: user.id,
        tokenHash: hashToken(rawToken),
        purpose: 'password_reset',
        expiresAt: new Date(Date.now() + ttlHours * 60 * 60 * 1000),
        usedAt: null,
      }),
    );

    const resetUrl = mailLink(this.config, '/reset-password', rawToken);
    let emailSent = false;
    try {
      emailSent = await this.mail.send({
        to: user.email,
        subject: 'Reset your Kandela password',
        ...renderMail(this.config, {
          preview: 'Choose a new password for your Kandela account.',
          heading: 'Reset your password',
          greeting: `Hello ${user.name},`,
          paragraphs: ['We received a request to reset the password for your Kandela account. Choose a new one below.'],
          action: { label: 'Reset password', url: resetUrl },
          notes: [
            `This link works once and expires in ${hoursLabel(ttlHours)}. If you asked more than once, use the newest email.`,
            'If you did not request this, ignore this email. Your password stays the same.',
          ],
        }),
      });
    } catch {
      emailSent = false;
    }

    if (!emailSent && (this.config.get<string>('MAIL_TRANSPORT') || 'log').trim().toLowerCase() === 'log') {
      console.log('[mail] Password reset link (MAIL_TRANSPORT=log)');
      console.log(resetUrl);
    }

    return { emailSent };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = hashToken(dto.token.trim());
    const row = await this.passwordResets.findOne({ where: { tokenHash } });
    if (
      !row ||
      row.purpose !== 'password_reset' ||
      row.usedAt != null ||
      row.expiresAt.getTime() < Date.now()
    ) {
      throw new BadRequestException('This reset link is invalid or has expired');
    }

    const user = await this.users.findOne({ where: { id: row.userId } });
    // Invitation tokens / unactivated accounts must not be activated via reset.
    if (!user?.passwordHash) {
      throw new BadRequestException('This reset link is invalid or has expired');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    await this.dataSource.transaction(async (manager) => {
      await lockUserAnchors(manager, [user.id]);
      const lockedRow = await manager.getRepository(PasswordResetToken).findOne({
        where: { id: row.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedRow || lockedRow.usedAt != null || lockedRow.expiresAt.getTime() < Date.now()) {
        throw new BadRequestException('This reset link is invalid or has expired');
      }
      await this.replacePassword(manager, user.id, passwordHash);
    });
    return { ok: true };
  }

  async changePassword(user: User, dto: ChangePasswordDto, res: Response) {
    if (!user.passwordHash) {
      throw new ConflictException('Your account signs in with Google and has no password to change');
    }
    // 400, not 401: clients treat 401 as an expired session.
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException('Your current password is incorrect');
    }
    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException('Choose a password that is different from your current one');
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    return this.issueSession(user, res, async (manager, current) => {
      current.sessionVersion = await this.replacePassword(manager, current.id, passwordHash);
    });
  }

  async loginWithGoogle(dto: GoogleAuthDto, res: Response) {
    let profile;
    if (dto.idToken) {
      profile = await this.googleAuth.verifyIdToken(dto.idToken);
    } else if (dto.accessToken) {
      profile = await this.googleAuth.verifyAccessToken(dto.accessToken);
    } else {
      throw new UnauthorizedException('Missing Google token');
    }

    const byGoogle = await this.users.findOne({ where: { googleId: profile.googleId } });
    const byEmail = byGoogle
      ? null
      : await this.users.findOne({ where: { email: profile.email } });
    let user = byGoogle ?? byEmail;

    // Pending doctor-created invitee: Google auth succeeds, but no Candela session yet.
    if (user && user.role === 'patient') {
      const patient = await this.patients.findOne({
        where: { userId: user.id },
        relations: ['doctor', 'doctor.user', 'organization'],
      });
      if (patient && patient.origin === 'doctor_created' && !patient.accountActivatedAt) {
        if (user.email.trim().toLowerCase() !== profile.email) {
          throw new UnauthorizedException(
            "This Google account's email does not match the address your clinic invited. Sign in with the invited Google account.",
          );
        }
        if (user.googleId && user.googleId !== profile.googleId) {
          throw new ConflictException(
            'This Kandela account is linked to a different Google account. Use that Google account, or ask your clinic for help.',
          );
        }
        const otherWithSub = await this.users.findOne({ where: { googleId: profile.googleId } });
        if (otherWithSub && otherWithSub.id !== user.id) {
          throw new ConflictException(
            'This Google account is already linked to a different Kandela user. Use another Google account, or contact support.',
          );
        }
        return this.beginGoogleInvitationAcceptance(user, patient, profile);
      }
    }

    let isNewUser = false;
    let linkGoogle: ((manager: EntityManager, current: User) => Promise<void>) | undefined;
    if (!user) {
      isNewUser = true;
      user = await this.users.save(
        this.users.create({
          email: profile.email,
          name: profile.name,
          googleId: profile.googleId,
          passwordHash: null,
          phone: null,
          role: 'patient',
        }),
      );
      await this.patients.save(
        this.patients.create({
          userId: user.id,
          doctorId: null,
          organizationId: null,
          origin: 'self_signup',
          accountActivatedAt: new Date(),
        }),
      );
    } else if (!user.googleId) {
      const taken = await this.users.findOne({ where: { googleId: profile.googleId } });
      if (taken && taken.id !== user.id) {
        throw new ConflictException(
          'This Google account is already linked to a different Kandela user. Use another Google account, or contact support.',
        );
      }
      linkGoogle = async (manager, current) => {
        if (current.googleId && current.googleId !== profile.googleId) {
          throw new ConflictException(
            'This Kandela account is linked to a different Google account. Use that Google account, or contact support.',
          );
        }
        await manager.getRepository(User).update({ id: current.id }, { googleId: profile.googleId });
      };
    } else if (user.googleId !== profile.googleId) {
      throw new ConflictException(
        'This Kandela account is linked to a different Google account. Use that Google account, or contact support.',
      );
    }

    const session = await this.issueSession(user, res, linkGoogle);
    return {
      ...session,
      isNewUser,
    };
  }

  async refresh(refreshToken: string | undefined, res: Response) {
    if (!refreshToken) {
      throw new UnauthorizedException('Not signed in');
    }
    const tokenHash = hashToken(refreshToken);
    const stored = await this.refreshTokens.findOne({
      where: { tokenHash },
      relations: ['user'],
    });
    if (!stored || stored.revokedAt || stored.expiresAt.getTime() < Date.now()) {
      clearAuthCookies(res);
      throw new UnauthorizedException('Session expired');
    }
    try {
      return await this.issueSession(stored.user, res, async (manager) => {
        await manager.getRepository(RefreshToken).update({ id: stored.id }, { revokedAt: new Date() });
      });
    } catch (err) {
      if (err instanceof UnauthorizedException) clearAuthCookies(res);
      throw err;
    }
  }

  async logout(refreshToken: string | undefined, res: Response) {
    if (refreshToken) {
      const tokenHash = hashToken(refreshToken);
      await this.refreshTokens.update({ tokenHash }, { revokedAt: new Date() });
    }
    clearAuthCookies(res);
    return { ok: true };
  }

  async getSession(user: User) {
    return this.toSession(user);
  }

  /** Without a password the doctor is emailed a link to set their own. */
  async createDoctor(dto: CreateAccountDto, actorId: string, organizationId: string | null = null) {
    const password = dto.password || null;
    const user = await this.createUser({ ...dto, password, role: 'doctor', organizationId });
    const referralCode = await this.uniqueReferralCode();
    await this.doctors.save(
      this.doctors.create({
        userId: user.id,
        referralCode,
      }),
    );
    if (organizationId) {
      await this.memberships.ensureActiveMembership(user.id, organizationId, { primary: true, actorId });
    }
    const invitation = password
      ? null
      : await this.issueDoctorInvitation(user, await this.organizationName(organizationId));
    return {
      ...this.toPublicUser(user),
      referralCode,
      invitation,
    };
  }

  /** Admins may resend only for a doctor with an active membership in their own organisation. */
  async resendDoctorInvitation(
    actor: User,
    doctorId: string,
    organizationId: string | null,
  ): Promise<PatientInvitationIssueResult> {
    const user = await this.users.findOne({ where: { id: doctorId } });
    const inScope =
      isKandelaStaff(actor) ||
      (organizationId !== null &&
        (await this.dataSource.getRepository(DoctorOrganizationMembership).exists({
          where: { doctorId, organizationId, membershipStatus: 'active' },
        })));
    if (!user || user.role !== 'doctor' || !inScope) {
      throw new NotFoundException('Doctor not found');
    }
    if (user.passwordHash || user.googleId) {
      throw new ConflictException('This doctor has already activated their account. Ask them to sign in instead.');
    }
    return this.issueDoctorInvitation(user, await this.organizationName(organizationId));
  }

  private async organizationName(organizationId: string | null): Promise<string | null> {
    if (!organizationId) return null;
    return (await this.orgs.findOne({ where: { id: organizationId } }))?.name ?? null;
  }

  /**
   * Doctor-created patient. With password: hash + activate immediately (no invite email).
   * Without password: invitation token in one DB transaction, then email after commit (M6).
   * organizationId must be an explicitly validated active membership (X-Organization-Id).
   */
  async createDoctorPatient(doctorUserId: string, dto: CreatePatientDto, organizationId: string) {
    const doctor = await this.doctors.findOne({ where: { userId: doctorUserId } });
    if (!doctor) {
      throw new UnauthorizedException('Doctor profile not found');
    }
    if (!organizationId) {
      throw new BadRequestException('Organisation context is required to create a Spark');
    }

    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();
    const phone = dto.phone.trim();
    const password = dto.password?.trim() || null;
    const activateNow = Boolean(password);
    const rawToken = activateNow ? null : randomBytes(32).toString('hex');
    const ttlHours = this.invitationTtlHours();
    const expiresAt = activateNow ? null : new Date(Date.now() + ttlHours * 60 * 60 * 1000);
    const passwordHash = password ? await bcrypt.hash(password, BCRYPT_ROUNDS) : null;

    let userId: string;
    try {
      userId = await this.dataSource.transaction(async (manager) => {
        await lockDoctorOrganizationAnchors(manager, { doctorIds: [doctorUserId], organizationIds: [organizationId] });
        await lockDoctorOrganizationMemberships(manager, [{ doctorId: doctorUserId, organizationId }]);
        const activeMembership = await manager.getRepository(DoctorOrganizationMembership).findOne({
          where: { doctorId: doctorUserId, organizationId, membershipStatus: 'active' },
        });
        if (!activeMembership) throw new ForbiddenException('No active membership for the requested organisation');
        const userRepo = manager.getRepository(User);
        const patientRepo = manager.getRepository(PatientProfile);
        const tokenRepo = manager.getRepository(PasswordResetToken);

        const existing = await userRepo.findOne({ where: { email } });
        if (existing) {
          throw new ConflictException('An account with this email already exists');
        }

        const user = await userRepo.save(
          userRepo.create({
            email,
            passwordHash,
            name,
            phone,
            role: 'patient',
            organizationId: null,
          }),
        );

        await patientRepo.save(
          patientRepo.create({
            userId: user.id,
            doctorId: doctor.userId,
            organizationId,
            origin: 'doctor_created',
            accountActivatedAt: activateNow ? new Date() : null,
          }),
        );

        if (!activateNow && rawToken && expiresAt) {
          await tokenRepo.update(
            { userId: user.id, purpose: 'patient_invitation', usedAt: IsNull() },
            { usedAt: new Date() },
          );
          await tokenRepo.save(
            tokenRepo.create({
              userId: user.id,
              tokenHash: hashToken(rawToken),
              purpose: 'patient_invitation',
              expiresAt,
              usedAt: null,
            }),
          );
        }

        return user.id;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('An account with this email already exists');
      }
      throw err;
    }

    const patient = await this.toPatientSummary(userId);
    if (!patient) {
      throw new NotFoundException('Spark not found');
    }

    if (activateNow) {
      return {
        patient,
        invitation: null,
        activated: true,
      };
    }

    const user = await this.users.findOne({ where: { id: userId } });
    if (!user || !rawToken || !expiresAt) {
      throw new NotFoundException('Spark not found');
    }

    // Email only after commit — never send a token that is not durable.
    const emailSent = await this.sendPatientInvitationEmail(user, rawToken, ttlHours);
    return {
      patient,
      invitation: { emailSent, expiresAt: expiresAt.toISOString() } satisfies PatientInvitationIssueResult,
      activated: false,
    };
  }

  /**
   * Resend patient invitation. Invalidates outstanding patient_invitation tokens only.
   * Doctor: assigned + active membership in patient.organization_id.
   * Admin: patient.organization_id === admin.organization_id.
   * Super admin: any unactivated patient.
   */
  async resendPatientInvitation(actor: User, patientId: string): Promise<PatientInvitationIssueResult> {
    const patient = await this.patients.findOne({
      where: { userId: patientId },
      relations: ['user'],
    });
    if (!patient?.user || patient.user.role !== 'patient') {
      throw new NotFoundException('Spark not found');
    }
    await this.assertCanManagePatientInvitation(actor, patient);

    if (patient.accountActivatedAt) {
      throw new ConflictException(
        'This Spark has already activated their account. Ask them to sign in instead of resending the invitation.',
      );
    }

    return this.issuePatientInvitation(patient.user);
  }

  /**
   * Public invitation acceptance — sets the first password for an invited patient, doctor, hospital admin or employee.
   * Strictly invitation purposes; never accepts password_reset tokens.
   */
  async acceptPatientInvitation(dto: AcceptPatientInvitationDto): Promise<{ ok: true }> {
    const tokenHash = hashToken(dto.token.trim());

    await this.dataSource.transaction(async (manager) => {
      const tokenRepo = manager.getRepository(PasswordResetToken);
      const userRepo = manager.getRepository(User);
      const patientRepo = manager.getRepository(PatientProfile);

      const row = await tokenRepo.findOne({
        where: { tokenHash },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !row ||
        row.purpose === 'password_reset' ||
        row.usedAt != null ||
        row.expiresAt.getTime() < Date.now()
      ) {
        throw new BadRequestException(
          'This invitation link is invalid or has expired. Ask your clinic to send a new invitation.',
        );
      }

      const user = await userRepo.findOne({
        where: { id: row.userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user || !INVITED_ROLES[row.purpose].includes(user.role)) {
        throw new BadRequestException(
          'This invitation link is invalid or has expired. Ask your clinic to send a new invitation.',
        );
      }

      if (row.purpose !== 'patient_invitation') {
        if (user.passwordHash) {
          throw new ConflictException('This account is already activated. Sign in with your password.');
        }
        user.passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
        await userRepo.save(user);
        await tokenRepo.update(
          { userId: user.id, purpose: row.purpose, usedAt: IsNull() },
          { usedAt: new Date() },
        );
        return;
      }

      const patient = await patientRepo.findOne({
        where: { userId: user.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!patient) {
        throw new BadRequestException(
          'This invitation link is invalid or has expired. Ask your clinic to send a new invitation.',
        );
      }
      if (patient.accountActivatedAt) {
        throw new ConflictException(
          'This account is already activated. Sign in with your password or Continue with Google.',
        );
      }

      user.passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
      await userRepo.save(user);

      patient.accountActivatedAt = new Date();
      await patientRepo.save(patient);

      row.usedAt = new Date();
      await tokenRepo.save(row);
      await tokenRepo.update(
        { userId: user.id, purpose: 'patient_invitation', usedAt: IsNull() },
        { usedAt: new Date() },
      );
      await manager.getRepository(GoogleInvitationChallenge).update(
        { userId: user.id, usedAt: IsNull() },
        { usedAt: new Date() },
      );
    });

    return { ok: true };
  }

  /**
   * H2 Option C — after Google identity is validated for a pending invitee,
   * patient explicitly accepts. Links Google, consumes invitation, activates, then sessions.
   */
  async acceptGooglePatientInvitation(
    dto: AcceptGooglePatientInvitationDto,
    res: Response,
  ) {
    const tokenHash = hashToken(dto.acceptanceToken.trim());
    let userId: string | null = null;

    await this.dataSource.transaction(async (manager) => {
      const challengeRepo = manager.getRepository(GoogleInvitationChallenge);
      const tokenRepo = manager.getRepository(PasswordResetToken);
      const userRepo = manager.getRepository(User);
      const patientRepo = manager.getRepository(PatientProfile);

      const challenge = await challengeRepo.findOne({
        where: { tokenHash },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !challenge ||
        challenge.usedAt != null ||
        challenge.expiresAt.getTime() < Date.now()
      ) {
        throw new BadRequestException(
          'Your Google invitation confirmation expired. Sign in with Google again to continue.',
        );
      }

      const invitation = await tokenRepo.findOne({
        where: { id: challenge.invitationTokenId },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !invitation ||
        invitation.purpose !== 'patient_invitation' ||
        invitation.usedAt != null ||
        invitation.expiresAt.getTime() < Date.now() ||
        invitation.userId !== challenge.userId
      ) {
        throw new BadRequestException(
          'This invitation is no longer valid. Ask your clinic to send a new invitation, then try Continue with Google again.',
        );
      }

      const user = await userRepo.findOne({
        where: { id: challenge.userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user || user.role !== 'patient') {
        throw new BadRequestException(
          'Your Google invitation confirmation expired. Sign in with Google again to continue.',
        );
      }
      if (user.email.trim().toLowerCase() !== challenge.googleEmail) {
        throw new UnauthorizedException(
          "This confirmation no longer matches your account email. Sign in with Google again.",
        );
      }

      const patient = await patientRepo.findOne({
        where: { userId: user.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!patient || patient.origin !== 'doctor_created') {
        throw new BadRequestException(
          'Your Google invitation confirmation expired. Sign in with Google again to continue.',
        );
      }
      if (patient.accountActivatedAt) {
        throw new ConflictException(
          'This account is already activated. Sign in with Continue with Google.',
        );
      }

      const otherWithSub = await userRepo.findOne({
        where: { googleId: challenge.googleSub },
      });
      if (otherWithSub && otherWithSub.id !== user.id) {
        throw new ConflictException(
          'This Google account is already linked to a different Kandela user. Use another Google account, or contact support.',
        );
      }
      if (user.googleId && user.googleId !== challenge.googleSub) {
        throw new ConflictException(
          'This Kandela account is linked to a different Google account. Use that Google account, or contact support.',
        );
      }

      user.googleId = challenge.googleSub;
      await userRepo.save(user);

      patient.accountActivatedAt = new Date();
      await patientRepo.save(patient);

      invitation.usedAt = new Date();
      await tokenRepo.save(invitation);
      await tokenRepo.update(
        { userId: user.id, purpose: 'patient_invitation', usedAt: IsNull() },
        { usedAt: new Date() },
      );

      challenge.usedAt = new Date();
      await challengeRepo.save(challenge);
      await challengeRepo.update(
        { userId: user.id, usedAt: IsNull() },
        { usedAt: new Date() },
      );

      userId = user.id;
    });

    if (!userId) {
      throw new BadRequestException(
        'Could not activate your account. Sign in with Google again, or ask your clinic for a new invitation.',
      );
    }
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException(
        'Could not activate your account. Sign in with Google again, or ask your clinic for a new invitation.',
      );
    }
    return this.issueSession(user, res);
  }

  /**
   * Issues a restricted Google acceptance challenge — no session, cookies, or googleId link.
   */
  private async beginGoogleInvitationAcceptance(
    user: User,
    patient: PatientProfile,
    profile: { googleId: string; email: string; name: string },
  ) {
    const invitation = await this.passwordResets.findOne({
      where: {
        userId: user.id,
        purpose: 'patient_invitation',
        usedAt: IsNull(),
      },
      order: { createdAt: 'DESC' },
    });
    if (!invitation || invitation.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException(
        'Your clinic invitation has expired or is no longer valid. Ask your clinic to resend the invitation, then try Continue with Google again.',
      );
    }

    await this.googleInviteChallenges.update(
      { userId: user.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );

    const rawToken = randomBytes(32).toString('hex');
    const ttlMinutes = this.googleAcceptTtlMinutes();
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
    await this.googleInviteChallenges.save(
      this.googleInviteChallenges.create({
        tokenHash: hashToken(rawToken),
        userId: user.id,
        invitationTokenId: invitation.id,
        googleSub: profile.googleId,
        googleEmail: profile.email,
        expiresAt,
        usedAt: null,
      }),
    );

    return {
      status: 'invitation_acceptance_required' as const,
      acceptanceToken: rawToken,
      invitation: {
        email: user.email,
        patientName: user.name,
        doctorName: patient.doctor?.user?.name ?? null,
        organizationName: patient.organization?.name ?? null,
        invitationExpiresAt: invitation.expiresAt.toISOString(),
      },
      message:
        'Your clinic invited you to Kandela. Confirm below to finish activating your account with Google.',
    };
  }

  private googleAcceptTtlMinutes(): number {
    const raw = Number(this.config.get<string>('GOOGLE_INVITATION_ACCEPT_TTL_MINUTES'));
    if (Number.isFinite(raw) && raw > 0 && raw <= 120) {
      return Math.floor(raw);
    }
    return DEFAULT_GOOGLE_ACCEPT_TTL_MINUTES;
  }

  async listDoctors(organizationId: string | null = null) {
    const doctors = await this.doctors.find({
      where: organizationId === null ? {} : { organizationMemberships: { organizationId } },
      relations: ['user', 'user.organization', 'organizationMemberships', 'organizationMemberships.organization'],
      order: { referralCode: 'ASC' },
    });
    return doctors.map((d) => {
      const orgMemberships = organizationId !== null
        ? (d.organizationMemberships ?? []).filter((m) => m.organizationId === organizationId)
        : [];
      const activeMemberships = orgMemberships.filter((m) => m.membershipStatus === 'active');
      const suspendedMemberships = orgMemberships.filter((m) => m.membershipStatus === 'suspended');
      const latestMembership =
        activeMemberships[0] ??
        suspendedMemberships[0] ??
        orgMemberships.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      const primary =
        (d.organizationMemberships ?? []).find((m) => m.isPrimary && m.membershipStatus === 'active') ??
        (d.organizationMemberships ?? []).find((m) => m.membershipStatus === 'active');
      return {
        ...this.toPublicUser(d.user),
        referralCode: d.referralCode,
        invitationPending: Boolean(d.user) && !d.user.passwordHash && !d.user.googleId,
        organizationName: organizationId !== null
          ? latestMembership?.organization?.name ?? null
          : primary?.organization?.name ?? d.user?.organization?.name ?? null,
        ...(organizationId !== null && latestMembership
          ? {
              organizationMembershipStatus: latestMembership.membershipStatus,
              organizationMembershipJoinedAt: latestMembership.joinedAt.toISOString(),
              organizationMembershipEndedAt: latestMembership.endedAt?.toISOString() ?? null,
              organizationMembershipNeedsReview:
                activeMemberships.length > 1 ||
                suspendedMemberships.length > 1 ||
                (activeMemberships.length > 0 && suspendedMemberships.length > 0),
            }
          : {}),
      };
    });
  }

  /**
   * Doctors own their global identity; organisations only manage memberships.
   * No lookup happens here, so the refusal is the same for every ID and role.
   */
  async updateDoctor(): Promise<never> {
    throw new ForbiddenException('Doctors manage their own name, phone, email and password.');
  }

  async deleteDoctor(actor: User, doctorUserId: string) {
    if (actor.role !== 'super_admin') {
      throw new ForbiddenException('Only Super Admin can delete a global doctor account');
    }
    const user = await this.users.findOne({ where: { id: doctorUserId } });
    if (!user || user.role !== 'doctor') {
      throw new NotFoundException('Doctor not found');
    }
    await this.dataSource.transaction(async (manager) => {
      const membershipRepo = manager.getRepository(DoctorOrganizationMembership);
      const patientRepo = manager.getRepository(PatientProfile);
      const requestRepo = manager.getRepository(DocIdRequest);
      const discoverPatients = async () => (await patientRepo.find({
        where: { doctorId: doctorUserId }, select: { userId: true, doctorId: true, organizationId: true },
      }));
      const discoverRequests = async (patientIds: string[]) => requestRepo.find({
        where: [
          { toDoctorId: doctorUserId, status: 'pending' },
          { recipientUserId: doctorUserId, status: 'pending' },
          { fromDoctorId: doctorUserId, status: 'pending' },
          ...(patientIds.length ? [{ patientId: In(patientIds), status: 'pending' as const }] : []),
        ],
        select: {
          id: true, patientId: true, fromDoctorId: true, toDoctorId: true,
          recipientUserId: true, targetOrganizationId: true,
        },
      });

      const initialPatients = await discoverPatients();
      const initialRequests = await discoverRequests(initialPatients.map((row) => row.userId));
      const lockedUserIds = new Set([
        actor.id,
        doctorUserId,
        ...initialPatients.map((row) => row.userId),
        ...initialRequests.flatMap((row) => [row.patientId, row.fromDoctorId, row.toDoctorId, row.recipientUserId]),
      ].filter((id): id is string => Boolean(id)));
      await lockUserAnchors(manager, [...lockedUserIds]);
      const userRepo = manager.getRepository(User);
      const [actorAfterLock, doctorAfterLock] = await Promise.all([
        userRepo.findOne({ where: { id: actor.id } }),
        userRepo.findOne({ where: { id: doctorUserId } }),
      ]);
      if (actorAfterLock?.role !== 'super_admin') {
        throw new ForbiddenException('Only Super Admin can delete a global doctor account');
      }
      if (doctorAfterLock?.role !== 'doctor') throw new NotFoundException('Doctor not found');

      // The deleting doctor anchor serializes membership changes and assignments.
      // Refresh all dependent IDs before taking organization, membership, request,
      // and patient locks. Abort safely if a newly observed identity needs an anchor
      // that was not part of the initial discovery set.
      const memberships = await membershipRepo.find({ where: { doctorId: doctorUserId } });
      const affectedPatients = await discoverPatients();
      const requestsBeforeOrganizationLocks = await discoverRequests(affectedPatients.map((row) => row.userId));
      const refreshedIdentityIds = requestsBeforeOrganizationLocks
        .flatMap((row) => [row.fromDoctorId, row.toDoctorId, row.recipientUserId])
        .filter((id): id is string => Boolean(id));
      if (refreshedIdentityIds.some((id) => !lockedUserIds.has(id))) {
        throw new ConflictException('Doctor deletion request identities changed while acquiring locks. Retry the operation.');
      }
      const organizationIds = [
        ...memberships.map((row) => row.organizationId),
        ...affectedPatients.map((row) => row.organizationId),
        ...requestsBeforeOrganizationLocks.map((row) => row.targetOrganizationId),
      ];
      await lockOrganizationAnchors(manager, organizationIds);
      const pairs = new Map<string, { doctorId: string; organizationId: string }>();
      for (const organizationId of organizationIds.filter((id): id is string => Boolean(id))) {
        for (const doctorId of [doctorUserId, ...requestsBeforeOrganizationLocks.flatMap((row) => [row.fromDoctorId, row.toDoctorId])]) {
          if (doctorId) pairs.set(`${doctorId}:${organizationId}`, { doctorId, organizationId });
        }
        for (const patient of affectedPatients) {
          if (patient.doctorId) pairs.set(`${patient.doctorId}:${organizationId}`, { doctorId: patient.doctorId, organizationId });
        }
      }
      await lockDoctorOrganizationMemberships(manager, [...pairs.values()]);

      const latestPatients = await discoverPatients();
      const latestRequests = await discoverRequests(latestPatients.map((row) => row.userId));
      if (latestRequests.some((row) =>
          (row.fromDoctorId && !lockedUserIds.has(row.fromDoctorId)) ||
          (row.toDoctorId && !lockedUserIds.has(row.toDoctorId)) ||
          (row.recipientUserId && !lockedUserIds.has(row.recipientUserId)))) {
        throw new ConflictException('Doctor deletion request identities changed while acquiring locks. Retry the operation.');
      }
      const requests = await lockDocIdRequests(manager, latestRequests.map((row) => row.id));
      const patientIds = [...new Set([
        ...latestPatients.map((row) => row.userId),
        ...latestRequests.map((row) => row.patientId),
      ])];
      const patients = await lockPatientRows(manager, patientIds);
      const patientById = new Map(patients.map((patient) => [patient.userId, patient]));
      const now = new Date();
      for (const pending of requests) {
        const currentPatientDoctorId = patientById.get(pending.patientId)?.doctorId ?? null;
        const staleSourceOnly = pending.fromDoctorId === doctorUserId &&
          currentPatientDoctorId !== pending.fromDoctorId;
        const affectedByDeletion = pending.toDoctorId === doctorUserId ||
          pending.recipientUserId === doctorUserId ||
          currentPatientDoctorId === doctorUserId ||
          staleSourceOnly;
        if (pending.status === 'pending' && affectedByDeletion) {
          pending.status = 'rejected';
          pending.resolvedAt = now;
          pending.resolutionReason = pending.expiresAt.getTime() < now.getTime()
            ? 'expired'
            : 'global_doctor_deletion';
        }
      }
      if (requests.length) await requestRepo.save(requests);
      const reassignedPatients = patients.filter((patient) => patient.doctorId === doctorUserId);
      for (const patient of reassignedPatients) patient.doctorId = null;
      if (reassignedPatients.length) await patientRepo.save(reassignedPatients);

      // Preserve assignment and organization context before deleting the doctor,
      // which removes the live doctor identity but retains membership rows.
      for (const patient of reassignedPatients) {
        await this.assignmentHistory.record(manager, {
          patientId: patient.userId,
          organizationId: patient.organizationId,
          previousOrganizationId: patient.organizationId,
          newOrganizationId: patient.organizationId,
          previousDoctorId: doctorUserId,
          newDoctorId: null,
          actorId: actorAfterLock.id,
          operationType: 'bulk_unassignment',
          reason: 'Global doctor account deleted by Super Admin',
        });
      }

      // Membership rows outlive the account. End only the live ones so none is left
      // active for a missing doctor; already-ended periods are never rewritten.
      const liveMemberships = memberships.filter((row) => row.membershipStatus !== 'ended');
      for (const membership of liveMemberships) {
        membership.membershipStatus = 'ended';
        membership.endedAt = now;
        membership.isPrimary = false;
      }
      if (liveMemberships.length) await membershipRepo.save(liveMemberships);
      for (const membership of liveMemberships) {
        await this.organizationAudit.record(manager, {
          organizationId: membership.organizationId,
          actorId: actorAfterLock.id,
          action: 'doctor_membership_ended',
          targetEntityType: 'membership',
          targetEntityId: membership.id,
          outcome: 'success',
          reason: 'Global doctor account deleted by Super Admin',
        });
      }

      await this.platformAudit.record(manager, {
        action: 'global_doctor_deleted',
        actorId: actorAfterLock.id,
        targetEntityType: 'doctor',
        targetEntityId: doctorUserId,
        outcome: 'success',
        metadata: { affected_patient_count: reassignedPatients.length },
      });
      await manager.getRepository(RefreshToken).delete({ userId: doctorUserId });
      await manager.getRepository(DoctorProfile).delete({ userId: doctorUserId });
      await manager.getRepository(User).delete({ id: doctorUserId });
    });

    return { success: true, id: doctorUserId };
  }

  async listAllPatients(organizationId: string | null = null) {
    const patients = await this.patients.find({
      where: organizationId === null ? {} : { organizationId },
      relations: [
        'user',
        'organization',
        'doctor',
        'doctor.user',
        'prescriptions',
      ],
      order: { origin: 'ASC' },
    });
    // Org scoping uses authoritative patients.organization_id — not the doctor's memberships.
    return this.attachDocIdMeta(patients.map((p) => this.patientToSummary(p)));
  }

  async listDoctorPatients(doctorUserId: string) {
    const patients = await this.patients.find({
      where: { doctorId: doctorUserId },
      relations: ['user', 'organization', 'doctor', 'doctor.user', 'prescriptions'],
    });
    const accessible: typeof patients = [];
    for (const patient of patients) {
      if (await this.memberships.doctorCanAccessPatient(doctorUserId, patient.userId)) {
        accessible.push(patient);
      }
    }
    return this.attachDocIdMeta(accessible.map((p) => this.patientToSummary(p)));
  }

  async getOwnedPatient(doctorUserId: string, patientId: string) {
    const allowed = await this.memberships.doctorCanAccessPatient(doctorUserId, patientId);
    if (!allowed) {
      return null;
    }
    const patient = await this.patients.findOne({
      where: { userId: patientId, doctorId: doctorUserId },
      relations: ['user', 'organization', 'doctor', 'doctor.user', 'prescriptions'],
    });
    if (!patient) {
      return null;
    }
    const [summary] = await this.attachDocIdMeta([this.patientToSummary(patient)]);
    return summary;
  }

  async addPrescription(doctorUserId: string, patientId: string, moduleId: string, levels: string[] = []) {
    if ((await disabledGameIds(this.dataSource.manager)).includes(moduleId)) {
      throw new ConflictException('Kandela has turned this game off for now, so it cannot be prescribed.');
    }
    return this.changePrescription(doctorUserId, patientId, { moduleId, levels: levels.slice() });
  }

  async setGamesPerDay(doctorUserId: string, patientId: string, gamesPerDay: number) {
    if (!(await this.memberships.doctorCanAccessPatient(doctorUserId, patientId))) return null;
    await this.patients.update({ userId: patientId, doctorId: doctorUserId }, { gamesPerDay });
    return this.getOwnedPatient(doctorUserId, patientId);
  }

  async removePrescription(doctorUserId: string, patientId: string, moduleId: string) {
    return this.changePrescription(doctorUserId, patientId, { moduleId, remove: true });
  }

  private async changePrescription(doctorUserId: string, patientId: string, change: LivePrescriptionChange) {
    const allowed = await this.memberships.doctorCanAccessPatient(doctorUserId, patientId);
    if (!allowed) {
      return null;
    }
    const at = new Date().toISOString();
    let committed: true | null;
    try {
      committed = await this.prescriptions.manager.transaction(async (trx) => {
        const store: PrescriptionRevisionStore = {
          lock: async (id) => {
            await trx.query(PATIENT_ADVISORY_LOCK_SQL, [PATIENT_ADVISORY_LOCK_NS, id]);
          },
          owns: async (id, doctorId) => {
            const patient = await trx.findOne(PatientProfile, { where: { userId: id } });
            if (!patient) return false;
            const membership = patient.organizationId
              ? await trx.findOne(DoctorOrganizationMembership, {
                  where: {
                    doctorId,
                    organizationId: patient.organizationId,
                    membershipStatus: 'active',
                  },
                })
              : null;
            return (
              decideDoctorPatientOrgAccess({
                patientDoctorId: patient.doctorId,
                patientOrganizationId: patient.organizationId,
                callerDoctorId: doctorId,
                callerHasActiveMembershipInPatientOrg: Boolean(membership),
              }).ok === true
            );
          },
          listLive: async (id) => {
            const rows = await trx.find(Prescription, { where: { patientId: id } });
            return rows.map((row) => ({ moduleId: row.moduleId, levels: row.levels || [] }));
          },
          applyLive: async (id, liveChange) => {
            if ('remove' in liveChange) {
              await trx.delete(Prescription, { patientId: id, moduleId: liveChange.moduleId });
              return;
            }
            const existing = await trx.findOne(Prescription, { where: { patientId: id, moduleId: liveChange.moduleId } });
            if (!existing) {
              await trx.save(Prescription, { patientId: id, moduleId: liveChange.moduleId, levels: liveChange.levels });
            } else {
              existing.levels = liveChange.levels;
              await trx.save(Prescription, existing);
            }
          },
          listRevisions: async (id) => {
            const rows = await trx.find(PrescriptionRevision, { where: { patientId: id }, order: { effectiveFrom: 'ASC' } });
            return rows.map((row) => revisionRecord(row));
          },
          closeRevision: async (id, effectiveTo) => {
            await trx.update(PrescriptionRevision, { id }, { effectiveTo: new Date(effectiveTo) });
          },
          insertRevision: async (revision) => {
            await trx.save(PrescriptionRevision, {
              id: revision.id,
              patientId: revision.patientId,
              actorDoctorId: revision.actorDoctorId,
              effectiveFrom: new Date(revision.effectiveFrom),
              effectiveTo: null,
              assignments: revision.assignments,
            });
          },
        };
        return commitPrescriptionRevision(store, { doctorId: doctorUserId, patientId, at, change });
      });
    } catch (err) {
      if (err instanceof Error && (err.message === 'invalid_period' || err.message === 'overlapping_open_revisions')) {
        throw new BadRequestException('Could not record this prescription change');
      }
      throw err;
    }
    if (!committed) return null;
    return this.getOwnedPatient(doctorUserId, patientId);
  }

  private async createUser(input: {
    name: string;
    phone: string;
    email: string;
    password: string | null;
    role: User['role'];
    organizationId?: string | null;
  }): Promise<User> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.users.findOne({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }
    const passwordHash =
      input.password == null ? null : await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    return this.users.save(
      this.users.create({
        email,
        passwordHash,
        name: input.name.trim(),
        phone: input.phone.trim(),
        role: input.role,
        organizationId: input.organizationId ?? null,
      }),
    );
  }

  private async assertCanManagePatientInvitation(actor: User, patient: PatientProfile): Promise<void> {
    if (isKandelaStaff(actor)) return;

    if (actor.role === 'admin') {
      if (!actor.organizationId || patient.organizationId !== actor.organizationId) {
        throw new ForbiddenException(
          'You can only resend invitations for Sparks in your organisation',
        );
      }
      return;
    }

    if (actor.role === 'doctor') {
      const allowed = await this.memberships.doctorCanAccessPatient(actor.id, patient.userId);
      if (!allowed) {
        throw new ForbiddenException('You cannot manage invitations for this Spark');
      }
      return;
    }

    throw new ForbiddenException('Not authorised to manage Spark invitations');
  }

  /**
   * Issues a new patient_invitation token, invalidating prior unused invitation tokens only.
   * Does not invalidate password_reset tokens. Never returns the raw token.
   */
  private async issuePatientInvitation(user: User): Promise<PatientInvitationIssueResult> {
    await this.passwordResets.update(
      { userId: user.id, purpose: 'patient_invitation', usedAt: IsNull() },
      { usedAt: new Date() },
    );

    const rawToken = randomBytes(32).toString('hex');
    const ttlHours = this.invitationTtlHours();
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
    await this.passwordResets.save(
      this.passwordResets.create({
        userId: user.id,
        tokenHash: hashToken(rawToken),
        purpose: 'patient_invitation',
        expiresAt,
        usedAt: null,
      }),
    );

    const emailSent = await this.sendPatientInvitationEmail(user, rawToken, ttlHours);
    return { emailSent, expiresAt: expiresAt.toISOString() };
  }

  private async sendPatientInvitationEmail(
    user: User,
    rawToken: string,
    ttlHours: number,
  ): Promise<boolean> {
    let emailSent = false;
    try {
      emailSent = await this.mail.send({
        to: user.email,
        subject: 'Activate your Kandela account',
        ...renderMail(this.config, {
          preview: 'Set a password to activate your account.',
          heading: 'Activate your account',
          greeting: `Hello ${user.name},`,
          paragraphs: [
            'Your clinician has created a Kandela account for you. Set a password to activate it and sign in.',
          ],
          details: [{ label: 'Sign-in email', value: user.email }],
          action: { label: 'Activate account', url: mailLink(this.config, '/accept-invitation', rawToken) },
          notes: [
            `This link works once and expires in ${hoursLabel(ttlHours)}. Do not share it.`,
            'If you were not expecting this invitation, contact your clinic and ignore this email.',
          ],
        }),
      });
    } catch {
      emailSent = false;
    }

    if (!emailSent && (this.config.get<string>('MAIL_TRANSPORT') || 'log').trim().toLowerCase() === 'log') {
      console.log('[mail] Patient invitation link (MAIL_TRANSPORT=log) — token omitted from logs');
      console.log(`${mailBaseUrl(this.config)}/accept-invitation?token=<redacted>`);
    }

    return emailSent;
  }

  /** Invalidates earlier links, stores a new one, then emails it. */
  private issueDoctorInvitation(user: User, organizationName: string | null): Promise<PatientInvitationIssueResult> {
    return this.issueStaffInvitation(user, 'doctor_invitation', organizationName, {
      subject: 'Activate your Kandela doctor account',
      kind: 'doctor',
      intro: `${organizationName ?? 'Your hospital'} has created a Kandela doctor account for you. Set a password to activate it and sign in.`,
      unexpected: 'If you were not expecting this invitation, contact your hospital and ignore this email.',
    });
  }

  /** Lets a hospital's administrator set their own password. */
  issueAdminInvitation(user: User, organizationName: string): Promise<PatientInvitationIssueResult> {
    if (user.passwordHash || user.googleId) {
      throw new ConflictException('This administrator has already activated their account.');
    }
    return this.issueStaffInvitation(user, 'admin_invitation', organizationName, {
      subject: `Set up ${organizationName} on Kandela`,
      kind: 'administrator',
      intro: `${organizationName} now has a Kandela account, and you are its administrator. Set a password to activate it and add your doctors.`,
      unexpected: 'If you were not expecting this invitation, ignore this email.',
    });
  }

  /** Lets someone who works for Kandela set their own password. */
  issueEmployeeInvitation(user: User): Promise<PatientInvitationIssueResult> {
    if (user.passwordHash || user.googleId) {
      throw new ConflictException('This employee has already activated their account.');
    }
    return this.issueStaffInvitation(user, 'employee_invitation', null, {
      subject: 'Join the Kandela team',
      kind: 'Kandela',
      intro: 'You have been added to the Kandela team. Set a password to activate your account and sign in with this email address.',
      unexpected: 'If you were not expecting this invitation, ignore this email.',
    });
  }

  private async issueStaffInvitation(
    user: User,
    purpose: 'doctor_invitation' | 'admin_invitation' | 'employee_invitation',
    organizationName: string | null,
    copy: { subject: string; kind: string; intro: string; unexpected: string },
  ): Promise<PatientInvitationIssueResult> {
    await this.passwordResets.update(
      { userId: user.id, purpose, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    const rawToken = randomBytes(32).toString('hex');
    const ttlHours = this.invitationTtlHours();
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
    await this.passwordResets.save(
      this.passwordResets.create({
        userId: user.id,
        tokenHash: hashToken(rawToken),
        purpose,
        expiresAt,
        usedAt: null,
      }),
    );

    let emailSent = false;
    try {
      emailSent = await this.mail.send({
        to: user.email,
        subject: copy.subject,
        ...renderMail(this.config, {
          preview: `Set a password to activate your ${copy.kind} account.`,
          heading: `Activate your ${copy.kind} account`,
          greeting: `Hello ${user.name},`,
          paragraphs: [copy.intro],
          details: [
            ...(organizationName ? [{ label: 'Hospital', value: organizationName }] : []),
            { label: 'Sign-in email', value: user.email },
          ],
          action: { label: 'Activate account', url: mailLink(this.config, '/accept-invitation', rawToken) },
          notes: [
            `This link works once and expires in ${hoursLabel(ttlHours)}. Do not share it.`,
            copy.unexpected,
          ],
        }),
      });
    } catch {
      emailSent = false;
    }
    return { emailSent, expiresAt: expiresAt.toISOString() };
  }

  resetTtlHours(): number {
    const raw = Number(this.config.get<string>('PASSWORD_RESET_TTL_HOURS'));
    if (!Number.isFinite(raw) || raw <= 0) {
      return DEFAULT_RESET_TTL_HOURS;
    }
    return raw;
  }

  invitationTtlHours(): number {
    const raw = Number(this.config.get<string>('PATIENT_INVITATION_TTL_HOURS'));
    if (!Number.isFinite(raw) || raw <= 0) {
      return DEFAULT_INVITATION_TTL_HOURS;
    }
    return raw;
  }

  private async uniqueReferralCode(): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const code = generateReferralCode();
      const taken = await this.doctors.findOne({ where: { referralCode: code } });
      if (!taken) {
        return code;
      }
    }
    throw new ConflictException('Could not allocate a unique referral code');
  }

  /** Signs the person out on every device. Their password stays the same. */
  async signOutEverywhere(userId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await lockUserAnchors(manager, [userId]);
      await manager.query('UPDATE users SET session_version = session_version + 1 WHERE id = $1', [userId]);
      await manager.getRepository(RefreshToken).update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
    });
  }

  /**
   * Store a new password and end every existing session: raises the session version,
   * revokes refresh tokens and uses up reset links. Call with the user locked.
   */
  private async replacePassword(manager: EntityManager, userId: string, passwordHash: string): Promise<number> {
    // TypeORM returns [rows, affectedCount] for a raw UPDATE, even with RETURNING.
    const [[updated]]: [Array<{ session_version: number }>, number] = await manager.query(
      `UPDATE users SET password_hash = $2, session_version = session_version + 1
        WHERE id = $1 RETURNING session_version`,
      [userId, passwordHash],
    );
    await manager.getRepository(PasswordResetToken).update(
      { userId, purpose: 'password_reset', usedAt: IsNull() },
      { usedAt: new Date() },
    );
    await manager.getRepository(RefreshToken).update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    return updated.session_version;
  }

  /**
   * `user` must be the row the caller authenticated. It is locked and compared again
   * here, so a password change in between cannot leave a session based on the old one.
   */
  private async issueSession(
    user: User,
    res: Response,
    beforeTokens?: (manager: EntityManager, current: User) => Promise<void>,
  ) {
    const { accessToken, refreshToken } = await this.dataSource.transaction(async (manager) => {
      const current = await manager.getRepository(User).findOne({
        where: { id: user.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !current ||
        current.passwordHash !== user.passwordHash ||
        current.sessionVersion !== user.sessionVersion
      ) {
        throw new UnauthorizedException('Please sign in again');
      }
      if (await isStaffOfPausedHospital(manager, current)) {
        throw new ForbiddenException(HOSPITAL_PAUSED_MESSAGE);
      }
      if (await isInactiveEmployee(manager, current)) {
        throw new ForbiddenException(EMPLOYEE_INACTIVE_MESSAGE);
      }
      await beforeTokens?.(manager, current);
      return this.createTokens(manager, current);
    });
    setAuthCookies(res, accessToken, refreshToken);
    return {
      ...(await this.toSession(user)),
      accessToken,
      refreshToken,
    };
  }

  private async createTokens(manager: EntityManager, user: User) {
    // The access token names its refresh token, so signing out ends both at once.
    const sessionId = randomUUID();
    const accessToken = await this.jwtService.signAsync(
      { sub: user.id, role: user.role, email: user.email, sv: user.sessionVersion, sid: sessionId },
      { expiresIn: ACCESS_MAX_AGE_SEC },
    );
    const refreshToken = randomBytes(32).toString('hex');
    const refreshTokens = manager.getRepository(RefreshToken);
    await refreshTokens.save(
      refreshTokens.create({
        id: sessionId,
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_MAX_AGE_SEC * 1000),
        revokedAt: null,
      }),
    );
    return { accessToken, refreshToken };
  }

  async toSession(user: User) {
    const fullUser = await this.users.findOne({
      where: { id: user.id },
      relations: ['organization'],
    });
    const target = fullUser ?? user;
    const publicUser = this.toPublicUser(target);
    const organization = target.organization
      ? {
          id: target.organization.id,
          name: target.organization.name,
          code: target.organization.code,
        }
      : null;

    if (target.role === 'super_admin' || target.role === 'employee' || target.role === 'admin') {
      return {
        user: publicUser,
        organization,
        doctor: null,
        patient: null,
        staff: target.role === 'employee' ? await loadStaffAccess(this.dataSource.manager, target.id) : null,
        allowedModuleIds: [] as string[],
      };
    }
    if (target.role === 'doctor') {
      const doctor = await this.doctors.findOne({ where: { userId: target.id } });
      return {
        user: publicUser,
        organization,
        doctor: doctor
          ? {
              referralCode: doctor.referralCode,
              hasPassword: target.passwordHash !== null,
              // Version 0 means only that no change has been recorded, not who chose the password.
              suggestPasswordChange: target.passwordHash !== null && target.sessionVersion === 0,
            }
          : null,
        patient: null,
        allowedModuleIds: [] as string[],
        disabledModuleIds: await disabledGameIds(this.dataSource.manager),
      };
    }
    if (target.role === 'patient') {
      let patient = await this.patients.findOne({
        where: { userId: target.id },
        relations: ['doctor', 'doctor.user', 'prescriptions'],
      });
      if (patient) {
        patient = await this.ensurePatientTrialStarted(patient);
      }
      const prescribed = patient?.prescriptions?.map((p) => p.moduleId) ?? [];
      const prescribedLevels =
        patient?.prescriptions?.reduce((acc, p) => {
          acc[p.moduleId] = p.levels || [];
          return acc;
        }, {} as Record<string, string[]>) ?? {};
      const disabledModuleIds = await disabledGameIds(this.dataSource.manager);
      const allowedModuleIds = (!patient?.doctorId ? [...ALL_MODULE_IDS] : prescribed).filter(
        (id) => !disabledModuleIds.includes(id),
      );
      const pendingDocIdRequest = patient
        ? await this.docid.getPendingForPatient(patient.userId)
        : null;
      const previousReferralCodes = patient
        ? await this.docid.listHistoryCodes(patient.userId)
        : [];
      return {
        user: publicUser,
        organization,
        doctor: null,
        patient: patient
          ? {
              origin: patient.origin,
              doctorId: patient.doctorId,
              doctorName: patient.doctor?.user?.name ?? null,
              referralCode: patient.doctor?.referralCode ?? null,
              prescribedModuleIds: prescribed,
              prescribedLevels,
              gamesPerDay: patient.doctorId ? patient.gamesPerDay : null,
              pendingDocIdRequest,
              previousReferralCodes,
              trial: toPatientTrialStatus(patient.trialStartedAt, patient.trialEndsAt),
            }
          : null,
        allowedModuleIds,
        disabledModuleIds,
      };
    }
    return {
      user: publicUser,
      organization,
      doctor: null,
      patient: null,
      allowedModuleIds: [] as string[],
    };
  }

  /**
   * Starts the one-time 7-day trial on first successful session build (login).
   * Atomic conditional UPDATE — concurrent first logins share one window; never resets.
   */
  async ensurePatientTrialStarted(patient: PatientProfile): Promise<PatientProfile> {
    if (patient.trialStartedAt && patient.trialEndsAt) {
      return patient;
    }
    if (typeof this.dataSource?.query !== 'function') {
      return patient;
    }
    const startedAt = new Date();
    const endsAt = computeTrialEnd(startedAt);
    // Only the first writer wins; later writers read the established window.
    // TypeORM returns [rows, affectedCount] for a raw UPDATE, even with RETURNING.
    const [rows]: [Array<{ trial_started_at: Date; trial_ends_at: Date }>, number] = await this.dataSource.query(
      `
        UPDATE patients
        SET trial_started_at = $1, trial_ends_at = $2
        WHERE user_id = $3
          AND trial_started_at IS NULL
          AND trial_ends_at IS NULL
        RETURNING trial_started_at, trial_ends_at
      `,
      [startedAt.toISOString(), endsAt.toISOString(), patient.userId],
    );
    if (rows.length > 0) {
      patient.trialStartedAt = new Date(rows[0].trial_started_at);
      patient.trialEndsAt = new Date(rows[0].trial_ends_at);
      return patient;
    }
    const existing = await this.patients.findOne({ where: { userId: patient.userId } });
    if (existing?.trialStartedAt && existing?.trialEndsAt) {
      patient.trialStartedAt = existing.trialStartedAt;
      patient.trialEndsAt = existing.trialEndsAt;
    }
    return patient;
  }

  private toPublicUser(user: User) {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone ?? '',
      role: user.role,
      organizationId: user.organizationId ?? null,
    };
  }

  private async toPatientSummary(patientId: string) {
    const patient = await this.patients.findOne({
      where: { userId: patientId },
      relations: ['user', 'organization', 'doctor', 'doctor.user', 'prescriptions'],
    });
    if (!patient) {
      return null;
    }
    const [summary] = await this.attachDocIdMeta([this.patientToSummary(patient)]);
    return summary;
  }

  private patientToSummary(patient: PatientProfile) {
    const prescribedLevels = patient.prescriptions?.reduce((acc, p) => {
      acc[p.moduleId] = p.levels || [];
      return acc;
    }, {} as Record<string, string[]>) ?? {};

    return {
      ...this.toPublicUser(patient.user),
      // PublicUser.organizationId is the user's legacy field; surface patient owning org explicitly.
      organizationId: patient.organizationId ?? null,
      organizationName: patient.organization?.name ?? null,
      origin: patient.origin,
      doctorId: patient.doctorId,
      doctorName: patient.doctor?.user?.name ?? null,
      referralCode: patient.doctor?.referralCode ?? null,
      prescribedModuleIds: patient.prescriptions?.map((p) => p.moduleId) ?? [],
      prescribedLevels,
      gamesPerDay: patient.gamesPerDay ?? null,
      previousReferralCodes: [] as string[],
      accountActivated: patient.accountActivatedAt != null,
    };
  }

  private async attachDocIdMeta<T extends { id: string; previousReferralCodes: string[] }>(
    summaries: T[],
  ): Promise<T[]> {
    const history = await this.docid.listHistoryCodesByPatientIds(summaries.map((s) => s.id));
    return summaries.map((summary) => ({
      ...summary,
      previousReferralCodes: history.get(summary.id) ?? [],
    }));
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

export function readRefreshCookie(cookies: Record<string, string | undefined> | undefined): string | undefined {
  return cookies?.[REFRESH_COOKIE];
}
