import { Module } from '@nestjs/common';

import { StashController } from './stash.controller';
import { StashService } from './stash.service';

@Module({
  controllers: [StashController],
  providers: [StashService],
})
export class StashModule {}
