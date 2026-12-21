import { STAFF_DB_ROLES } from '../common/auth-user';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { BadRequestException, Body, Controller, Delete, Get, Post, Put, UnauthorizedException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import * as bcrypt from 'bcryptjs';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min, IsArray, IsObject } from 'class-validator';
import { SettingsService, normalizeTheme, normalizeReceipt, normalizeSecurity, normalizeKitchen, normalizePayments, PAY_METHODS } from './settings.service';
import { imageUpload } from '../common/upload';
import { AccessService, type NavRole } from '../access/access.service';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, Menu, Roles } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { NAV, NavConfig, normalizeNavConfig, STAFF_ROLES, STAFF_ROLE_LABEL } from '../common/nav';

class ThemeDto {
  @IsIn(['light', 'dark']) mode: 'light' | 'dark';
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Warna harus format #RRGGBB' }) accent: string;
  @IsIn(['jakarta', 'inter', 'dmsans']) font: 'jakarta' | 'inter' | 'dmsans';
}

class NavDto {
  @IsArray() order: string[];
  @IsObject() hidden: Record<string, boolean>;
  @IsOptional() @IsObject() roleAllow?: Record<string, Record<string, boolean>>;
  @IsOptional() @IsObject() kasirAllow?: Record<string, boolean>;
  @IsArray() bottomPick: string[];
}

class OutletDto {
  @IsString() @Length(1, 120) name: string;
  @IsOptional() @IsString() @Length(0, 255) address?: string;
  @IsOptional() @IsString() @Length(0, 30) phone?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100) taxRate?: number; // sekarang diatur di Pajak, service & bayar
}

class ReceiptDto {
  @IsIn(['58', '80']) paper: '58' | '80';
  @IsIn(['mono', 'sans']) font: 'mono' | 'sans';
  @IsIn(['sm', 'md', 'lg']) fontSize: 'sm' | 'md' | 'lg';
  @IsIn(['center', 'left']) align: 'center' | 'left';
  @IsBoolean() showLogo: boolean;
  @IsBoolean() showName: boolean;
  @IsString() @Length(0, 200) headerNote: string;
  @IsBoolean() showAddress: boolean;
  @IsBoolean() showPhone: boolean;
  @IsBoolean() showOrderNo: boolean;
  @IsBoolean() showDateTime: boolean;
  @IsBoolean() showCashier: boolean;
  @IsBoolean() showOrderType: boolean;
  @IsBoolean() showModifiers: boolean;
  @IsBoolean() showNotes: boolean;
  @IsBoolean() showPayment: boolean;
  @IsString() @Length(0, 255) footer: string;
}

class ProfileDto {
  @IsString() @Length(1, 120) name: string;
}

class SecurityDto {
  @IsInt() @Min(0) @Max(720) owner: number;
  @IsInt() @Min(0) @Max(720) cashier: number;
  @IsInt() @Min(0) @Max(720) kitchen: number;
  @IsOptional() @IsInt() @Min(0) @Max(720) manager?: number;
  @IsOptional() @IsInt() @Min(0) @Max(720) waiter?: number;
  @IsOptional() @IsInt() @Min(0) @Max(720) warehouse?: number;
  /** pengaturan khusus per akun: userId -> menit, atau null untuk ikut peran */
  @IsOptional() @IsObject() overrides?: Record<string, number | null>;
}

class KitchenDto {
  @IsInt() @Min(1) @Max(240) warnMinutes: number;
  @IsInt() @Min(1) @Max(480) dangerMinutes: number;
}

class BillingDto {
  @IsInt() @Min(0) @Max(100) taxRate: number;
  @IsInt() @Min(0) @Max(100) serviceRate: number;
  @IsIn([0, 100, 500, 1000]) roundTo: number;
  @IsIn(['nearest', 'down', 'up']) roundMode: string;
  @IsBoolean() requireShift: boolean;
  @IsObject() methods: Record<string, boolean>;
  @IsOptional() @IsString() @Length(0, 200) transferInfo?: string;
  @IsOptional() @IsBoolean() requireRef?: boolean;
  @IsOptional() @IsIn(['ask', 'tip', 'change', 'off']) overpay?: 'ask' | 'tip' | 'change' | 'off';
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) overpayMax?: number;
}

