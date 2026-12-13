import { IsIn, IsOptional } from 'class-validator';

import { BOARD_PAPER_VALUES, BoardPaper } from '@hobbygrid/types';

export class BoardPagesQueryDto {
  @IsOptional()
  @IsIn(BOARD_PAPER_VALUES)
  paper?: BoardPaper;
}
