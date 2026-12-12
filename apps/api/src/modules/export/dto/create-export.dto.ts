import { IsIn, IsOptional } from 'class-validator';

import { ExportRequest, PRINT_PAPER_VALUES, PrintPaper } from '@hobbygrid/types';

export class CreateExportDto implements ExportRequest {
  /** Paper for the printable chart PDF; A4 when left out. */
  @IsOptional()
  @IsIn(PRINT_PAPER_VALUES)
  paper?: PrintPaper;
}
