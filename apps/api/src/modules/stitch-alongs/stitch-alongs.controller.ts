import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';

import type { SalDetail, SalHostPattern, SalSummary, SalUpdate } from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import { CommentBodyDto } from '../community/dto/comment-body.dto';
import {
  CreateSalDto,
  ListSalsQueryDto,
  SalParticipationDto,
  SalProgressDto,
  UpdateSalDto,
} from './dto/sal.dto';
import { StitchAlongsService } from './stitch-alongs.service';

/**
 * Stitch-alongs. Anyone may browse the schedule; any signed-in user may host
 * one with their own pattern, join, tick parts off and leave. Only the host
 * edits, deletes or posts updates (checked in the service).
 */
@Controller('sals')
@UseGuards(PublicLookupRateLimitGuard)
export class StitchAlongsController {
  constructor(private readonly sals: StitchAlongsService) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  list(
    @CurrentUser() user: RequestUser | undefined,
    @Query() query: ListSalsQueryDto,
  ): Promise<SalSummary[]> {
    return this.sals.list(user?.id ?? null, query.scope ?? 'all');
  }

  /** Declared before `:id` so it is not taken for an id. */
  @Get('host-patterns')
  @UseGuards(JwtAuthGuard)
  hostPatterns(@CurrentUser() user: RequestUser): Promise<SalHostPattern[]> {
    return this.sals.hostPatterns(user.id);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  detail(
    @CurrentUser() user: RequestUser | undefined,
    @Param('id') id: string,
  ): Promise<SalDetail> {
    return this.sals.detail(user?.id ?? null, id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateSalDto): Promise<SalDetail> {
    return this.sals.create(user.id, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: UpdateSalDto,
  ): Promise<SalDetail> {
    return this.sals.update(user.id, id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<void> {
    return this.sals.remove(user.id, id);
  }

  @Put(':id/participation')
  @UseGuards(JwtAuthGuard)
  join(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: SalParticipationDto,
  ): Promise<SalDetail> {
    return this.sals.join(user.id, id, dto.showName);
  }

  @Patch(':id/participation')
  @UseGuards(JwtAuthGuard)
  setShowName(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: SalParticipationDto,
  ): Promise<SalDetail> {
    return this.sals.setShowName(user.id, id, dto.showName ?? false);
  }

  @Delete(':id/participation')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  leave(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<void> {
    return this.sals.leave(user.id, id);
  }

  @Put(':id/parts/:index/progress')
  @UseGuards(JwtAuthGuard)
  progress(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Param('index', ParseIntPipe) index: number,
    @Body() dto: SalProgressDto,
  ): Promise<SalDetail> {
    return this.sals.setProgress(user.id, id, index, dto.done);
  }

  @Get(':id/updates')
  updates(@Param('id') id: string): Promise<SalUpdate[]> {
    return this.sals.listUpdates(id);
  }

  @Post(':id/updates')
  @UseGuards(JwtAuthGuard)
  postUpdate(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: CommentBodyDto,
  ): Promise<SalUpdate> {
    return this.sals.postUpdate(user.id, id, dto.body);
  }

  @Delete(':id/updates/:updateId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteUpdate(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Param('updateId') updateId: string,
  ): Promise<void> {
    return this.sals.deleteUpdate(user.id, id, updateId);
  }
}
