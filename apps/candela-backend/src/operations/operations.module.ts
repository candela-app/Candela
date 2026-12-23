import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OperationIdempotencyService } from '../common/operation-idempotency.service';
import { AdminOperation } from '../entities/admin-operation.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AdminOperation])],
  providers: [OperationIdempotencyService],
  exports: [OperationIdempotencyService],
})
export class OperationsModule {}
