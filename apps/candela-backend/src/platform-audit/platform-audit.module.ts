import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlatformAuditLog } from '../entities/platform-audit-log.entity';
import { PlatformAuditService } from './platform-audit.service';

@Module({
  imports: [TypeOrmModule.forFeature([PlatformAuditLog])],
  providers: [PlatformAuditService],
  exports: [PlatformAuditService],
})
export class PlatformAuditModule {}
