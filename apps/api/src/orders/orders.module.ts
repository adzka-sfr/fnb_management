import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { TablesController } from './tables.controller';
import { GuestController, TableOrderController } from './selforder.controller';
import { SettingsModule } from '../settings/settings.module';
import { CatalogModule } from '../catalog/catalog.module';

@Module({
  imports: [SettingsModule, CatalogModule],
  controllers: [OrdersController, TablesController, TableOrderController, GuestController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
