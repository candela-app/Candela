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
import { DataSource, In, Repository } from 'typeorm';
import { isValidReferralCode } from '../common/referral-code';
import {
  lockDoctorOrganizationAnchors,
  lockDoctorOrganizationMemberships,
  lockDocIdRequests,
  lockOrganizationAnchors,
  lockPatientRows,
  lockUserAnchors,
} from '../common/doctor-organization-lock';
import { DocIdHistory } from '../entities/docid-history.entity';
import {
  DOCID_REQUEST_RESOLUTION_REASONS,
  DocIdRequest,
  DocIdRequestResolutionReason,
  DocIdRequestSource,
} from '../entities/docid-request.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { User } from '../entities/user.entity';
import { MailService } from '../mail/mail.service';
import { MembershipsService } from '../memberships/memberships.service';
import { resolveFirstAssociationOrganizationId } from '../memberships/patient-organization';

const DEFAULT_TTL_HOURS = 48;

export type PendingDocIdView = {
  id: string;
  source: DocIdRequestSource;
  targetDoctorId: string;
  targetReferralCode: string | null;
  targetDoctorName: string | null;
  fromReferralCode: string | null;
  recipientRole: 'doctor' | 'patient';
  expiresAt: string;
};

export type DocIdRequestPreview = PendingDocIdView & {
  patientName: string;
  status: DocIdRequest['status'];
  resolutionReason: DocIdRequestResolutionReason | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type IncomingDocIdRequestView = {
  id: string;
  source: 'self' | 'change';
  patientName: string;
  patientEmail: string;
  targetDoctorId: string;
  targetReferralCode: string | null;
  createdAt: string;
  expiresAt: string;
};

export type DocIdRequestResult = {
  emailSent: boolean;
  recipientRole: 'doctor' | 'patient';
  targetReferralCode: string;
  expiresAt: string;
};

@Injectable()
export class DocIdService {
  constructor(
    @InjectRepository(DocIdRequest) private readonly requests: Repository<DocIdRequest>,
    @InjectRepository(DocIdHistory) private readonly history: Repository<DocIdHistory>,
    @InjectRepository(DoctorProfile) private readonly doctors: Repository<DoctorProfile>,
    @InjectRepository(PatientProfile) private readonly patients: Repository<PatientProfile>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(DataSource) private readonly dataSource: DataSource,
  ) {}

  async requestByPatient(
    user: User,
    rawCode: string,
    explicitOrganizationId?: string,
  ): Promise<DocIdRequestResult> {
    if (user.role !== 'patient') {
      throw new ForbiddenException('Only patients can attach or change a DocID');
    }
    const patient = await this.requirePatient(user.id);
    const doctor = await this.requireDoctorByCode(rawCode);
    if (patient.doctorId === doctor.userId) {
      throw new ConflictException('You are already linked to this doctor');
    }
    if (!patient.doctorId) {
      if (patient.origin !== 'self_signup') {
        throw new BadRequestException('Ask an administrator to transfer you to a doctor');
      }
      return this.createAndNotify(user.id, doctor.userId, 'self', explicitOrganizationId, undefined, user.id, 'patient');
    }
    // Same-org doctor change: preserve patient.organization_id. Cross-org requires explicit org.
    return this.createAndNotify(user.id, doctor.userId, 'change', explicitOrganizationId, undefined, user.id, 'patient');
  }

  /**
   * Hospital admin: internal reassignment only (same patient.organization_id).
   * Cross-organisation transfers require super_admin.requestCrossOrganizationTransfer.
   */
  async requestByAdmin(admin: User, patientId: string, rawCode: string): Promise<DocIdRequestResult> {
    if (admin.role !== 'admin') {
      throw new ForbiddenException('Only hospital administrators can transfer patients');
    }
    if (!admin.organizationId) {
      throw new ForbiddenException('Administrator is not assigned to an organisation');
    }
    const patient = await this.requirePatient(patientId);
    if (!patient.organizationId) {
      throw new ForbiddenException(
        'Patient has no owning organisation. Use ownership repair before transfer.',
      );
    }
    if (patient.organizationId !== admin.organizationId) {
      throw new ForbiddenException(
        'Hospital administrators may only reassign patients within their organisation. Cross-organisation transfers require a super administrator.',
      );
    }
    if (!patient.doctorId) {
      throw new ForbiddenException(
        'You can only transfer patients currently assigned to a doctor in your organisation',
      );
    }
    await this.memberships.assertAdminManagesDoctor(admin, patient.doctorId, { allowSuspended: true });
    const doctor = await this.requireDoctorByCode(rawCode);
    await this.memberships.assertAdminManagesDoctor(admin, doctor.userId);
    if (patient.doctorId === doctor.userId) {
      throw new ConflictException('Patient is already linked to this doctor');
    }
    // Preserve patient organisation (internal only).
    return this.createAndNotify(patientId, doctor.userId, 'internal', undefined, admin.organizationId, admin.id, 'admin');
  }

  /**
   * Super-admin cross-organisation DocID transfer. Requires explicit target organisation;
   * receiving doctor must have an active membership there. Does not invent primary.
   */
  async requestCrossOrganizationTransfer(
    actor: User,
    patientId: string,
    rawCode: string,
    targetOrganizationId: string,
  ): Promise<DocIdRequestResult> {
    if (actor.role !== 'super_admin') {
      throw new ForbiddenException('Only super administrators can perform cross-organisation transfers');
    }
    if (!targetOrganizationId) {
      throw new BadRequestException('target organizationId is required for cross-organisation transfer');
    }
    const patient = await this.requirePatient(patientId);
    if (!patient.organizationId) {
      throw new ForbiddenException(
        'Patient has no owning organisation. Repair ownership before cross-organisation transfer.',
      );
    }
    if (patient.organizationId === targetOrganizationId) {
      throw new BadRequestException(
        'Patient already belongs to that organisation; use an internal reassignment instead',
      );
    }
    const doctor = await this.requireDoctorByCode(rawCode);
    const active = await this.memberships.listActiveMembershipOrganizationIds(doctor.userId);
    if (!active.includes(targetOrganizationId)) {
      throw new ForbiddenException(
        'Target doctor has no active membership in the requested organisation',
      );
    }
    if (patient.doctorId === doctor.userId) {
      throw new ConflictException('Patient is already linked to this doctor');
    }
    return this.createAndNotify(patientId, doctor.userId, 'internal', targetOrganizationId, undefined, actor.id, 'super_admin', true);
  }

  async previewByToken(token: string): Promise<DocIdRequestPreview> {
    const request = await this.requireByToken(token);
    await this.expireIfNeeded(request);
    return this.toPreview(request);
  }

  async settleByToken(token: string, accept: boolean): Promise<DocIdRequestPreview> {
    const request = await this.requireByToken(token);
    await this.settle(request, accept, { tokenHash: hashToken(token.trim()) });
    return this.toPreview(request);
  }

  async settleAsRecipient(user: User, requestId: string, accept: boolean): Promise<DocIdRequestPreview> {
    const request = await this.requests.findOne({
      where: { id: requestId },
      relations: ['patient', 'patient.user', 'toDoctor', 'toDoctor.user', 'fromDoctor'],
    });
    if (!request) {
      throw new NotFoundException('Request not found');
    }
    if (request.recipientUserId !== user.id) {
      throw new ForbiddenException('You cannot confirm this request');
    }
    await this.settle(request, accept, { recipientUserId: user.id });
    return this.toPreview(request);
  }

  async getPendingForPatient(patientId: string): Promise<PendingDocIdView | null> {
    const request = await this.requests.findOne({
      where: { patientId, status: 'pending' },
      relations: ['toDoctor', 'toDoctor.user', 'patient', 'patient.user'],
      order: { createdAt: 'DESC' },
    });
    if (!request) {
      return null;
    }
    if (await this.expireIfNeeded(request)) {
      return null;
    }
    if (request.status !== 'pending') return null;
    return this.toPendingView(request);
  }

  async listIncomingForDoctor(doctorUserId: string): Promise<IncomingDocIdRequestView[]> {
    const pending = await this.requests.find({
      where: { recipientUserId: doctorUserId, status: 'pending' },
      relations: ['patient', 'patient.user', 'toDoctor'],
      order: { createdAt: 'DESC' },
    });
    const open: IncomingDocIdRequestView[] = [];
    for (const request of pending) {
      if (request.source === 'internal') {
        continue;
      }
      if (await this.expireIfNeeded(request)) {
        continue;
      }
      if (request.status !== 'pending') continue;
      open.push({
        id: request.id,
        source: request.source === 'change' ? 'change' : 'self',
        patientName: request.patient?.user?.name ?? 'Patient unavailable',
        patientEmail: request.patient?.user?.email ?? '',
        targetDoctorId: request.toDoctorId,
        targetReferralCode: request.toDoctor?.referralCode ?? null,
        createdAt: request.createdAt.toISOString(),
        expiresAt: request.expiresAt.toISOString(),
      });
    }
    return open;
  }

  async resendByPatient(user: User): Promise<DocIdRequestResult> {
    const rawToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + this.ttlMs());
    const resend = await this.dataSource.transaction(async (manager) => {
      const patientRepo = manager.getRepository(PatientProfile);
      const requestRepo = manager.getRepository(DocIdRequest);
      const doctorRepo = manager.getRepository(DoctorProfile);
      const userRepo = manager.getRepository(User);
      const membershipRepo = manager.getRepository(DoctorOrganizationMembership);
      const patientBefore = await patientRepo.findOne({ where: { userId: user.id } });
      if (!patientBefore) throw new NotFoundException('Patient record not found');
      const discovered = await requestRepo.find({
        where: { patientId: user.id, status: 'pending' },
        select: { id: true, fromDoctorId: true, toDoctorId: true, recipientUserId: true, targetOrganizationId: true },
      });
      if (!discovered.length) throw new NotFoundException('No pending DocID request found to resend');
      await lockUserAnchors(manager, [
        user.id,
        patientBefore.doctorId,
        ...discovered.flatMap((row) => [row.fromDoctorId, row.toDoctorId, row.recipientUserId]),
      ]);
      const patientAfterUserLock = await patientRepo.findOne({ where: { userId: user.id } });
      const currentCandidates = await requestRepo.find({
        where: { patientId: user.id, status: 'pending' },
        select: { id: true, fromDoctorId: true, toDoctorId: true, recipientUserId: true, targetOrganizationId: true },
      });
      const lockedUserIds = new Set([
        user.id,
        patientBefore.doctorId,
        ...discovered.flatMap((row) => [row.fromDoctorId, row.toDoctorId, row.recipientUserId]),
      ].filter((id): id is string => Boolean(id)));
      if (currentCandidates.some((row) =>
        [row.fromDoctorId, row.toDoctorId, row.recipientUserId].some((id) => id && !lockedUserIds.has(id)))) {
        throw new ConflictException('Pending request set changed while acquiring locks. Retry the operation.');
      }
      const organizationIds = [patientAfterUserLock?.organizationId, ...currentCandidates.map((row) => row.targetOrganizationId)];
      await lockOrganizationAnchors(manager, organizationIds);
      const pairs = new Map<string, { doctorId: string; organizationId: string }>();
      for (const row of currentCandidates) {
        for (const doctorId of [row.fromDoctorId, row.toDoctorId]) {
          for (const organizationId of organizationIds.filter((id): id is string => Boolean(id))) {
            if (doctorId) pairs.set(`${doctorId}:${organizationId}`, { doctorId, organizationId });
          }
        }
      }
      const memberships = await lockDoctorOrganizationMemberships(manager, [...pairs.values()]);
      const lockedRequests = await lockDocIdRequests(manager, currentCandidates.map((row) => row.id));
      const [lockedPatient] = await lockPatientRows(manager, [user.id]);
      if (!lockedPatient) throw new NotFoundException('Patient record not found');
      const [patient] = await Promise.all([
        patientRepo.findOne({ where: { userId: user.id }, relations: ['user'] }),
      ]);
      if (!patient?.user) throw new NotFoundException('Patient record not found');
      if (!patientAfterUserLock || patient.doctorId !== patientAfterUserLock.doctorId ||
          patient.organizationId !== patientAfterUserLock.organizationId) {
        throw new ConflictException('Patient assignment or organization changed. Refresh and try again.');
      }
      const request = lockedRequests
        .filter((row) => row.patientId === user.id && row.status === 'pending')
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      if (!request) throw new ConflictException('The request is no longer pending. Refresh and try again.');
      if (request.expiresAt.getTime() < Date.now()) {
        this.markRejected(request, 'expired');
        await requestRepo.save(request);
        return { expired: true as const };
      }
      if (patient.doctorId !== request.fromDoctorId ||
          (request.source === 'self' && patient.doctorId !== null) ||
          !request.targetOrganizationId) {
        throw new ConflictException('The patient assignment or request destination changed. Submit a new request.');
      }
      const toDoctor = await doctorRepo.findOne({ where: { userId: request.toDoctorId }, relations: ['user'] });
      if (!toDoctor?.user) throw new GoneException('The requested doctor is no longer available. Submit a new request.');
      const expectedRecipientId = request.source === 'internal' ? patient.userId : toDoctor.userId;
      if (request.recipientUserId !== expectedRecipientId) {
        throw new ConflictException('The request recipient no longer matches its destination. Submit a new request.');
      }
      const recipient = await userRepo.findOne({ where: { id: request.recipientUserId } });
      if (!recipient) throw new GoneException('The request recipient is no longer available.');
      if (!memberships.some((row) => row.doctorId === toDoctor.userId &&
          row.organizationId === request.targetOrganizationId && row.membershipStatus === 'active')) {
        throw new ForbiddenException('No active membership for the requested organisation');
      }
      request.tokenHash = hashToken(rawToken);
      request.expiresAt = expiresAt;
      await requestRepo.save(request);
      return {
        expired: false as const,
        source: request.source,
        recipientRole: request.recipientUserId === request.toDoctorId ? 'doctor' as const : 'patient' as const,
        patientName: patient.user.name,
        patientEmail: patient.user.email,
        doctorName: toDoctor.user.name,
        targetReferralCode: toDoctor.referralCode,
        fromReferralCode: request.fromReferralCode,
        recipientEmail: recipient.email,
      };
    });
    if (resend.expired) throw new GoneException('Your pending request has expired. Please submit a new request.');
    const recipientRole = resend.recipientRole;
    const frontendUrl = (this.config.get<string>('FRONTEND_URL') || 'http://localhost:3000').replace(/\/$/, '');
    const confirmUrl = `${frontendUrl}/docid/confirm?token=${rawToken}`;
    const rejectUrl = `${frontendUrl}/docid/reject?token=${rawToken}`;
    const mail = this.buildMail({
      source: resend.source,
      recipientRole,
      patientName: resend.patientName,
      patientEmail: resend.patientEmail,
      doctorName: resend.doctorName,
      targetReferralCode: resend.targetReferralCode,
      fromReferralCode: resend.fromReferralCode,
      confirmUrl,
      rejectUrl,
    });

    let emailSent = false;
    try {
      emailSent = await this.mail.send({
        to: resend.recipientEmail,
        ...mail,
      });
    } catch {
      emailSent = false;
    }

    if (!emailSent && (this.config.get<string>('MAIL_TRANSPORT') || 'log').trim().toLowerCase() === 'log') {
      console.log(`[mail] DocID ${resend.source} ${recipientRole} confirm (resend): ${confirmUrl}`);
      console.log(`[mail] DocID ${resend.source} ${recipientRole} reject (resend): ${rejectUrl}`);
    }

    return {
      emailSent,
      recipientRole,
      targetReferralCode: resend.targetReferralCode,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async cancelByPatient(user: User): Promise<{ success: boolean }> {
    let expired = false;
    await this.dataSource.transaction(async (manager) => {
      const patientRepo = manager.getRepository(PatientProfile);
      const requestRepo = manager.getRepository(DocIdRequest);
      const discoveredPatient = await patientRepo.findOne({ where: { userId: user.id } });
      if (!discoveredPatient) throw new NotFoundException('Patient record not found');
      const discoveredRequests = await requestRepo.find({
        where: { patientId: user.id, status: 'pending' },
        select: { id: true, fromDoctorId: true, toDoctorId: true, recipientUserId: true, targetOrganizationId: true },
      });
      if (!discoveredRequests.length) throw new NotFoundException('No pending DocID request found to cancel');
      await lockUserAnchors(manager, [
        user.id,
        discoveredPatient.doctorId,
        ...discoveredRequests.flatMap((request) => [request.fromDoctorId, request.toDoctorId, request.recipientUserId]),
      ]);
      const currentPatient = await patientRepo.findOne({ where: { userId: user.id } });
      const currentRequests = await requestRepo.find({
        where: { patientId: user.id, status: 'pending' },
        select: { id: true, fromDoctorId: true, toDoctorId: true, recipientUserId: true, targetOrganizationId: true },
      });
      const lockedUserIds = new Set([
        user.id,
        discoveredPatient.doctorId,
        ...discoveredRequests.flatMap((row) => [row.fromDoctorId, row.toDoctorId, row.recipientUserId]),
      ].filter((id): id is string => Boolean(id)));
      if (currentRequests.some((row) =>
        [row.fromDoctorId, row.toDoctorId, row.recipientUserId].some((id) => id && !lockedUserIds.has(id)))) {
        throw new ConflictException('Pending request set changed while acquiring locks. Retry the operation.');
      }
      const organizationIds = [currentPatient?.organizationId, ...currentRequests.map((request) => request.targetOrganizationId)];
      await lockOrganizationAnchors(manager, organizationIds);
      const pairs = new Map<string, { doctorId: string; organizationId: string }>();
      for (const request of currentRequests) {
        for (const doctorId of [request.fromDoctorId, request.toDoctorId]) {
          for (const organizationId of organizationIds.filter((id): id is string => Boolean(id))) {
            if (doctorId) pairs.set(`${doctorId}:${organizationId}`, { doctorId, organizationId });
          }
        }
      }
      await lockDoctorOrganizationMemberships(manager, [...pairs.values()]);
      const lockedRequests = await lockDocIdRequests(manager, currentRequests.map((request) => request.id));
      const [patient] = await lockPatientRows(manager, [user.id]);
      if (!patient) throw new NotFoundException('Patient record not found');
      const request = lockedRequests.filter((row) => row.patientId === user.id && row.status === 'pending')
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      if (!request) throw new ConflictException('The request is no longer pending');
      if (request.expiresAt.getTime() < Date.now()) {
        this.markRejected(request, 'expired');
        expired = true;
      } else {
        this.markRejected(request, 'patient_cancelled');
      }
      await requestRepo.save(request);
    });
    if (expired) throw new GoneException('Your pending request has expired. Please submit a new request.');
    return { success: true };
  }

  async listHistoryCodes(patientId: string): Promise<string[]> {
    const rows = await this.history.find({
      where: { patientId },
      order: { createdAt: 'DESC' },
    });
    return rows.map((row) => row.referralCode);
  }

  async listHistoryCodesByPatientIds(patientIds: string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (patientIds.length === 0) {
      return map;
    }
    const rows = await this.history.find({
      where: { patientId: In(patientIds) },
      order: { createdAt: 'DESC' },
    });
    for (const row of rows) {
      const existing = map.get(row.patientId) ?? [];
      existing.push(row.referralCode);
      map.set(row.patientId, existing);
    }
    return map;
  }

  async cancelPendingForDoctor(doctorUserId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const patientRepo = manager.getRepository(PatientProfile);
      const requestRepo = manager.getRepository(DocIdRequest);
      const membershipRepo = manager.getRepository(DoctorOrganizationMembership);
      const discoverPatients = () => patientRepo.find({
        where: { doctorId: doctorUserId }, select: { userId: true, doctorId: true, organizationId: true },
      });
      const discoverRequests = (patientIds: string[]) => requestRepo.find({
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
      const initialRequests = await discoverRequests(initialPatients.map((patient) => patient.userId));
      const lockedUserIds = new Set([
        doctorUserId,
        ...initialPatients.map((patient) => patient.userId),
        ...initialRequests.flatMap((row) => [row.patientId, row.fromDoctorId, row.toDoctorId, row.recipientUserId]),
      ].filter((id): id is string => Boolean(id)));
      await lockUserAnchors(manager, [...lockedUserIds]);
      const patientsAfterUsers = await discoverPatients();
      const candidates = await discoverRequests(patientsAfterUsers.map((patient) => patient.userId));
      if (candidates.some((row) =>
          (row.fromDoctorId && !lockedUserIds.has(row.fromDoctorId)) ||
          (row.toDoctorId && !lockedUserIds.has(row.toDoctorId)))) {
        throw new ConflictException('Doctor request discovery changed while acquiring locks. Retry the operation.');
      }
      const memberships = await membershipRepo.find({ where: { doctorId: doctorUserId } });
      const organizationIds = [
        ...memberships.map((row) => row.organizationId),
        ...patientsAfterUsers.map((patient) => patient.organizationId),
        ...candidates.map((row) => row.targetOrganizationId),
      ];
      await lockOrganizationAnchors(manager, organizationIds);
      const pairs = new Map<string, { doctorId: string; organizationId: string }>();
      for (const organizationId of organizationIds.filter((id): id is string => Boolean(id))) {
        for (const doctorId of [doctorUserId, ...candidates.flatMap((row) => [row.fromDoctorId, row.toDoctorId])]) {
          if (doctorId) pairs.set(`${doctorId}:${organizationId}`, { doctorId, organizationId });
        }
      }
      await lockDoctorOrganizationMemberships(manager, [...pairs.values()]);
      const refreshed = await discoverRequests(patientsAfterUsers.map((patient) => patient.userId));
      const lockedRequests = await lockDocIdRequests(manager, refreshed.map((row) => row.id));
      const patientIds = [...new Set([
        ...patientsAfterUsers.map((patient) => patient.userId),
        ...refreshed.map((row) => row.patientId),
      ])];
      const patients = await lockPatientRows(manager, patientIds);
      const patientById = new Map(patients.map((patient) => [patient.userId, patient]));
      const affected = lockedRequests.filter((request) => request.status === 'pending' && (
        request.toDoctorId === doctorUserId ||
        request.recipientUserId === doctorUserId ||
        patientById.get(request.patientId)?.doctorId === doctorUserId
      ));
      for (const request of affected) {
        this.markRejected(request, request.expiresAt.getTime() < Date.now() ? 'expired' : 'global_doctor_deletion');
      }
      if (affected.length) await requestRepo.save(affected);
    });
  }

  private async createAndNotify(
    patientId: string,
    toDoctorId: string,
    source: DocIdRequestSource,
    explicitOrganizationId?: string,
    adminOrganizationId?: string,
    actorUserId?: string,
    actorRole?: User['role'],
    requireExistingDifferentOwner = false,
  ): Promise<DocIdRequestResult> {
    const recipientIsDoctor = source === 'self' || source === 'change';
    const recipientRole: 'doctor' | 'patient' = recipientIsDoctor ? 'doctor' : 'patient';
    const rawToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + this.ttlMs());
    const created = await this.dataSource.transaction(async (manager) => {
      const patientRepo = manager.getRepository(PatientProfile);
      const doctorRepo = manager.getRepository(DoctorProfile);
      const membershipRepo = manager.getRepository(DoctorOrganizationMembership);
      const requestRepo = manager.getRepository(DocIdRequest);
      const userRepo = manager.getRepository(User);
      const discoveredPatient = await patientRepo.findOne({ where: { userId: patientId } });
      if (!discoveredPatient) throw new NotFoundException('Patient not found');
      const discoveredDoctor = await doctorRepo.findOne({ where: { userId: toDoctorId } });
      if (!discoveredDoctor) throw new NotFoundException('No doctor found for that DocID');
      const discoveredPending = await requestRepo.find({
        where: { patientId, status: 'pending' },
        select: { id: true, fromDoctorId: true, toDoctorId: true, recipientUserId: true, targetOrganizationId: true },
      });

      // Patient User is a stable serialization anchor for requests that have no
      // existing request row yet (including two requests for different targets).
      const lockedUserIds = new Set([
        patientId, discoveredPatient.doctorId, toDoctorId, actorUserId,
        ...discoveredPending.flatMap((row) => [row.fromDoctorId, row.toDoctorId, row.recipientUserId]),
      ].filter((id): id is string => Boolean(id)));
      await lockUserAnchors(manager, [...lockedUserIds]);
      const patientAfterUserLock = await patientRepo.findOne({ where: { userId: patientId } });
      const doctorAfterUserLock = await doctorRepo.findOne({ where: { userId: toDoctorId } });
      if (!patientAfterUserLock) throw new NotFoundException('Patient not found');
      if (!doctorAfterUserLock) throw new NotFoundException('The requested doctor is no longer available');
      const pendingAfterUserLock = await requestRepo.find({
        where: { patientId, status: 'pending' },
        select: { id: true, fromDoctorId: true, toDoctorId: true, recipientUserId: true, targetOrganizationId: true },
      });
      if (pendingAfterUserLock.some((row) =>
        [row.fromDoctorId, row.toDoctorId, row.recipientUserId].some((id) => id && !lockedUserIds.has(id)))) {
        throw new ConflictException('Pending request set changed while acquiring locks. Retry the request.');
      }
      const targetMemberships = await membershipRepo.find({ where: { doctorId: toDoctorId } });
      const organizationIds = [
        patientAfterUserLock.organizationId,
        explicitOrganizationId,
        adminOrganizationId,
        ...targetMemberships.map((row) => row.organizationId),
        ...pendingAfterUserLock.map((row) => row.targetOrganizationId),
      ];
      await lockOrganizationAnchors(manager, organizationIds);

      const pairs = new Map<string, { doctorId: string; organizationId: string }>();
      for (const organizationId of organizationIds.filter((id): id is string => Boolean(id))) {
        pairs.set(`${toDoctorId}:${organizationId}`, { doctorId: toDoctorId, organizationId });
        for (const pending of pendingAfterUserLock) {
          for (const doctorId of [pending.fromDoctorId, pending.toDoctorId]) {
            if (doctorId) pairs.set(`${doctorId}:${organizationId}`, { doctorId, organizationId });
          }
        }
        if (patientAfterUserLock.doctorId) {
          pairs.set(`${patientAfterUserLock.doctorId}:${organizationId}`, {
            doctorId: patientAfterUserLock.doctorId,
            organizationId,
          });
        }
      }
      const lockedMemberships = await lockDoctorOrganizationMemberships(manager, [...pairs.values()]);
      const pendingIds = (await requestRepo.find({
        where: { patientId, status: 'pending' },
        select: { id: true },
      })).map((row) => row.id);
      const lockedRequests = await lockDocIdRequests(manager, pendingIds);
      const [patient] = await lockPatientRows(manager, [patientId]);
      if (!patient) throw new NotFoundException('Patient not found');
      const [currentPatient, toDoctor] = await Promise.all([
        patientRepo.findOne({ where: { userId: patientId }, relations: ['user', 'doctor', 'doctor.user'] }),
        doctorRepo.findOne({ where: { userId: toDoctorId }, relations: ['user'] }),
      ]);
      if (!currentPatient?.user) throw new NotFoundException('Patient not found');
      if (!toDoctor?.user) throw new NotFoundException('The requested doctor is no longer available');
      if (currentPatient.user.role !== 'patient') {
        throw new ForbiddenException('Patient account role changed. Refresh and try again.');
      }
      if (currentPatient.doctorId !== discoveredPatient.doctorId ||
          currentPatient.organizationId !== discoveredPatient.organizationId) {
        throw new ConflictException('Patient assignment or organization changed. Refresh and submit the request again.');
      }
      if (currentPatient.doctorId === toDoctorId) {
        throw new ConflictException('Patient is already linked to this doctor');
      }
      if (requireExistingDifferentOwner &&
          (!currentPatient.organizationId || currentPatient.organizationId === explicitOrganizationId)) {
        throw new ConflictException('Patient organization changed; the requested transfer is no longer cross-organization.');
      }
      if ((source === 'self' && (currentPatient.doctorId !== null || currentPatient.origin !== 'self_signup')) ||
          (source === 'change' && currentPatient.doctorId === null) ||
          (source === 'internal' && currentPatient.doctorId === null)) {
        throw new ConflictException('Patient is no longer eligible for this request. Refresh and try again.');
      }
      if (adminOrganizationId && currentPatient.organizationId !== adminOrganizationId) {
        throw new ForbiddenException('Hospital administrators may only transfer patients in their organisation');
      }
      if (actorUserId && actorRole) {
        const actor = await userRepo.findOne({ where: { id: actorUserId } });
        if (!actor || actor.role !== actorRole || (actorRole === 'admin' && actor.organizationId !== adminOrganizationId)) {
          throw new ForbiddenException('Account authorization changed. Refresh and try again.');
        }
      }

      const activeOrganizationIds = lockedMemberships
        .filter((row) => row.doctorId === toDoctorId && row.membershipStatus === 'active')
        .map((row) => row.organizationId);
      const targetOrganizationId = this.resolveRequestTargetOrganization(
        currentPatient,
        explicitOrganizationId,
        activeOrganizationIds,
      );
      if (adminOrganizationId) {
        const sourceManaged = lockedMemberships.some((row) =>
          row.doctorId === currentPatient.doctorId && row.organizationId === adminOrganizationId && row.membershipStatus !== 'ended');
        const targetActive = lockedMemberships.some((row) =>
          row.doctorId === toDoctorId && row.organizationId === adminOrganizationId && row.membershipStatus === 'active');
        if (!sourceManaged || !targetActive) {
          throw new ForbiddenException('You cannot manage doctors outside your organisation');
        }
      }

      for (const pending of lockedRequests) {
        if (pending.status === 'pending') {
          this.markRejected(pending, pending.expiresAt.getTime() < Date.now() ? 'expired' : 'superseded');
        }
      }
      if (lockedRequests.length) await requestRepo.save(lockedRequests);
      const recipientUserId = recipientIsDoctor ? toDoctor.userId : currentPatient.userId;
      const recipient = await userRepo.findOne({ where: { id: recipientUserId } });
      if (!recipient) throw new NotFoundException('Mail recipient not found');
      const fromReferralCode = currentPatient.doctor?.referralCode ?? null;
      const request = requestRepo.create({
        patientId: currentPatient.userId,
        fromDoctorId: currentPatient.doctorId,
        fromReferralCode,
        toDoctorId: toDoctor.userId,
        targetOrganizationId,
        source,
        status: 'pending',
        tokenHash: hashToken(rawToken),
        recipientUserId,
        expiresAt,
        resolvedAt: null,
        resolutionReason: null,
      });
      await requestRepo.save(request);
      return {
        patientName: currentPatient.user.name,
        patientEmail: currentPatient.user.email,
        doctorName: toDoctor.user.name,
        targetReferralCode: toDoctor.referralCode,
        recipientEmail: recipient.email,
        fromReferralCode,
      };
    });

    const frontendUrl = (this.config.get<string>('FRONTEND_URL') || 'http://localhost:3000').replace(
      /\/$/,
      '',
    );
    const confirmUrl = `${frontendUrl}/docid/confirm?token=${rawToken}`;
    const rejectUrl = `${frontendUrl}/docid/reject?token=${rawToken}`;
    const mail = this.buildMail({
      source,
      recipientRole,
      patientName: created.patientName,
      patientEmail: created.patientEmail,
      doctorName: created.doctorName,
      targetReferralCode: created.targetReferralCode,
      fromReferralCode: created.fromReferralCode,
      confirmUrl,
      rejectUrl,
    });

    let emailSent = false;
    try {
      emailSent = await this.mail.send({
        to: created.recipientEmail,
        ...mail,
      });
    } catch {
      emailSent = false;
    }

    if (!emailSent && (this.config.get<string>('MAIL_TRANSPORT') || 'log').trim().toLowerCase() === 'log') {
      console.log(`[mail] DocID ${source} ${recipientRole} confirm: ${confirmUrl}`);
      console.log(`[mail] DocID ${source} ${recipientRole} reject: ${rejectUrl}`);
    }

    return {
      emailSent,
      recipientRole,
      targetReferralCode: created.targetReferralCode,
      expiresAt: expiresAt.toISOString(),
    };
  }

  private async settle(
    request: DocIdRequest,
    accept: boolean,
    authorization: { tokenHash?: string; recipientUserId?: string } = {},
  ): Promise<void> {
    let expired = false;
    await this.dataSource.transaction(async (manager) => {
      const requestRepo = manager.getRepository(DocIdRequest);
      const patientRepo = manager.getRepository(PatientProfile);
      const doctorRepo = manager.getRepository(DoctorProfile);
      const historyRepo = manager.getRepository(DocIdHistory);
      const current = await requestRepo.findOne({ where: { id: request.id } });
      if (!current) throw new NotFoundException('Request not found');
      const discoveredPatient = await patientRepo.findOne({ where: { userId: current.patientId } });
      if (!discoveredPatient) throw new NotFoundException('Patient not found');
      await lockDoctorOrganizationAnchors(manager, {
        doctorIds: [current.fromDoctorId, current.toDoctorId, discoveredPatient.doctorId],
        organizationIds: [discoveredPatient.organizationId, current.targetOrganizationId],
      });
      const pairs = new Map<string, { doctorId: string; organizationId: string }>();
      for (const doctorId of [current.fromDoctorId, current.toDoctorId, discoveredPatient.doctorId]) {
        for (const organizationId of [discoveredPatient.organizationId, current.targetOrganizationId]) {
          if (doctorId && organizationId) pairs.set(`${doctorId}:${organizationId}`, { doctorId, organizationId });
        }
      }
      await lockDoctorOrganizationMemberships(manager, [...pairs.values()]);
      const [locked] = await lockDocIdRequests(manager, [current.id]);
      if (!locked) throw new NotFoundException('Request not found');
      const [patient] = await lockPatientRows(manager, [locked.patientId]);
      if (!patient) throw new NotFoundException('Patient not found');
      if (authorization.tokenHash && locked.tokenHash !== authorization.tokenHash) {
        throw new NotFoundException('Confirmation link is invalid');
      }
      if (authorization.recipientUserId && locked.recipientUserId !== authorization.recipientUserId) {
        throw new ForbiddenException('You cannot confirm this request');
      }
      if (patient.organizationId !== discoveredPatient.organizationId) {
        throw new ConflictException('Patient organization changed while settling this request. Refresh and try again.');
      }
      if (locked.status !== 'pending') throw new ConflictException(locked.status === 'accepted' ? 'This request was already accepted' : 'This request was already rejected');
      if (locked.expiresAt.getTime() < Date.now()) {
        this.markRejected(locked, 'expired'); await requestRepo.save(locked);
        expired = true;
        return;
      }
      if (!accept) {
        this.markRejected(locked, locked.source === 'internal' ? 'patient_rejected' : 'doctor_rejected');
        await requestRepo.save(locked);
        Object.assign(request, locked); return;
      }
      const patientRelations = await patientRepo.findOne({ where: { userId: locked.patientId }, relations: ['user', 'doctor', 'doctor.user'] });
      if (!patientRelations) throw new NotFoundException('Patient not found');
      Object.assign(patient, { user: patientRelations.user, doctor: patientRelations.doctor });
      const toDoctor = await doctorRepo.findOne({ where: { userId: locked.toDoctorId }, relations: ['user'] });
      if (!toDoctor) throw new NotFoundException('The requested doctor is no longer available');
      if (locked.source === 'self' ? patient.doctorId !== null : patient.doctorId !== locked.fromDoctorId) {
        throw new ConflictException('The patient assignment changed after this request was created');
      }
      const targetOrgId = locked.targetOrganizationId;
      if (!targetOrgId) throw new BadRequestException('This request has no target organisation. Re-submit with an explicit organisation.');
      const membership = await manager.getRepository(DoctorOrganizationMembership).findOne({ where: { doctorId: toDoctor.userId, organizationId: targetOrgId, membershipStatus: 'active' } });
      if (!membership) throw new ForbiddenException('No active membership for the requested organisation');
      if (locked.fromReferralCode && locked.source !== 'self') {
        await historyRepo.save(historyRepo.create({ patientId: patient.userId, referralCode: locked.fromReferralCode, doctorId: locked.fromDoctorId, organizationId: patient.organizationId ?? null, source: locked.source === 'internal' ? 'internal' : 'change' }));
      }
      patient.organizationId = targetOrgId; patient.doctorId = toDoctor.userId;
      // The loaded relation takes precedence over the FK column on save, so replace it too.
      patient.doctor = toDoctor;
      await patientRepo.save(patient);
      locked.status = 'accepted'; locked.resolvedAt = new Date(); locked.resolutionReason = null; await requestRepo.save(locked);
      Object.assign(request, locked);
    });
    if (expired) throw new GoneException('This confirmation link has expired');
  }
  private resolveRequestTargetOrganization(
    patient: PatientProfile,
    explicitOrganizationId?: string,
    activeOrgIds: string[] = [],
  ): string {

    if (patient.organizationId) {
      if (explicitOrganizationId && explicitOrganizationId !== patient.organizationId) {
        if (!activeOrgIds.includes(explicitOrganizationId)) {
          throw new ForbiddenException(
            'Target doctor has no active membership in the requested organisation',
          );
        }
        return explicitOrganizationId;
      }
      if (!activeOrgIds.includes(patient.organizationId)) {
        throw new ForbiddenException(
          'Target doctor has no active membership in the patient organisation. Cross-organisation transfer requires an explicit organisationId.',
        );
      }
      return patient.organizationId;
    }

    const resolved = resolveFirstAssociationOrganizationId({
      explicitOrganizationId,
      activeMembershipOrganizationIds: activeOrgIds,
    });
    if (!resolved) {
      throw new BadRequestException(
        'organisationId is required when the patient has no owning organisation and the doctor belongs to more than one organisation',
      );
    }
    return resolved;
  }

  private async expireIfNeeded(request: DocIdRequest): Promise<boolean> {
    if (request.status !== 'pending' || request.expiresAt.getTime() >= Date.now()) return false;
    return this.dataSource.transaction(async (manager) => {
      const requestRepo = manager.getRepository(DocIdRequest);
      const patientRepo = manager.getRepository(PatientProfile);
      const discovered = await requestRepo.findOne({ where: { id: request.id } });
      if (!discovered) throw new NotFoundException('Request not found');
      const discoveredPatient = await patientRepo.findOne({ where: { userId: discovered.patientId } });
      if (!discoveredPatient) throw new NotFoundException('Patient not found');
      await lockUserAnchors(manager, [
        discovered.patientId,
        discovered.fromDoctorId,
        discovered.toDoctorId,
        discovered.recipientUserId,
        discoveredPatient.doctorId,
      ]);
      const refreshed = await requestRepo.findOne({ where: { id: request.id } });
      if (!refreshed) throw new NotFoundException('Request not found');
      const patientSnapshot = await patientRepo.findOne({ where: { userId: refreshed.patientId } });
      if (!patientSnapshot) throw new NotFoundException('Patient not found');
      const organizationIds = [patientSnapshot.organizationId, refreshed.targetOrganizationId];
      await lockOrganizationAnchors(manager, organizationIds);
      const pairs = new Map<string, { doctorId: string; organizationId: string }>();
      for (const doctorId of [refreshed.fromDoctorId, refreshed.toDoctorId, patientSnapshot.doctorId]) {
        for (const organizationId of organizationIds.filter((id): id is string => Boolean(id))) {
          if (doctorId) pairs.set(`${doctorId}:${organizationId}`, { doctorId, organizationId });
        }
      }
      await lockDoctorOrganizationMemberships(manager, [...pairs.values()]);
      const [locked] = await lockDocIdRequests(manager, [request.id]);
      if (!locked) throw new NotFoundException('Request not found');
      const [patient] = await lockPatientRows(manager, [locked.patientId]);
      if (!patient) throw new NotFoundException('Patient not found');
      if (locked.status === 'pending' && locked.expiresAt.getTime() < Date.now()) {
        this.markRejected(locked, 'expired');
        await requestRepo.save(locked);
        Object.assign(request, locked);
        return true;
      }
      Object.assign(request, locked);
      return locked.status !== 'pending';
    });
  }

  private async requirePatient(patientId: string): Promise<PatientProfile> {
    const patient = await this.patients.findOne({
      where: { userId: patientId },
      relations: ['user', 'doctor', 'doctor.user'],
    });
    if (!patient) {
      throw new NotFoundException('Patient not found');
    }
    return patient;
  }

  private async requireDoctorByCode(rawCode: string): Promise<DoctorProfile> {
    const referralCode = rawCode.trim().toUpperCase();
    if (!isValidReferralCode(referralCode)) {
      throw new BadRequestException('DocID must be 6 characters: 3 letters and 3 digits');
    }
    const doctor = await this.doctors.findOne({
      where: { referralCode },
      relations: ['user'],
    });
    if (!doctor) {
      throw new NotFoundException('No doctor found for that DocID');
    }
    return doctor;
  }

  private async requireByToken(token: string): Promise<DocIdRequest> {
    const tokenHash = hashToken(token.trim());
    const request = await this.requests.findOne({
      where: { tokenHash },
      relations: ['patient', 'patient.user', 'toDoctor', 'toDoctor.user', 'fromDoctor'],
    });
    if (!request) {
      throw new NotFoundException('Confirmation link is invalid');
    }
    return request;
  }

  private toPendingView(request: DocIdRequest): PendingDocIdView {
    return {
      id: request.id,
      source: request.source,
      targetDoctorId: request.toDoctorId,
      targetReferralCode: request.toDoctor?.referralCode ?? null,
      targetDoctorName: request.toDoctor?.user?.name ?? null,
      fromReferralCode: request.fromReferralCode,
      recipientRole: request.source === 'internal' ? 'patient' : 'doctor',
      expiresAt: request.expiresAt.toISOString(),
    };
  }

  private toPreview(request: DocIdRequest): DocIdRequestPreview {
    return {
      ...this.toPendingView(request),
      patientName: request.patient?.user?.name ?? 'Patient unavailable',
      status: request.status,
      resolutionReason: request.resolutionReason ?? null,
      createdAt: request.createdAt.toISOString(),
      resolvedAt: request.resolvedAt?.toISOString() ?? null,
    };
  }

  private markRejected(request: DocIdRequest, reason: DocIdRequestResolutionReason): void {
    if (!(DOCID_REQUEST_RESOLUTION_REASONS as readonly string[]).includes(reason)) {
      throw new BadRequestException('Unsupported DocID request resolution reason');
    }
    request.status = 'rejected';
    request.resolvedAt = new Date();
    request.resolutionReason = reason;
  }

  private ttlMs(): number {
    const hours = Number(this.config.get<string>('DOC_ID_REQUEST_TTL_HOURS') || DEFAULT_TTL_HOURS);
    const safe = Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_TTL_HOURS;
    return safe * 60 * 60 * 1000;
  }

  private buildMail(input: {
    source: DocIdRequestSource;
    recipientRole: 'doctor' | 'patient';
    patientName: string;
    patientEmail: string;
    doctorName: string;
    targetReferralCode: string;
    fromReferralCode: string | null;
    confirmUrl: string;
    rejectUrl: string;
  }): { subject: string; text: string; html: string } {
    if (input.source === 'self' || input.source === 'change') {
      const switching = input.source === 'change' && input.fromReferralCode;
      const subject = switching
        ? `Patient requests to switch to your clinic (DocID ${input.targetReferralCode})`
        : `Patient requests to join your clinic (DocID ${input.targetReferralCode})`;
      const detail = switching
        ? `${input.patientName} is currently on DocID ${input.fromReferralCode} and wants to switch to your DocID ${input.targetReferralCode}.`
        : `${input.patientName} wants to attach to your DocID ${input.targetReferralCode}.`;
      const text = [detail, `Confirm: ${input.confirmUrl}`, `Reject: ${input.rejectUrl}`].join('\n');
      return {
        subject,
        text,
        html: this.htmlShell(
          subject,
          `<p><strong>${escapeHtml(input.patientName)}</strong> ${
            switching
              ? `is currently on DocID <strong>${escapeHtml(input.fromReferralCode || '')}</strong> and wants to switch to your DocID`
              : 'wants to attach to your DocID'
          } <strong>${escapeHtml(input.targetReferralCode)}</strong>.</p>
           <p>If you confirm, they will appear on your patient list. You can then prescribe modules.</p>`,
          input.confirmUrl,
          input.rejectUrl,
        ),
      };
    }

    const fromBit = input.fromReferralCode
      ? `from DocID ${input.fromReferralCode} to DocID ${input.targetReferralCode}`
      : `to DocID ${input.targetReferralCode}`;
    const subject = `Confirm doctor transfer to ${input.targetReferralCode}`;
    const text = [
      `An administrator requested transferring you ${fromBit} (Dr. ${input.doctorName}).`,
      `Confirm: ${input.confirmUrl}`,
      `Reject: ${input.rejectUrl}`,
    ].join('\n');
    return {
      subject,
      text,
      html: this.htmlShell(
        subject,
        `<p>An administrator requested transferring you <strong>${escapeHtml(fromBit)}</strong> (Dr. ${escapeHtml(input.doctorName)}).</p>
         <p>Nothing changes until you confirm.</p>`,
        input.confirmUrl,
        input.rejectUrl,
      ),
    };
  }

  private htmlShell(title: string, body: string, confirmUrl: string, rejectUrl: string): string {
    return `<!doctype html>
<html><body style="font-family:sans-serif;line-height:1.5;color:#111;padding:24px">
  <h2 style="margin:0 0 16px">${escapeHtml(title)}</h2>
  ${body}
  <p style="margin:24px 0">
    <a href="${confirmUrl}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:700">Confirm</a>
    <a href="${rejectUrl}" style="display:inline-block;margin-left:8px;background:#f3f4f6;color:#111;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:700">Reject</a>
  </p>
  <p style="font-size:12px;color:#6b7280">If the buttons do not work, copy these links:<br/>${escapeHtml(confirmUrl)}<br/>${escapeHtml(rejectUrl)}</p>
</body></html>`;
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
