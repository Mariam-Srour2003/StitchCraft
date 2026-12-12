import { Module } from '@nestjs/common';

import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { GalleryController, PublicSharingController } from './public-sharing.controller';
import { SharingController } from './sharing.controller';
import { SharingService } from './sharing.service';

@Module({
  controllers: [SharingController, PublicSharingController, GalleryController],
  providers: [SharingService, PublicLookupRateLimitGuard],
})
export class SharingModule {}
