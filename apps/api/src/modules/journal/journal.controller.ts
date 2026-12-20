import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { JOURNAL_LIMITS, JournalEntry, ProjectJournal } from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { HEAVY_RATE_LIMIT, RateLimit } from '../../common/rate-limit/route-rate-limit';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateJournalEntryDto } from './dto/create-journal-entry.dto';
import { JournalService } from './journal.service';

@Controller('projects/:projectId/journal')
@UseGuards(JwtAuthGuard)
export class JournalController {
  constructor(private readonly journal: JournalService) {}

  @Get()
  list(
    @CurrentUser() user: RequestUser,
    @Param('projectId') projectId: string,
  ): Promise<ProjectJournal> {
    return this.journal.list(user.id, projectId);
  }

  /** Multipart: `note`, `minutes`, `workedOn` and an optional `photo`. */
  @Post()
  @RateLimit(HEAVY_RATE_LIMIT)
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: JOURNAL_LIMITS.photoBytes },
    }),
  )
  create(
    @CurrentUser() user: RequestUser,
    @Param('projectId') projectId: string,
    @Body() dto: CreateJournalEntryDto,
    @UploadedFile() photo: Express.Multer.File | undefined,
  ): Promise<JournalEntry> {
    return this.journal.create(user.id, projectId, dto, photo);
  }

  @Delete(':entryId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: RequestUser,
    @Param('projectId') projectId: string,
    @Param('entryId') entryId: string,
  ): Promise<void> {
    return this.journal.remove(user.id, projectId, entryId);
  }
}
