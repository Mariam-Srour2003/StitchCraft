import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import type {
  ModerationCommentPage,
  ModerationPatternView,
  ModerationQueuePage,
  ResolveCommentReportsResult,
  ResolveReportsResult,
} from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CommentModerationService } from './comment-moderation.service';
import { ModerationQueueQueryDto } from './dto/moderation-queue-query.dto';
import { ResolveCommentReportsDto } from './dto/resolve-comment-reports.dto';
import { ResolveReportsDto } from './dto/resolve-reports.dto';
import { ModerationService } from './moderation.service';

/** The report review queue. Moderators and admins only. */
@Controller('moderation')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('moderator', 'admin')
export class ModerationController {
  constructor(
    private readonly moderation: ModerationService,
    private readonly comments: CommentModerationService,
  ) {}

  @Get('reports')
  queue(@Query() query: ModerationQueueQueryDto): Promise<ModerationQueuePage> {
    return this.moderation.queue(query);
  }

  @Get('patterns/:patternId')
  view(@Param('patternId') patternId: string): Promise<ModerationPatternView> {
    return this.moderation.view(patternId);
  }

  @Post('patterns/:patternId/resolve')
  @HttpCode(HttpStatus.OK)
  resolve(
    @CurrentUser() user: RequestUser,
    @Param('patternId') patternId: string,
    @Body() dto: ResolveReportsDto,
  ): Promise<ResolveReportsResult> {
    return this.moderation.resolve(user.id, patternId, dto);
  }

  @Get('comment-reports')
  commentQueue(@Query() query: ModerationQueueQueryDto): Promise<ModerationCommentPage> {
    return this.comments.queue(query);
  }

  @Post('comments/:commentId/resolve')
  @HttpCode(HttpStatus.OK)
  resolveComment(
    @CurrentUser() user: RequestUser,
    @Param('commentId') commentId: string,
    @Body() dto: ResolveCommentReportsDto,
  ): Promise<ResolveCommentReportsResult> {
    return this.comments.resolve(user.id, commentId, dto);
  }
}
