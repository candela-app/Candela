import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { Public, Roles, StaffCan } from '../common/decorators';
import { User } from '../entities/user.entity';
import { EmergencyAuditService } from '../audit/emergency-audit.service';
import { AnnouncementsService } from './announcements.service';
import type { AnnouncementItem, CreateAnnouncementDto } from '@candela/shared';

@Controller('api/super-admin/announcements')
@Roles('super_admin')
export class SuperAdminAnnouncementsController {
  constructor(
    @Inject(AnnouncementsService)
    private readonly announcementsService: AnnouncementsService,
    @Inject(EmergencyAuditService) private readonly audit: EmergencyAuditService,
  ) {}

  /** Routine, so it is recorded without asking for a reason. */
  private async record(actor: User, action: string, item: Pick<AnnouncementItem, 'id' | 'title'>): Promise<void> {
    await this.audit.record({
      actor,
      action,
      resourceType: 'announcement',
      resourceId: item.id,
      reason: null,
      outcome: 'success',
      after: { title: item.title },
    });
  }

  @Get()
  @StaffCan('announcements')
  listAll() {
    return this.announcementsService.listAllAnnouncements();
  }

  @Post()
  @StaffCan('announcements', 'manage')
  async create(@CurrentUser() user: User, @Body() dto: CreateAnnouncementDto) {
    const item = await this.announcementsService.createAnnouncement(dto, user.id);
    await this.record(user, 'create_announcement', item);
    return item;
  }

  @Patch(':id/toggle-active')
  @StaffCan('announcements', 'manage')
  async toggleActive(@CurrentUser() user: User, @Param('id') id: string) {
    const item = await this.announcementsService.toggleActive(id);
    await this.record(user, 'update_announcement', item);
    return item;
  }

  @Patch(':id')
  @StaffCan('announcements', 'manage')
  async update(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: Partial<CreateAnnouncementDto>,
  ) {
    const item = await this.announcementsService.updateAnnouncement(id, dto);
    await this.record(user, 'update_announcement', item);
    return item;
  }

  @Delete(':id')
  @StaffCan('announcements', 'manage')
  async delete(@CurrentUser() user: User, @Param('id') id: string) {
    const { title } = await this.announcementsService.deleteAnnouncement(id);
    await this.record(user, 'delete_announcement', { id, title });
    return { success: true };
  }
}

@Controller('api/super-admin')
@Roles('super_admin')
export class SuperAdminRecipientsController {
  constructor(
    @Inject(AnnouncementsService)
    private readonly announcementsService: AnnouncementsService,
  ) {}

  @Get('recipients-search')
  @StaffCan('announcements', 'manage')
  searchRecipients(
    @CurrentUser() user: User,
    @Query('q') query: string,
    @Query('type') type?: 'hospital' | 'user',
  ) {
    return this.announcementsService.searchRecipients(user, query, type);
  }
}

@Controller('api/announcements')
export class UserAnnouncementsController {
  constructor(
    @Inject(AnnouncementsService)
    private readonly announcementsService: AnnouncementsService,
  ) {}

  @Get('public')
  @Public()
  getPublicActive() {
    return this.announcementsService.getPublicActive();
  }

  @Get('my-active')
  getMyActive(@CurrentUser() user: User) {
    return this.announcementsService.getActiveForUser(user);
  }

  @Post(':id/read')
  markRead(@CurrentUser() user: User, @Param('id') id: string) {
    return this.announcementsService.markRead(id, user.id);
  }

  @Post(':id/dismiss')
  markDismissed(@CurrentUser() user: User, @Param('id') id: string) {
    return this.announcementsService.markDismissed(id, user.id);
  }

  @Post('read-all')
  markAllRead(@CurrentUser() user: User) {
    return this.announcementsService.markAllRead(user.id);
  }
}
