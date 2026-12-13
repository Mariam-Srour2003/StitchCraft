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
  Query,
  UseGuards,
} from '@nestjs/common';

import type {
  ChallengeDetail,
  ChallengeEntryCard,
  ChallengeEntryPage,
  ChallengeSummary,
  EligiblePattern,
} from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ChallengesService } from './challenges.service';
import { CreateChallengeDto, UpdateChallengeDto } from './dto/challenge-fields.dto';
import {
  ChallengeEntriesQueryDto,
  ListChallengesQueryDto,
  SubmitChallengeEntryDto,
} from './dto/challenge-queries.dto';

/**
 * Challenges. Anyone may browse; signed-in users enter their own gallery
 * patterns; only moderators and admins create, edit or delete challenges
 * (RolesGuard reads the role from the database on every request).
 */
@Controller('challenges')
@UseGuards(PublicLookupRateLimitGuard)
export class ChallengesController {
  constructor(private readonly challenges: ChallengesService) {}

  @Get()
  list(@Query() query: ListChallengesQueryDto): Promise<ChallengeSummary[]> {
    return this.challenges.list(query.status);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  detail(
    @CurrentUser() user: RequestUser | undefined,
    @Param('id') id: string,
  ): Promise<ChallengeDetail> {
    return this.challenges.detail(user?.id ?? null, id);
  }

  @Get(':id/entries')
  @UseGuards(OptionalJwtAuthGuard)
  entries(
    @CurrentUser() user: RequestUser | undefined,
    @Param('id') id: string,
    @Query() query: ChallengeEntriesQueryDto,
  ): Promise<ChallengeEntryPage> {
    return this.challenges.entries(user?.id ?? null, id, query);
  }

  @Get(':id/eligible-patterns')
  @UseGuards(JwtAuthGuard)
  eligible(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<EligiblePattern[]> {
    return this.challenges.eligiblePatterns(user.id, id);
  }

  @Post(':id/entries')
  @UseGuards(JwtAuthGuard)
  submit(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: SubmitChallengeEntryDto,
  ): Promise<ChallengeEntryCard> {
    return this.challenges.submit(user.id, id, dto.patternId);
  }

  @Delete(':id/entries/:entryId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  withdraw(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Param('entryId') entryId: string,
  ): Promise<void> {
    return this.challenges.withdraw(user.id, id, entryId);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('moderator', 'admin')
  create(
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateChallengeDto,
  ): Promise<ChallengeDetail> {
    return this.challenges.create(user.id, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('moderator', 'admin')
  update(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: UpdateChallengeDto,
  ): Promise<ChallengeDetail> {
    return this.challenges.update(user.id, id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('moderator', 'admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): Promise<void> {
    return this.challenges.remove(id);
  }
}
