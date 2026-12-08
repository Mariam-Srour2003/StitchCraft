import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';

import type { GalleryPage, Pattern, PublicPattern } from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CopySharedPatternDto } from './dto/copy-shared-pattern.dto';
import { GalleryQueryDto } from './dto/gallery-query.dto';
import { ReportPatternDto } from './dto/report-pattern.dto';
import { SharingService } from './sharing.service';

/**
 * Public, read-only access by share token, plus the actions a signed-in
 * visitor can take on someone else's shared pattern. Every route is rate
 * limited per client IP so tokens can't be probed quickly.
 */
@Controller('shared')
@UseGuards(PublicLookupRateLimitGuard)
export class PublicSharingController {
  constructor(private readonly sharing: SharingService) {}

  @Get(':token')
  get(@Param('token') token: string): Promise<PublicPattern> {
    return this.sharing.getPublic(token);
  }

  @Post(':token/copy')
  @UseGuards(JwtAuthGuard)
  copy(
    @CurrentUser() user: RequestUser,
    @Param('token') token: string,
    @Body() dto: CopySharedPatternDto,
  ): Promise<Pattern> {
    return this.sharing.copy(user.id, token, dto);
  }

  @Post(':token/report')
  @UseGuards(JwtAuthGuard)
  report(
    @CurrentUser() user: RequestUser,
    @Param('token') token: string,
    @Body() dto: ReportPatternDto,
  ): Promise<{ received: true; hiddenFromGallery: boolean }> {
    return this.sharing.report(user.id, token, dto);
  }
}

@Controller('gallery')
@UseGuards(PublicLookupRateLimitGuard)
export class GalleryController {
  constructor(private readonly sharing: SharingService) {}

  @Get()
  list(@Query() query: GalleryQueryDto): Promise<GalleryPage> {
    return this.sharing.gallery(query);
  }
}
