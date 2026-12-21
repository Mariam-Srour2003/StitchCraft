import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';

import { SavedSettings, User } from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SyncedSettingsDto } from './dto/settings.dto';
import { UserSettingsService } from './user-settings.service';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly settings: UserSettingsService,
  ) {}

  @Get('me')
  me(@CurrentUser() user: RequestUser): Promise<User> {
    return this.users.findById(user.id);
  }

  /** Stitching defaults saved on the account, or null before the first save. */
  @Get('me/settings')
  getSettings(@CurrentUser() user: RequestUser): Promise<SavedSettings | null> {
    return this.settings.get(user.id);
  }

  @Put('me/settings')
  saveSettings(
    @CurrentUser() user: RequestUser,
    @Body() dto: SyncedSettingsDto,
  ): Promise<SavedSettings> {
    return this.settings.save(user.id, dto);
  }
}
