import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';

import { StashEntry } from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { MergeStashDto, StashEntryDto, StashEntryRefDto } from './dto/stash-entry.dto';
import { StashService } from './stash.service';

/**
 * The signed-in user's stash (#62). Keys (bead lines, mosaic sizes) can hold
 * any character, so they travel in the body or query string, never the path.
 */
@Controller('stash')
@UseGuards(JwtAuthGuard)
export class StashController {
  constructor(private readonly stash: StashService) {}

  @Get()
  list(@CurrentUser() user: RequestUser): Promise<StashEntry[]> {
    return this.stash.list(user.id);
  }

  /** Sets one item's quantity; 0 removes it. Answers the entry, or null when removed. */
  @Put('entries')
  upsert(@CurrentUser() user: RequestUser, @Body() dto: StashEntryDto): Promise<StashEntry | null> {
    return this.stash.upsert(user.id, dto);
  }

  /** Adds quantities to the saved stash and answers all of it. */
  @Post('merge')
  @HttpCode(HttpStatus.OK)
  merge(@CurrentUser() user: RequestUser, @Body() dto: MergeStashDto): Promise<StashEntry[]> {
    return this.stash.merge(user.id, dto);
  }

  @Delete('entries')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: RequestUser, @Query() ref: StashEntryRefDto): Promise<void> {
    return this.stash.remove(user.id, ref);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  clear(@CurrentUser() user: RequestUser): Promise<void> {
    return this.stash.clear(user.id);
  }
}
