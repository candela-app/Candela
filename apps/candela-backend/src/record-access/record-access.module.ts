import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RecordAccessLog } from '../entities/record-access-log.entity';
import { User } from '../entities/user.entity';
import { RecordAccessController } from './record-access.controller';
import { RecordAccessInterceptor } from './record-access.interceptor';
import { RecordAccessService } from './record-access.service';

@Module({
  imports: [TypeOrmModule.forFeature([RecordAccessLog, User])],
  controllers: [RecordAccessController],
  providers: [RecordAccessService, { provide: APP_INTERCEPTOR, useClass: RecordAccessInterceptor }],
})
export class RecordAccessModule {}
