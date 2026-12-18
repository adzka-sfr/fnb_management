import { Body, Controller, Get, Headers, HttpCode, Post } from '@nestjs/common';
import { IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator';
import { AuthService } from './auth.service';
import { CurrentUser, Public } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';

class LoginDto {
  @IsEmail({}, { message: 'Format email belum benar' }) email: string;
  @IsString() @Length(1, 200) password: string;
  @IsOptional() @IsString() deviceToken?: string;
}

class PinDto {
  @IsString() userId: string;
  @Matches(/^\d{4,6}$/, { message: 'PIN berupa 4 sampai 6 angka' }) pin: string;
}

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.loginEmail(dto.email, dto.password, dto.deviceToken);
  }

  /** Info outlet + daftar karyawan untuk layar PIN (butuh token perangkat). */
  @Public()
  @Get('device')
  device(@Headers('x-device-token') token?: string) {
    return this.auth.deviceInfo(token);
  }

  @Public()
  @Post('pin')
  @HttpCode(200)
  pin(@Headers('x-device-token') token: string | undefined, @Body() dto: PinDto) {
    return this.auth.loginPin(token, dto.userId, dto.pin);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }
}
