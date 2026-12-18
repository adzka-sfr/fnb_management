import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SettingsModule } from '../settings/settings.module';

@Module({ imports: [SettingsModule], controllers: [AuthController], providers: [AuthService] })
export class AuthModule {}
