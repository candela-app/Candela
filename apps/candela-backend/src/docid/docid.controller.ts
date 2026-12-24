import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { EmergencyAuditService } from '../audit/emergency-audit.service';
import { CurrentUser } from '../common/current-user.decorator';
import { Public, Roles } from '../common/decorators';
import { readEmergencyReason, requireEmergencyReason } from '../common/emergency-access';
import { User } from '../entities/user.entity';
import {
  CrossOrganizationTransferDocIdDto,
  RequestDocIdDto,
  TransferDocIdDto,
} from './docid.dto';
import { DocIdService } from './docid.service';

@Controller('api/docid')
export class DocIdController {
  constructor(
    @Inject(DocIdService) private readonly docid: DocIdService,
    @Inject(EmergencyAuditService) private readonly emergencyAudit: EmergencyAuditService,
  ) {}

  @Roles('patient')
  @Post('requests')
  requestAttach(@CurrentUser() user: User, @Body() dto: RequestDocIdDto) {
    return this.docid.requestByPatient(user, dto.referralCode, dto.organizationId);
  }

  @Roles('patient')
  @Post('requests/resend')
  resendAttach(@CurrentUser() user: User) {
    return this.docid.resendByPatient(user);
  }

  @Roles('patient')
  @Post('requests/cancel')
  cancelAttach(@CurrentUser() user: User) {
    return this.docid.cancelByPatient(user);
  }

  @Roles('admin')
  @Post('transfers')
  requestTransfer(@CurrentUser() user: User, @Body() dto: TransferDocIdDto) {
    return this.docid.requestByAdmin(user, dto.patientId, dto.referralCode);
  }

  @Roles('super_admin')
  @Post('cross-organization-transfers')
  async requestCrossOrganizationTransfer(
    @CurrentUser() user: User,
    @Body() dto: CrossOrganizationTransferDocIdDto,
    @Req() req: Request,
  ) {
    const reason = requireEmergencyReason(user, readEmergencyReason(req));
    try {
      const result = await this.docid.requestCrossOrganizationTransfer(
        user,
        dto.patientId,
        dto.referralCode,
        dto.organizationId,
      );
      await this.emergencyAudit.record({
        actor: user,
        organizationId: dto.organizationId,
        resourceType: 'patient',
        resourceId: dto.patientId,
        action: 'cross_organization_transfer_request',
        reason,
        outcome: 'success',
        after: {
          referralCode: dto.referralCode,
          targetReferralCode: result.targetReferralCode,
          emailSent: result.emailSent,
        },
        notifyHospitalAdmins: true,
      });
      return result;
    } catch (err) {
      await this.emergencyAudit.record({
        actor: user,
        organizationId: dto.organizationId,
        resourceType: 'patient',
        resourceId: dto.patientId,
        action: 'cross_organization_transfer_request',
        reason,
        outcome: 'failure',
        errorMessage: err instanceof Error ? err.message : 'failed',
      });
      throw err;
    }
  }

  @Roles('doctor')
  @Get('incoming')
  listIncoming(@CurrentUser() user: User) {
    return this.docid.listIncomingForDoctor(user.id);
  }

  @Public()
  @Get('requests/token/:token')
  previewByToken(@Param('token') token: string) {
    return this.docid.previewByToken(token);
  }

  @Public()
  @Post('requests/token/:token/accept')
  acceptByToken(@Param('token') token: string) {
    return this.docid.settleByToken(token, true);
  }

  @Public()
  @Post('requests/token/:token/reject')
  rejectByToken(@Param('token') token: string) {
    return this.docid.settleByToken(token, false);
  }

  @Post('requests/:id/accept')
  acceptMine(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.docid.settleAsRecipient(user, id, true);
  }

  @Post('requests/:id/reject')
  rejectMine(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.docid.settleAsRecipient(user, id, false);
  }
}
