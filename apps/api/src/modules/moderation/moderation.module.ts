import { Module } from '@nestjs/common';

import { RolesGuard } from '../auth/roles.guard';
import { CommentModerationService } from './comment-moderation.service';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';

@Module({
  controllers: [ModerationController],
  providers: [ModerationService, CommentModerationService, RolesGuard],
})
export class ModerationModule {}
