import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ServeStaticModule } from '@nestjs/serve-static';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaModule } from './prisma/prisma.service';
import { AccessModule } from './access/access.module';
import { AppGuard } from './access/guards';
import { AuthModule } from './auth/auth.module';
import { SettingsModule } from './settings/settings.module';
import { CatalogModule } from './catalog/catalog.module';
import { OrdersModule } from './orders/orders.module';
import { ReportsModule } from './reports/reports.controller';
import { RealtimeModule } from './realtime/realtime.gateway';
import { InventoryModule } from './inventory/ingredients.controller';
import { ControlModule } from './control/control.module';
import { HealthController } from './health.controller';
import { MembersModule } from './members/members.controller';
import { DisplayModule } from './display/display.controller';
import { UPLOAD_DIR } from './common/upload';

// Hasil build frontend (apps/web/dist) disajikan oleh server yang sama, jadi cukup satu aplikasi Node di hosting.
const WEB_DIST = process.env.WEB_DIST ?? join(__dirname, '..', '..', 'web', 'dist');

@Module({
  imports: [
    JwtModule.register({ global: true, secret: process.env.JWT_SECRET || 'dev-secret-ganti-di-produksi' }),
    ServeStaticModule.forRoot(
      { rootPath: UPLOAD_DIR, serveRoot: '/uploads', serveStaticOptions: { fallthrough: false } },
      ...(existsSync(WEB_DIST) ? [{ rootPath: WEB_DIST, exclude: ['/api/{*path}', '/uploads/{*path}'] }] : []),
    ),
    PrismaModule,
    RealtimeModule,
    ControlModule,
    AccessModule,
    AuthModule,
    SettingsModule,
    CatalogModule,
    OrdersModule,
    ReportsModule,
    InventoryModule,
    MembersModule,
    DisplayModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: AppGuard }],
})
export class AppModule {}
