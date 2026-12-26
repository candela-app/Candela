import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PatientProfile } from '../entities/patient-profile.entity';
import { UserConsent } from '../entities/user-consent.entity';
import { ConsentsController } from './consents.controller';
import { ConsentsService } from './consents.service';

@Module({
  imports: [TypeOrmModule.forFeature([UserConsent, PatientProfile])],
  controllers: [ConsentsController],
  providers: [ConsentsService],
})
export class ConsentsModule {}
