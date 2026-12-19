import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { TablesController } from './tables.controller';
import { SettingsModule } from '../settings/settings.module';

@Module({ imports: [SettingsModule], controllers: [OrdersController, TablesController], providers: [OrdersService] })
export class OrdersModule {}
