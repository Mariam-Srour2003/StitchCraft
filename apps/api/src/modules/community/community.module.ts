import { Module } from '@nestjs/common';

import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import {
  CommentsController,
  PatternCommunityController,
  PatternLikersController,
} from './community.controller';
import { CommunityRateLimits } from './community-rate-limits';
import { CommunityService } from './community.service';

@Module({
  controllers: [PatternCommunityController, CommentsController, PatternLikersController],
  providers: [CommunityService, CommunityRateLimits, PublicLookupRateLimitGuard],
  // Stitch-along host updates share the per-user comment budget.
  exports: [CommunityRateLimits],
})
export class CommunityModule {}