class PasswordDto {
  @IsString() @Length(1, 200) current: string;
  @IsString() @Length(8, 200, { message: 'Kata sandi baru minimal 8 karakter' }) next: string;
}

@Controller('settings')
@Roles('OWNER')
export class SettingsController {
  constructor(private settings: SettingsService, private access: AccessService, private prisma: PrismaService, private rt: RealtimeGateway) {}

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
    const preview = (role: NavRole) => {
      const tree = this.access.tree(role, features, cfg);
      return { tree, bottom: this.access.bottom(tree, cfg) };
    };
    const roles = ['owner', ...STAFF_ROLES] as NavRole[];
    return {
      nodes,
      config: cfg,
      roles: STAFF_ROLES.map((r) => ({ id: r, label: STAFF_ROLE_LABEL[r] })),
      preview: Object.fromEntries(roles.map((r) => [r, preview(r)])),
    };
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
      select: { id: true, code: true, name: true, address: true, phone: true, taxRate: true },
    });
  }

  @Put('outlet')
  @Menu('outlet')
  putOutlet(@CurrentUser() u: AuthUser, @Body() dto: OutletDto) {
    return this.prisma.outlet.update({
      where: { id: u.oid! },
      data: { name: dto.name.trim(), address: dto.address?.trim() || null, phone: dto.phone?.trim() || null, taxRate: dto.taxRate },
      select: { id: true, code: true, name: true, address: true, phone: true, taxRate: true },
    });
  }

  // ===== Pajak, service charge, pembulatan, metode bayar =====
  private async billing(u: AuthUser) {
    const o = await this.prisma.outlet.findUniqueOrThrow({ where: { id: u.oid! }, select: { taxRate: true, serviceRate: true, roundTo: true, roundMode: true, requireShift: true } });
    return { ...o, ...(await this.settings.getPayments(u.tid!)) };
  }

  @Get('billing')
  @Menu('billing')
  getBilling(@CurrentUser() u: AuthUser) {
    return this.billing(u);
  }

  @Put('billing')
  @Menu('billing')
  async putBilling(@CurrentUser() u: AuthUser, @Body() dto: BillingDto) {
    for (const k of Object.keys(dto.methods)) if (!(PAY_METHODS as readonly string[]).includes(k)) throw new BadRequestException(`Metode ${k} tidak dikenal`);
    await this.prisma.outlet.update({
      where: { id: u.oid! },
      data: { taxRate: dto.taxRate, serviceRate: dto.serviceRate, roundTo: dto.roundTo, roundMode: dto.roundMode, requireShift: dto.requireShift },
    });
    const cur = await this.settings.getPayments(u.tid!);
    await this.settings.set(u.tid!, 'payments', normalizePayments({ ...cur, methods: { ...cur.methods, ...dto.methods }, transferInfo: dto.transferInfo ?? cur.transferInfo, requireRef: dto.requireRef ?? cur.requireRef, overpay: dto.overpay ?? cur.overpay, overpayMax: dto.overpayMax ?? cur.overpayMax }));
    this.rt.emit(u.oid, 'shift');
    this.rt.emit(u.oid, 'catalog');
    return this.billing(u);
  }

  @Post('billing/qris')
  @Menu('billing')
  @UseInterceptors(FileInterceptor('file', imageUpload))
  async uploadQris(@CurrentUser() u: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Pilih gambar QRIS dulu (maks. 2 MB)');
    const cur = await this.settings.getPayments(u.tid!);
    await this.settings.set(u.tid!, 'payments', normalizePayments({ ...cur, qrisImage: `/uploads/${file.filename}`, methods: { ...cur.methods, QRIS: true } }));
    return this.billing(u);
  }

  @Delete('billing/qris')
  @Menu('billing')
  async removeQris(@CurrentUser() u: AuthUser) {
    const cur = await this.settings.getPayments(u.tid!);
    await this.settings.set(u.tid!, 'payments', normalizePayments({ ...cur, qrisImage: null }));
    return this.billing(u);
  }

  // ===== Desain struk =====
  @Get('receipt')
  @Menu('receipt')
  getReceipt(@CurrentUser() u: AuthUser) {
    return this.settings.getReceipt(u.tid!);
  }

  @Put('receipt')
  @Menu('receipt')
  async putReceipt(@CurrentUser() u: AuthUser, @Body() dto: ReceiptDto) {
    const cur = await this.settings.getReceipt(u.tid!);
    const design = normalizeReceipt({ ...dto, logoUrl: cur.logoUrl });
    await this.settings.set(u.tid!, 'receipt', design);
    return design;
  }

  @Post('receipt/logo')
  @Menu('receipt')
  @UseInterceptors(FileInterceptor('file', imageUpload))
  async uploadLogo(@CurrentUser() u: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Pilih file logo dulu (maks. 2 MB)');
    const design = normalizeReceipt({ ...(await this.settings.getReceipt(u.tid!)), logoUrl: `/uploads/${file.filename}`, showLogo: true });
    await this.settings.set(u.tid!, 'receipt', design);
    return design;
  }

  @Delete('receipt/logo')
  @Menu('receipt')
  async removeLogo(@CurrentUser() u: AuthUser) {
    const design = normalizeReceipt({ ...(await this.settings.getReceipt(u.tid!)), logoUrl: null, showLogo: false });
    await this.settings.set(u.tid!, 'receipt', design);
    return design;
  }

  // ===== Profil pemilik (data diri sendiri) =====
  @Get('profile')
  @Menu('profile')
  async getProfile(@CurrentUser() u: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.sub } });
    return { name: user.name, email: user.email };
  }

  @Put('profile')
  @Menu('profile')
  async putProfile(@CurrentUser() u: AuthUser, @Body() dto: ProfileDto) {
    await this.prisma.user.update({ where: { id: u.sub }, data: { name: dto.name.trim() } });
    return this.getProfile(u);
  }

  // ===== Keamanan outlet: keluar otomatis per peran dan per akun =====
  @Get('security')
  @Menu('security')
  async getSecurity(@CurrentUser() u: AuthUser) {
    const [security, users] = await Promise.all([
      this.settings.getSecurity(u.tid!),
      this.prisma.user.findMany({
        where: { tenantId: u.tid!, active: true, role: { in: ['OWNER', ...STAFF_DB_ROLES] } },
        orderBy: [{ role: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, role: true, idleMinutes: true },
      }),
    ]);
    return { ...security, accounts: users };
  }

  @Put('security')
  @Menu('security')
  async putSecurity(@CurrentUser() u: AuthUser, @Body() dto: SecurityDto) {
    await this.settings.set(u.tid!, 'security', normalizeSecurity(dto));
    const entries = Object.entries(dto.overrides ?? {});
    if (entries.length) {
      const ids = new Set((await this.prisma.user.findMany({ where: { tenantId: u.tid!, id: { in: entries.map(([id]) => id) } }, select: { id: true } })).map((x) => x.id));
      await this.prisma.$transaction(
        entries
          .filter(([id]) => ids.has(id))
          .map(([id, v]) => {
            const n = v == null || v === ('' as unknown) ? null : Math.min(720, Math.max(0, Math.round(Number(v))));
            return this.prisma.user.update({ where: { id }, data: { idleMinutes: Number.isFinite(n) ? n : null } });
          }),
      );
    }
    return this.getSecurity(u);
  }

  // ===== Dapur: batas waktu kartu kuning dan merah =====
  @Put('kitchen')
  @Menu('kitchen')
  async putKitchen(@CurrentUser() u: AuthUser, @Body() dto: KitchenDto) {
    if (dto.dangerMinutes <= dto.warnMinutes) throw new BadRequestException('Batas merah harus lebih lama dari batas kuning');
    const k = normalizeKitchen(dto);
    await this.settings.set(u.tid!, 'kitchen', k);
    this.rt.emit(u.oid, 'kitchen-settings');
    return k;
  }

  @Put('profile/password')
  @Menu('profile')
  async putPassword(@CurrentUser() u: AuthUser, @Body() dto: PasswordDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.sub } });
    if (!user.passwordHash || !(await bcrypt.compare(dto.current, user.passwordHash))) throw new UnauthorizedException('Kata sandi lama salah');
    await this.prisma.user.update({ where: { id: u.sub }, data: { passwordHash: await bcrypt.hash(dto.next, 10) } });
    return { ok: true };
  }
}
