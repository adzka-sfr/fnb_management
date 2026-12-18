import { Body, Controller, Get, Put } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min, IsArray, IsObject } from 'class-validator';
import { SettingsService, normalizeTheme } from './settings.service';
import { AccessService } from '../access/access.service';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, Menu, Roles } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { NAV, NavConfig, normalizeNavConfig } from '../common/nav';

class ThemeDto {
  @IsIn(['light', 'dark']) mode: 'light' | 'dark';
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Warna harus format #RRGGBB' }) accent: string;
  @IsIn(['jakarta', 'inter', 'dmsans']) font: 'jakarta' | 'inter' | 'dmsans';
}

class NavDto {
  @IsArray() order: string[];
  @IsObject() hidden: Record<string, boolean>;
  @IsObject() kasirAllow: Record<string, boolean>;
  @IsArray() bottomPick: string[];
}

class OutletDto {
  @IsString() @Length(1, 120) name: string;
  @IsOptional() @IsString() @Length(0, 255) address?: string;
  @IsOptional() @IsString() @Length(0, 30) phone?: string;
  @IsInt() @Min(0) @Max(100) taxRate: number;
  @IsOptional() @IsString() @Length(0, 255) receiptFooter?: string;
}

@Controller('settings')
@Roles('OWNER')
export class SettingsController {
  constructor(private settings: SettingsService, private access: AccessService, private prisma: PrismaService) {}

  @Put('theme')
  @Menu('theme')
  async putTheme(@CurrentUser() u: AuthUser, @Body() dto: ThemeDto) {
    const theme = normalizeTheme(dto);
    await this.settings.set(u.tid!, 'theme', theme);
    return theme;
  }

  private async navPayload(u: AuthUser, cfg: NavConfig) {
    const features = await this.access.featuresFor(u.tid!, u.oid);
    // hanya menu yang fiturnya aktif di paket yang bisa diatur pemilik
    const nodes = NAV.map((n) => ({
      id: n.id,
      label: n.label,
      icon: n.icon,
      lock: !!n.lock,
      ownerOnly: !!n.ownerOnly,
      kids: n.kids
        ?.filter((k) => !k.feature || features.has(k.feature))
        .map((k) => ({ id: k.id, label: k.label, icon: k.icon, lock: !!k.lock })),
      available: n.kids ? n.kids.some((k) => !k.feature || features.has(k.feature)) : !n.feature || features.has(n.feature),
    })).filter((n) => n.available);
    const preview = (role: 'owner' | 'kasir') => {
      const tree = this.access.tree(role, features, cfg);
      return { tree, bottom: this.access.bottom(tree, cfg) };
    };
    return { nodes, config: cfg, preview: { owner: preview('owner'), kasir: preview('kasir') } };
  }

  @Get('navigation')
  @Menu('navset')
  async getNav(@CurrentUser() u: AuthUser) {
    return this.navPayload(u, await this.access.navConfig(u.tid!));
  }

  @Put('navigation')
  @Menu('navset')
  async putNav(@CurrentUser() u: AuthUser, @Body() dto: NavDto) {
    const cfg = normalizeNavConfig(dto);
    await this.settings.set(u.tid!, 'navigation', cfg);
    return this.navPayload(u, cfg);
  }

  @Get('outlet')
  @Menu('outlet')
  getOutlet(@CurrentUser() u: AuthUser) {
    return this.prisma.outlet.findUniqueOrThrow({
      where: { id: u.oid! },
      select: { id: true, code: true, name: true, address: true, phone: true, taxRate: true, receiptFooter: true },
    });
  }

  @Put('outlet')
  @Menu('outlet')
  putOutlet(@CurrentUser() u: AuthUser, @Body() dto: OutletDto) {
    return this.prisma.outlet.update({
      where: { id: u.oid! },
      data: { name: dto.name.trim(), address: dto.address?.trim() || null, phone: dto.phone?.trim() || null, taxRate: dto.taxRate, receiptFooter: dto.receiptFooter?.trim() || null },
      select: { id: true, code: true, name: true, address: true, phone: true, taxRate: true, receiptFooter: true },
    });
  }
}
