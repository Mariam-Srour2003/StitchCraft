import { Module } from '@nestjs/common';

import { ColorSetsController } from './color-sets.controller';
import { ColorSetsService } from './color-sets.service';

@Module({
  controllers: [ColorSetsController],
  providers: [ColorSetsService],
  exports: [ColorSetsService],
})
export class ColorSetsModule {}
