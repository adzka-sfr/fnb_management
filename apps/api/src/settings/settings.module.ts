import { Module } from '@nestjs/common';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import { AccountsController } from './accounts.controller';
import { DevicesController } from './devices.controller';
import { NotificationsController } from './notifications.controller';

@Module({
  controllers: [SettingsController, AccountsController, DevicesController, NotificationsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
