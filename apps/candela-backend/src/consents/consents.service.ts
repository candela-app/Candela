import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CONSENT_VERSION, ageFromIsoDate, type ConsentStatus, type SupportCallsSetting } from '@candela/shared';
import { In, Repository } from 'typeorm';
import { PatientProfile } from '../entities/patient-profile.entity';
import { UserConsent } from '../entities/user-consent.entity';
import { User } from '../entities/user.entity';
import { GiveConsentDto } from './consents.dto';

/** The version saved when a guardian agrees after the patient had already agreed as an adult. */
const GUARDIAN_AFTER_SELF = `${CONSENT_VERSION}-guardian`;

function isUnder18(patient: PatientProfile | null): boolean {
  const age = patient?.dateOfBirth ? ageFromIsoDate(patient.dateOfBirth) : null;
  return age !== null && age < 18;
}

@Injectable()
export class ConsentsService {
  constructor(
    @InjectRepository(UserConsent) private readonly consents: Repository<UserConsent>,
    @InjectRepository(PatientProfile) private readonly patients: Repository<PatientProfile>,
  ) {}

  async status(user: User): Promise<ConsentStatus> {
    const patient = user.role === 'patient' ? await this.patients.findOne({ where: { userId: user.id } }) : null;
    const guardianRequired = isUnder18(patient);
    const agreed = await this.consents.exists({
      where: guardianRequired
        ? { userId: user.id, version: In([CONSENT_VERSION, GUARDIAN_AFTER_SELF]), givenBy: 'guardian' }
        : { userId: user.id, version: In([CONSENT_VERSION, GUARDIAN_AFTER_SELF]) },
    });
    return {
      required: user.role !== 'super_admin' && !agreed,
      version: CONSENT_VERSION,
      // Google sign-up does not provide a number.
      phoneRequired: patient !== null && !user.phone?.trim(),
      birthDateRequired: patient !== null && !patient.dateOfBirth,
      guardianRequired,
    };
  }

  async give(user: User, dto: GiveConsentDto): Promise<ConsentStatus> {
    if (dto.version !== CONSENT_VERSION) {
      throw new ConflictException('This page has changed. Reload it and read the new version.');
    }
    if ((user.role === 'patient') === (dto.givenBy === 'staff')) {
      throw new BadRequestException('Choose who is agreeing.');
    }
    const patient = user.role === 'patient' ? await this.patients.findOne({ where: { userId: user.id } }) : null;
    if (patient && !patient.dateOfBirth) throw new BadRequestException('Add the patient’s date of birth first.');
    const under18 = isUnder18(patient);
    if (under18 && dto.givenBy === 'self') {
      throw new BadRequestException(
        'The date of birth on this account is for someone under 18. A parent or legal guardian must agree.',
      );
    }
    const byGuardian = dto.givenBy === 'guardian';
    // Someone agreed as an adult, and the date of birth then showed a child. That row is kept and this one is added.
    const afterSelf =
      under18 && (await this.consents.exists({ where: { userId: user.id, version: CONSENT_VERSION, givenBy: 'self' } }));
    // The first agreement stands: a second click must not replace it.
    await this.consents
      .createQueryBuilder()
      .insert()
      .values({
        userId: user.id,
        version: afterSelf ? GUARDIAN_AFTER_SELF : CONSENT_VERSION,
        givenBy: dto.givenBy,
        guardianName: byGuardian ? dto.guardianName! : null,
        guardianRelationship: byGuardian ? dto.guardianRelationship! : null,
      })
      .orIgnore()
      .execute();
    return this.status(user);
  }

  async supportCalls(user: User): Promise<SupportCallsSetting> {
    const patient = await this.patients.findOneOrFail({ where: { userId: user.id } });
    return { allowed: patient.supportCallsOffAt == null };
  }

  async setSupportCalls(user: User, allowed: boolean): Promise<SupportCallsSetting> {
    await this.patients.update({ userId: user.id }, { supportCallsOffAt: allowed ? null : new Date() });
    return { allowed };
  }
}
