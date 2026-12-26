import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CONSENT_VERSION, ageFromIsoDate, type ConsentStatus } from '@candela/shared';
import { Repository } from 'typeorm';
import { PatientProfile } from '../entities/patient-profile.entity';
import { UserConsent } from '../entities/user-consent.entity';
import { User } from '../entities/user.entity';
import { GiveConsentDto } from './consents.dto';

@Injectable()
export class ConsentsService {
  constructor(
    @InjectRepository(UserConsent) private readonly consents: Repository<UserConsent>,
    @InjectRepository(PatientProfile) private readonly patients: Repository<PatientProfile>,
  ) {}

  async status(user: User): Promise<ConsentStatus> {
    const required =
      user.role !== 'super_admin' &&
      !(await this.consents.exists({ where: { userId: user.id, version: CONSENT_VERSION } }));
    return { required, version: CONSENT_VERSION };
  }

  async give(user: User, dto: GiveConsentDto): Promise<ConsentStatus> {
    if (dto.version !== CONSENT_VERSION) {
      throw new ConflictException('This page has changed. Reload it and read the new version.');
    }
    if ((user.role === 'patient') === (dto.givenBy === 'staff')) {
      throw new BadRequestException('Choose who is agreeing.');
    }
    if (dto.givenBy === 'self') {
      const patient = await this.patients.findOne({ where: { userId: user.id } });
      const age = patient?.dateOfBirth ? ageFromIsoDate(patient.dateOfBirth) : null;
      if (age !== null && age < 18) {
        throw new BadRequestException(
          'The date of birth on this account is for someone under 18. A parent or legal guardian must agree.',
        );
      }
    }
    const byGuardian = dto.givenBy === 'guardian';
    // The first agreement stands: a second click must not replace it.
    await this.consents
      .createQueryBuilder()
      .insert()
      .values({
        userId: user.id,
        version: dto.version,
        givenBy: dto.givenBy,
        guardianName: byGuardian ? dto.guardianName! : null,
        guardianRelationship: byGuardian ? dto.guardianRelationship! : null,
      })
      .orIgnore()
      .execute();
    return { required: false, version: CONSENT_VERSION };
  }
}
