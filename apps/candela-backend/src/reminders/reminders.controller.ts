import { Body, Controller, Get, Inject, Put } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/decorators';
import { User } from '../entities/user.entity';
import { SetPracticeRemindersDto } from './reminders.dto';
import { RemindersService } from './reminders.service';

@Controller('api/me/reminders')
@Roles('patient')
export class RemindersController {
  constructor(@Inject(RemindersService) private readonly reminders: RemindersService) {}

  @Get()
  read(@CurrentUser() user: User) {
    return this.reminders.read(user);
  }

  @Put()
  set(@CurrentUser() user: User, @Body() dto: SetPracticeRemindersDto) {
    return this.reminders.set(user, dto);
  }
}
