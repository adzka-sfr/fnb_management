import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AuthUser, IS_PUBLIC, MENU_KEY, ROLES_KEY } from '../common/auth-user';
import { AccessService } from './access.service';
import type { Role } from '../generated/prisma/client';

/** Guard global: cek token sesi, peran (@Roles), dan akses menu/fitur (@Menu). */
@Injectable()
export class AppGuard implements CanActivate {
  constructor(private reflector: Reflector, private jwt: JwtService, private access: AccessService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers['authorization'] ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) throw new UnauthorizedException('Silakan masuk dulu');
    let payload: AuthUser & { typ?: string };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Sesi berakhir, silakan masuk lagi');
    }
    if (payload.typ !== 'session') throw new UnauthorizedException('Token tidak valid');
    req.user = payload;

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets);
    if (roles?.length && !roles.includes(payload.role)) throw new ForbiddenException('Kamu tidak punya akses ke fitur ini');

    const menus = this.reflector.getAllAndOverride<string[]>(MENU_KEY, targets);
    if (menus?.length && !(await this.access.canUserOpen(payload, menus))) {
      throw new ForbiddenException('Menu ini tidak aktif di paket outlet atau tidak diizinkan untuk peranmu');
    }
    return true;
  }
}
