import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';

import { ExportResponse } from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateExportDto } from './dto/create-export.dto';
import { ExportService } from './export.service';

@Controller('exports')
@UseGuards(JwtAuthGuard)
export class ExportController {
  constructor(private readonly exportService: ExportService) {}

  @Post(':patternId')
  create(
    @CurrentUser() user: RequestUser,
    @Param('patternId') patternId: string,
    @Body() body: CreateExportDto,
  ): Promise<ExportResponse> {
    return this.exportService.generate(user.id, patternId, { paper: body.paper });
  }
}
