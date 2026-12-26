import { Body, Controller, Get, HttpCode, Inject, Post, Put } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { User } from '../entities/user.entity';
import { Roles } from '../common/decorators';
import { GiveConsentDto, SupportCallsDto } from './consents.dto';
import { ConsentsService } from './consents.service';

@Controller('api/me/consent')
export class ConsentsController {
  constructor(@Inject(ConsentsService) private readonly consents: ConsentsService) {}

  @Get()
  status(@CurrentUser() user: User) {
    return this.consents.status(user);
  }

  @Post()
  @HttpCode(200)
  give(@CurrentUser() user: User, @Body() dto: GiveConsentDto) {
    return this.consents.give(user, dto);
  }

  @Get('support-calls')
  @Roles('patient')
  supportCalls(@CurrentUser() user: User) {
    return this.consents.supportCalls(user);
  }

  @Put('support-calls')
  @Roles('patient')
  setSupportCalls(@CurrentUser() user: User, @Body() dto: SupportCallsDto) {
    return this.consents.setSupportCalls(user, dto.allowed);
  }
}
