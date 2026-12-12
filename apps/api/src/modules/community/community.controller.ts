import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';

import type {
  CommentPage,
  LikeState,
  PatternLikerPage,
  PublicComment,
  ReportCommentResult,
} from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import { CommunityService } from './community.service';
import { CommentBodyDto } from './dto/comment-body.dto';
import { CommentPageQueryDto } from './dto/comment-page-query.dto';
import { ReportCommentDto } from './dto/report-comment.dto';

/**
 * Likes and comments on a shared pattern, addressed by its share token like
 * the rest of the public pattern page. Rate limited per IP like `/shared`,
 * and per user for likes and comments (CommunityRateLimits).
 */
@Controller('shared/:token')
@UseGuards(PublicLookupRateLimitGuard)
export class PatternCommunityController {
  constructor(private readonly community: CommunityService) {}

  @Get('like')
  @UseGuards(JwtAuthGuard)
  likeState(@CurrentUser() user: RequestUser, @Param('token') token: string): Promise<LikeState> {
    return this.community.likeState(user.id, token);
  }

  @Put('like')
  @UseGuards(JwtAuthGuard)
  like(@CurrentUser() user: RequestUser, @Param('token') token: string): Promise<LikeState> {
    return this.community.setLike(user.id, token, true);
  }

  @Delete('like')
  @UseGuards(JwtAuthGuard)
  unlike(@CurrentUser() user: RequestUser, @Param('token') token: string): Promise<LikeState> {
    return this.community.setLike(user.id, token, false);
  }

  @Get('comments')
  @UseGuards(OptionalJwtAuthGuard)
  comments(
    @CurrentUser() user: RequestUser | undefined,
    @Param('token') token: string,
    @Query() query: CommentPageQueryDto,
  ): Promise<CommentPage> {
    return this.community.listComments(user?.id ?? null, token, query);
  }

  @Post('comments')
  @UseGuards(JwtAuthGuard)
  comment(
    @CurrentUser() user: RequestUser,
    @Param('token') token: string,
    @Body() dto: CommentBodyDto,
  ): Promise<PublicComment> {
    return this.community.createComment(user.id, token, dto.body);
  }
}

/** Acting on one comment: its author edits, author/owner/moderators delete, others report. */
@Controller('comments/:id')
@UseGuards(JwtAuthGuard)
export class CommentsController {
  constructor(private readonly community: CommunityService) {}

  @Patch()
  update(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: CommentBodyDto,
  ): Promise<PublicComment> {
    return this.community.updateComment(user.id, id, dto.body);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<void> {
    return this.community.deleteComment(user.id, id);
  }

  @Post('report')
  report(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: ReportCommentDto,
  ): Promise<ReportCommentResult> {
    return this.community.reportComment(user.id, id, dto);
  }
}

/** For a pattern's owner: who liked it. */
@Controller('patterns/:id/likes')
@UseGuards(JwtAuthGuard)
export class PatternLikersController {
  constructor(private readonly community: CommunityService) {}

  @Get()
  likers(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Query() query: CommentPageQueryDto,
  ): Promise<PatternLikerPage> {
    return this.community.likers(user.id, id, query);
  }
}
