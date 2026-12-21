import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Module, NotFoundException, Param, Post } from '@nestjs/common';
import { IsOptional, IsString, Length } from 'class-validator';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SettingsService } from '../settings/settings.service';
import { SettingsModule } from '../settings/settings.module';
import { CurrentUser, Menu, Public } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { lanAddresses } from '../settings/devices.controller';

class DisplayDto {
  @IsOptional() @IsString() @Length(0, 60) name?: string;
}

const ONLINE_MS = 2 * 60_000;

/**
 * Layar pelanggan (layar kedua): monitor kedua di komputer kasir atau tablet yang menghadap pelanggan.
 * Kasir membuat link berkode; layar membuka link itu tanpa login dan menerima isi keranjang lewat WebSocket.
 */
@Controller('displays')
export class DisplayController {
  constructor(private prisma: PrismaService, private rt: RealtimeGateway, private settings: SettingsService) {}

  @Get() @Menu('pos')
  async list(@CurrentUser() u: AuthUser) {
    const rows = await this.prisma.customerDisplay.findMany({ where: { outletId: u.oid!, revokedAt: null }, orderBy: { createdAt: 'asc' } });
    return {
      addresses: lanAddresses(),
      displays: rows.map((d) => ({ id: d.id, name: d.name, token: d.token, lastSeenAt: d.lastSeenAt, online: !!d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < ONLINE_MS })),
    };
  }

  @Post() @Menu('pos')
  async create(@CurrentUser() u: AuthUser, @Body() dto: DisplayDto) {
    const count = await this.prisma.customerDisplay.count({ where: { outletId: u.oid!, revokedAt: null } });
    if (count >= 20) throw new BadRequestException('Maksimal 20 layar pelanggan per outlet. Cabut yang tidak dipakai.');
    const d = await this.prisma.customerDisplay.create({
      data: { outletId: u.oid!, name: dto.name?.trim() || `Layar ${count + 1}`, token: randomBytes(18).toString('base64url'), createdById: u.sub },
    });
    return { id: d.id, name: d.name, token: d.token, lastSeenAt: null, online: false };
  }

  @Delete(':id') @Menu('pos')
  async revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const r = await this.prisma.customerDisplay.updateMany({ where: { id, outletId: u.oid!, revokedAt: null }, data: { revokedAt: new Date() } });
    if (r.count !== 1) throw new NotFoundException('Layar tidak ditemukan');
    this.rt.kickDisplay(id);
    return { ok: true };
  }

  /** Kasir mengirim isi keranjang / status bayar ke layar pelanggan. Ukuran dibatasi supaya tidak disalahgunakan. */
  @Post(':id/state') @HttpCode(200) @Menu('pos')
  async state(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    const d = await this.prisma.customerDisplay.findFirst({ where: { id, outletId: u.oid!, revokedAt: null }, select: { id: true } });
    if (!d) throw new NotFoundException('Layar pelanggan tidak ditemukan atau sudah dicabut');
    if (JSON.stringify(body ?? {}).length > 40_000) throw new BadRequestException('Data layar terlalu besar');
    this.rt.toDisplay(d.id, { ...body, cashier: u.name, at: Date.now() });
    return { ok: true };
  }

  /** Dibuka oleh layar pelanggan (tanpa login): data outlet untuk tampilan awal. */
  @Public() @Get('connect/:token')
  async connect(@Param('token') token: string) {
    const d = await this.prisma.customerDisplay.findUnique({ where: { token } });
    if (!d || d.revokedAt) throw new NotFoundException('Link layar pelanggan tidak berlaku. Minta kasir membuat link baru.');
    const outlet = await this.prisma.outlet.findUniqueOrThrow({ where: { id: d.outletId }, select: { name: true, address: true, tenantId: true } });
    const [theme, receipt, payments] = await Promise.all([this.settings.getTheme(outlet.tenantId), this.settings.getReceipt(outlet.tenantId), this.settings.getPayments(outlet.tenantId)]);
    await this.prisma.customerDisplay.update({ where: { id: d.id }, data: { lastSeenAt: new Date() } });
    return {
      id: d.id,
      name: d.name,
      outlet: { name: outlet.name, address: outlet.address, logoUrl: receipt.logoUrl },
      theme,
      qrisImage: payments.methods.QRIS ? payments.qrisImage : null,
      state: this.rt.displayState.get(d.id) ?? null,
    };
  }

  /** Detak layar supaya kasir tahu layarnya menyala. */
  @Public() @Post('connect/:token/ping') @HttpCode(200)
  async ping(@Param('token') token: string) {
    const r = await this.prisma.customerDisplay.updateMany({ where: { token, revokedAt: null }, data: { lastSeenAt: new Date() } });
    if (r.count !== 1) throw new NotFoundException('Link layar pelanggan tidak berlaku');
    return { ok: true };
  }

  /** Pelanggan menekan "Pesanan sudah benar" di layar: kasir mendapat tanda centang. */
  @Public() @Post('connect/:token/confirm') @HttpCode(200)
  async confirm(@Param('token') token: string) {
    const d = await this.prisma.customerDisplay.findUnique({ where: { token } });
    if (!d || d.revokedAt) throw new NotFoundException('Link layar pelanggan tidak berlaku');
    this.rt.event(d.outletId, 'display-confirm', { displayId: d.id, name: d.name, at: Date.now() });
    return { ok: true };
  }
}

@Module({ imports: [SettingsModule], controllers: [DisplayController] })
export class DisplayModule {}
