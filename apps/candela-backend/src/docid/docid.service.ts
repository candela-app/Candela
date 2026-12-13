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
import { DataSource, In, LessThan, MoreThanOrEqual, Repository } from 'typeorm';
import { isValidReferralCode } from '../common/referral-code';
import { lockDoctorOrganizationAnchors, lockDoctorOrganizationMemberships, lockDocIdRequests, lockPatientRows } from '../common/doctor-organization-lock';
import { DocIdHistory } from '../entities/docid-history.entity';
import { DocIdRequest, DocIdRequestSource } from '../entities/docid-request.entity';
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
  targetReferralCode: string;
  targetDoctorName: string;
  fromReferralCode: string | null;
  recipientRole: 'doctor' | 'patient';
  expiresAt: string;
};

export type DocIdRequestPreview = PendingDocIdView & {
  patientName: string;
  status: DocIdRequest['status'];
};

export type IncomingDocIdRequestView = {
  id: string;
  source: 'self' | 'change';
  patientName: string;
  patientEmail: string;
  targetReferralCode: string;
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
      return this.createAndNotify(patient, doctor, 'self', explicitOrganizationId);
    }
    // Same-org doctor change: preserve patient.organization_id. Cross-org requires explicit org.
    return this.createAndNotify(patient, doctor, 'change', explicitOrganizationId);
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
    await this.memberships.assertAdminManagesDoctor(admin, patient.doctorId);
    const doctor = await this.requireDoctorByCode(rawCode);
    await this.memberships.assertAdminManagesDoctor(admin, doctor.userId);
    if (patient.doctorId === doctor.userId) {
      throw new ConflictException('Patient is already linked to this doctor');
    }
    // Preserve patient organisation (internal only).
    return this.createAndNotify(patient, doctor, 'internal');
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
    return this.createAndNotify(patient, doctor, 'internal', targetOrganizationId);
  }

  async previewByToken(token: string): Promise<DocIdRequestPreview> {
    const request = await this.requireByToken(token);
    await this.expireIfNeeded(request);
    return this.toPreview(request);
  }

  async settleByToken(token: string, accept: boolean): Promise<DocIdRequestPreview> {
    const request = await this.requireByToken(token);
    await this.settle(request, accept);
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
    await this.settle(request, accept);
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
      open.push({
        id: request.id,
        source: request.source === 'change' ? 'change' : 'self',
        patientName: request.patient.user.name,
        patientEmail: request.patient.user.email,
        targetReferralCode: request.toDoctor.referralCode,
        createdAt: request.createdAt.toISOString(),
        expiresAt: request.expiresAt.toISOString(),
      });
    }
    return open;
  }

  async resendByPatient(user: User): Promise<DocIdRequestResult> {
    const patient = await this.patients.findOne({
      where: { userId: user.id },
      relations: ['user'],
    });
    if (!patient) {
      throw new NotFoundException('Patient record not found');
    }

    const request = await this.requests.findOne({
      where: { patientId: patient.userId, status: 'pending' },
      relations: ['toDoctor', 'toDoctor.user', 'patient', 'patient.user', 'fromDoctor'],
      order: { createdAt: 'DESC' },
    });
    if (!request) {
      throw new NotFoundException('No pending DocID request found to resend');
    }
    if (await this.expireIfNeeded(request)) {
      throw new GoneException('Your pending request has expired. Please submit a new request.');
    }

    const rawToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + this.ttlMs());
    request.tokenHash = hashToken(rawToken);
    request.expiresAt = expiresAt;
    const resend = await this.requests.update(
      { id: request.id, status: 'pending', expiresAt: MoreThanOrEqual(new Date()) },
      { tokenHash: request.tokenHash, expiresAt },
    );
    if (!resend.affected) {
      throw new ConflictException('The request is no longer pending. Refresh and try again.');
    }

    const recipient = await this.users.findOne({ where: { id: request.recipientUserId } });
    if (!recipient) {
      throw new NotFoundException('Mail recipient not found');
    }

    const recipientRole: 'doctor' | 'patient' = request.recipientUserId === request.toDoctorId ? 'doctor' : 'patient';
    const frontendUrl = (this.config.get<string>('FRONTEND_URL') || 'http://localhost:3000').replace(/\/$/, '');
    const confirmUrl = `${frontendUrl}/docid/confirm?token=${rawToken}`;
    const rejectUrl = `${frontendUrl}/docid/reject?token=${rawToken}`;
    const mail = this.buildMail({
      source: request.source,
      recipientRole,
      patientName: patient.user.name,
      patientEmail: patient.user.email,
      doctorName: request.toDoctor.user.name,
      targetReferralCode: request.toDoctor.referralCode,
      fromReferralCode: request.fromReferralCode,
      confirmUrl,
      rejectUrl,
    });

    let emailSent = false;
    try {
      emailSent = await this.mail.send({
        to: recipient.email,
        ...mail,
      });
    } catch {
      emailSent = false;
    }

    if (!emailSent && (this.config.get<string>('MAIL_TRANSPORT') || 'log').trim().toLowerCase() === 'log') {
      console.log(`[mail] DocID ${request.source} ${recipientRole} confirm (resend): ${confirmUrl}`);
      console.log(`[mail] DocID ${request.source} ${recipientRole} reject (resend): ${rejectUrl}`);
    }

    return {
      emailSent,
      recipientRole,
      targetReferralCode: request.toDoctor.referralCode,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async cancelByPatient(user: User): Promise<{ success: boolean }> {
    const patient = await this.patients.findOne({
      where: { userId: user.id },
    });
    if (!patient) {
      throw new NotFoundException('Patient record not found');
    }

    const request = await this.requests.findOne({
      where: { patientId: patient.userId, status: 'pending' },
      order: { createdAt: 'DESC' },
    });
    if (!request) {
      throw new NotFoundException('No pending DocID request found to cancel');
    }

    const result = await this.requests.update(
      { id: request.id, status: 'pending' },
      { status: 'rejected', resolvedAt: new Date() },
    );
    if (!result.affected) throw new ConflictException('The request is no longer pending');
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
    await this.requests.update(
      { toDoctorId: doctorUserId, status: 'pending' },
      { status: 'rejected', resolvedAt: new Date() },
    );
    await this.requests.update(
      { recipientUserId: doctorUserId, status: 'pending' },
      { status: 'rejected', resolvedAt: new Date() },
    );
  }

  private async createAndNotify(
    patient: PatientProfile,
    toDoctor: DoctorProfile,
    source: DocIdRequestSource,
    explicitOrganizationId?: string,
  ): Promise<DocIdRequestResult> {
    await this.requests.update(
      { patientId: patient.userId, status: 'pending' },
      { status: 'rejected', resolvedAt: new Date() },
    );

    const targetOrganizationId = await this.resolveRequestTargetOrganization(
      patient,
      toDoctor.userId,
      explicitOrganizationId,
    );

    const fromReferralCode = patient.doctor?.referralCode ?? null;
    const recipientIsDoctor = source === 'self' || source === 'change';
    const recipientUserId = recipientIsDoctor ? toDoctor.userId : patient.userId;
    const recipientRole: 'doctor' | 'patient' = recipientIsDoctor ? 'doctor' : 'patient';
    const rawToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + this.ttlMs());

    await this.requests.save(
      this.requests.create({
        patientId: patient.userId,
        fromDoctorId: patient.doctorId,
        fromReferralCode,
        toDoctorId: toDoctor.userId,
        targetOrganizationId,
        source,
        status: 'pending',
        tokenHash: hashToken(rawToken),
        recipientUserId,
        expiresAt,
        resolvedAt: null,
      }),
    );

    const recipient = await this.users.findOne({ where: { id: recipientUserId } });
    if (!recipient) {
      throw new NotFoundException('Mail recipient not found');
    }

    const frontendUrl = (this.config.get<string>('FRONTEND_URL') || 'http://localhost:3000').replace(
      /\/$/,
      '',
    );
    const confirmUrl = `${frontendUrl}/docid/confirm?token=${rawToken}`;
    const rejectUrl = `${frontendUrl}/docid/reject?token=${rawToken}`;
    const mail = this.buildMail({
      source,
      recipientRole,
      patientName: patient.user.name,
      patientEmail: patient.user.email,
      doctorName: toDoctor.user.name,
      targetReferralCode: toDoctor.referralCode,
      fromReferralCode,
      confirmUrl,
      rejectUrl,
    });

    let emailSent = false;
    try {
      emailSent = await this.mail.send({
        to: recipient.email,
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
      targetReferralCode: toDoctor.referralCode,
      expiresAt: expiresAt.toISOString(),
    };
  }

  private async settle(request: DocIdRequest, accept: boolean): Promise<void> {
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
      if (locked.status !== 'pending') throw new ConflictException(locked.status === 'accepted' ? 'This request was already accepted' : 'This request was already rejected');
      if (locked.expiresAt.getTime() < Date.now()) {
        locked.status = 'rejected'; locked.resolvedAt = new Date(); await requestRepo.save(locked);
        expired = true;
        return;
      }
      if (!accept) {
        locked.status = 'rejected'; locked.resolvedAt = new Date(); await requestRepo.save(locked);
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
      await patientRepo.save(patient);
      locked.status = 'accepted'; locked.resolvedAt = new Date(); await requestRepo.save(locked);
      Object.assign(request, locked);
    });
    if (expired) throw new GoneException('This confirmation link has expired');
  }
  private async resolveRequestTargetOrganization(
    patient: PatientProfile,
    toDoctorId: string,
    explicitOrganizationId?: string,
  ): Promise<string> {
    const activeOrgIds = await this.memberships.listActiveMembershipOrganizationIds(toDoctorId);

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
    if (request.status !== 'pending') {
      return false;
    }
    if (request.expiresAt.getTime() >= Date.now()) {
      return false;
    }
    const result = await this.requests.update(
      { id: request.id, status: 'pending', expiresAt: LessThan(new Date()) },
      { status: 'rejected', resolvedAt: new Date() },
    );
    if (!result.affected) return true;
    request.status = 'rejected';
    request.resolvedAt = new Date();
    return true;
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
      targetReferralCode: request.toDoctor.referralCode,
      targetDoctorName: request.toDoctor.user.name,
      fromReferralCode: request.fromReferralCode,
      recipientRole: request.source === 'internal' ? 'patient' : 'doctor',
      expiresAt: request.expiresAt.toISOString(),
    };
  }

  private toPreview(request: DocIdRequest): DocIdRequestPreview {
    return {
      ...this.toPendingView(request),
      patientName: request.patient.user.name,
      status: request.status,
    };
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
