import { Controller, Get, Inject } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/decorators';
import { User } from '../entities/user.entity';
import { RecordAccessService } from './record-access.service';

@Controller('api/me/record-access')
@Roles('patient')
export class RecordAccessController {
  constructor(@Inject(RecordAccessService) private readonly access: RecordAccessService) {}

  @Get()
  list(@CurrentUser() user: User) {
    return this.access.listForPatient(user.id);
  }
}
