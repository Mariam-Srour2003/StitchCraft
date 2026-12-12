import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';

import type { ShareStatus } from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PublishToGalleryDto } from './dto/publish-to-gallery.dto';
import { SetCommentsEnabledDto } from './dto/set-comments-enabled.dto';
import { SharingService } from './sharing.service';

/** Owner-only controls for sharing one pattern by link and in the gallery. */
@Controller('patterns/:id/share')
@UseGuards(JwtAuthGuard)
export class SharingController {
  constructor(private readonly sharing: SharingService) {}

  @Get()
  status(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<ShareStatus> {
    return this.sharing.status(user.id, id);
  }

  @Post()
  enable(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<ShareStatus> {
    return this.sharing.enableLink(user.id, id);
  }

  @Post('regenerate')
  regenerate(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<ShareStatus> {
    return this.sharing.regenerateLink(user.id, id);
  }

  @Delete()
  revoke(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<ShareStatus> {
    return this.sharing.revokeLink(user.id, id);
  }

  @Put('gallery')
  publish(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: PublishToGalleryDto,
  ): Promise<ShareStatus> {
    return this.sharing.publish(user.id, id, dto);
  }

  @Put('comments')
  setComments(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: SetCommentsEnabledDto,
  ): Promise<ShareStatus> {
    return this.sharing.setCommentsEnabled(user.id, id, dto.enabled);
  }

  @Delete('gallery')
  unpublish(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<ShareStatus> {
    return this.sharing.unpublish(user.id, id);
  }
}
