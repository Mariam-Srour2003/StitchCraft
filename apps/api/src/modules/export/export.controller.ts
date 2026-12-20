import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';

import { ExportResponse } from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BoardPagesQueryDto } from './dto/board-pages-query.dto';
import { CreateExportDto } from './dto/create-export.dto';
import { ExportService } from './export.service';
import { HEAVY_RATE_LIMIT, RateLimit } from '../../common/rate-limit/route-rate-limit';

@Controller('exports')
@UseGuards(JwtAuthGuard)
export class ExportController {
  constructor(private readonly exportService: ExportService) {}

  @Post(':patternId')
  @RateLimit(HEAVY_RATE_LIMIT)
  create(
    @CurrentUser() user: RequestUser,
    @Param('patternId') patternId: string,
    @Body() body: CreateExportDto,
  ): Promise<ExportResponse> {
    return this.exportService.generate(user.id, patternId, { paper: body.paper });
  }

  /** Fuse beads: a board map plus one real-size page per pegboard (`?paper=a4|letter`). */
  @Get(':patternId/boards.pdf')
  async boardPages(
    @CurrentUser() user: RequestUser,
    @Param('patternId') patternId: string,
    @Query() query: BoardPagesQueryDto,
  ): Promise<StreamableFile> {
    const { filename, pdf } = await this.exportService.boardPages(
      user.id,
      patternId,
      query.paper ?? 'a4',
    );
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `attachment; filename="${filename}"`,
      length: pdf.length,
    });
  }

  /** Fresh signed links for the last export (the links themselves expire). */
  @Get(':patternId')
  links(
    @CurrentUser() user: RequestUser,
    @Param('patternId') patternId: string,
  ): Promise<ExportResponse> {
    return this.exportService.links(user.id, patternId);
  }
}
