import { Module } from '@nestjs/common';

import { Clock } from '../../common/clock/clock';
import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { CommunityModule } from '../community/community.module';
import { SalRateLimits } from './sal-rate-limits';
import { StitchAlongsController } from './stitch-alongs.controller';
import { StitchAlongsService } from './stitch-alongs.service';

@Module({
  imports: [CommunityModule],
  controllers: [StitchAlongsController],
  providers: [StitchAlongsService, SalRateLimits, Clock, PublicLookupRateLimitGuard],
})
export class StitchAlongsModule {}
