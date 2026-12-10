import { Module } from '@nestjs/common';

import { Clock } from '../../common/clock/clock';
import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { RolesGuard } from '../auth/roles.guard';
import { ChallengeRateLimits } from './challenge-rate-limits';
import { ChallengesController } from './challenges.controller';
import { ChallengesService } from './challenges.service';

@Module({
  controllers: [ChallengesController],
  providers: [
    ChallengesService,
    ChallengeRateLimits,
    Clock,
    RolesGuard,
    PublicLookupRateLimitGuard,
  ],
})
export class ChallengesModule {}
