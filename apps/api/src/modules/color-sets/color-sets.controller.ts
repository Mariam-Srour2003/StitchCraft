import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { ColorSet } from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ColorSetImportResult, ColorSetsService } from './color-sets.service';
import { ColorSetFromPatternDto } from './dto/color-set-from-pattern.dto';
import { CreateColorSetDto } from './dto/create-color-set.dto';
import { ImportColorSetDto, MAX_IMPORT_TEXT_LENGTH } from './dto/import-color-set.dto';
import { UpdateColorSetDto } from './dto/update-color-set.dto';

/** The user's own colour sets. Every route is owner-only. */
@Controller('color-sets')
@UseGuards(JwtAuthGuard)
export class ColorSetsController {
  constructor(private readonly colorSets: ColorSetsService) {}

  @Get()
  findAll(@CurrentUser() user: RequestUser): Promise<ColorSet[]> {
    return this.colorSets.findAllForUser(user.id);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateColorSetDto): Promise<ColorSet> {
    return this.colorSets.create(user.id, dto);
  }

  /** From pasted text (JSON `text`) or a CSV upload (multipart `file`). */
  @Post('import')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMPORT_TEXT_LENGTH },
    }),
  )
  importText(
    @CurrentUser() user: RequestUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: ImportColorSetDto,
  ): Promise<ColorSetImportResult> {
    if (file && dto.text) throw new BadRequestException('Send pasted text or a file, not both');
    return this.colorSets.importText(user.id, dto, file?.buffer.toString('utf8'));
  }

  @Post('from-pattern')
  fromPattern(
    @CurrentUser() user: RequestUser,
    @Body() dto: ColorSetFromPatternDto,
  ): Promise<ColorSet> {
    return this.colorSets.fromPattern(user.id, dto);
  }

  @Get(':id')
  findOne(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<ColorSet> {
    return this.colorSets.findOne(user.id, id);
  }

  @Get(':id/export')
  async exportCsv(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
  ): Promise<StreamableFile> {
    const { name, csv } = await this.colorSets.exportCsv(user.id, id);
    const fileName = `${name.replace(/[^\w\- ]+/g, '').trim() || 'colours'}.csv`;
    return new StreamableFile(Buffer.from(csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  @Patch(':id')
  update(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: UpdateColorSetDto,
  ): Promise<ColorSet> {
    return this.colorSets.update(user.id, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<void> {
    return this.colorSets.remove(user.id, id);
  }
}
