import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';

import { ColorSetsModule } from '../color-sets/color-sets.module';
import { ImagingModule } from '../imaging/imaging.module';
import { ConversionController } from './conversion.controller';
import { ConversionsGateway } from './conversion.gateway';
import { ConversionsProcessor } from './conversion.processor';
import { ConversionsService } from './conversion.service';
import { CONVERSIONS_QUEUE } from './conversion-job-data';
import { TextDesignLimiter } from './text-design-limiter';

@Module({
  imports: [BullModule.registerQueue({ name: CONVERSIONS_QUEUE }), ImagingModule, ColorSetsModule],
  controllers: [ConversionController],
  providers: [ConversionsService, ConversionsProcessor, ConversionsGateway, TextDesignLimiter],
})
export class ConversionModule {}
