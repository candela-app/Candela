import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { Public } from '../common/decorators';
import { ContactMessageDto } from './contact.dto';
import { ContactService } from './contact.service';

/** Public: people without an account need to reach us too. */
@Public()
@Controller('api/contact')
export class ContactController {
  constructor(@Inject(ContactService) private readonly contact: ContactService) {}

  @Post()
  @HttpCode(200)
  send(@Body() dto: ContactMessageDto) {
    return this.contact.send(dto);
  }
}
