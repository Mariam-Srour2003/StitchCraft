import { Module } from '@nestjs/common';

import { AdminEmailsBootstrap } from './admin-emails';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController],
  providers: [UsersService, AdminEmailsBootstrap],
  exports: [UsersService],
})
export class UsersModule {}
