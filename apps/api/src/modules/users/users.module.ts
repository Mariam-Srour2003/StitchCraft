import { Module } from '@nestjs/common';

import { AdminEmailsBootstrap } from './admin-emails';
import { UserSettingsService } from './user-settings.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController],
  providers: [UsersService, UserSettingsService, AdminEmailsBootstrap],
  exports: [UsersService],
})
export class UsersModule {}
