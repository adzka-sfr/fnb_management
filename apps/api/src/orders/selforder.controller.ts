import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, HttpException, HttpStatus, NotFoundException, Param, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SettingsService, normalizeTableOrder } from '../settings/settings.service';
import { AccessService } from '../access/access.service';
import { CatalogService } from '../catalog/catalog.service';
import { OrdersService, type ItemInput } from './orders.service';
import { calcTotals } from '../common/pricing';
import { dayRange } from '../common/time';
import { imageUpload } from '../common/upload';
import { CurrentUser, Menu, Public, Roles } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { lanAddresses } from '../settings/devices.controller';
import type { Prisma } from '../generated/prisma/client';

class OptionPickDto {
  @IsString() groupId: string;
  @IsArray() @IsString({ each: true }) optionIds: string[];
}
class GuestItemDto {
  @IsString() productId: string;
  @IsInt() @Min(1) @Max(50) qty: number;
  @IsOptional() @IsString() @Length(0, 120) note?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OptionPickDto) options?: OptionPickDto[];
}
class GuestOrderDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => GuestItemDto) items: GuestItemDto[];
  @IsOptional() @IsString() @Length(0, 60) guestName?: string;
  @IsOptional() @IsString() @Length(0, 255) note?: string;
}
class GuestCallDto {
  @IsIn(['waiter', 'bill', 'cash']) kind: 'waiter' | 'bill' | 'cash';
  @IsOptional() @IsString() @Length(0, 255) note?: string;
}
class TableOrderSettingDto {
  @IsBoolean() enabled: boolean;
  @IsIn(['confirm', 'auto']) mode: 'confirm' | 'auto';
  @IsBoolean() allowCall: boolean;
  @IsBoolean() allowProof: boolean;
  @IsOptional() @IsString() @Length(0, 200) welcome?: string;
}
class AcceptDto {
  @IsOptional() @IsIn(['append', 'new']) mode?: 'append' | 'new';
  @IsOptional() @IsString() orderId?: string;
  @IsOptional() @IsString() @Length(0, 60) ref?: string;
}
class RejectDto {
  @IsString() @Length(3, 255, { message: 'Tulis alasan (minimal 3 huruf)' }) reason: string;
}

const CALL_LABEL = { waiter: 'Panggil pelayan', bill: 'Minta bill', cash: 'Bayar tunai di meja' } as const;

/** Batas sederhana per meja supaya QR tidak dipakai untuk iseng/spam. */
const lastHit = new Map<string, number>();
function throttle(key: string, ms: number, msg: string) {
  const now = Date.now();
  const prev = lastHit.get(key) ?? 0;
  if (now - prev < ms) throw new HttpException(`${msg} Tunggu ${Math.ceil((ms - (now - prev)) / 1000)} detik.`, HttpStatus.TOO_MANY_REQUESTS);
  lastHit.set(key, now);
}

function presentRequest(r: Prisma.TableRequestGetPayload<object>) {
  return {
    id: r.id,
    tableId: r.tableId,
    tableName: r.tableName,
    type: r.type,
    status: r.status,
    guestName: r.guestName,
    note: r.note,
    items: r.items,
    total: r.total,
    method: r.method,
    imageUrl: r.imageUrl,
    orderId: r.orderId,
    handledByName: r.handledByName,
    handledAt: r.handledAt,
    reason: r.reason,
    createdAt: r.createdAt,
  };
}

/** Sisi karyawan: permintaan dari QR meja, QR per meja, dan pengaturan pesan dari meja. */
@Controller('table-order')
export class TableOrderController {
  constructor(private prisma: PrismaService, private rt: RealtimeGateway, private settings: SettingsService, private orders: OrdersService) {}

  @Get('settings') @Menu('selforder')
  getSettings(@CurrentUser() u: AuthUser) {
    return this.settings.getTableOrder(u.tid!);
  }

  @Put('settings') @Roles('OWNER') @Menu('selforder')
  async putSettings(@CurrentUser() u: AuthUser, @Body() dto: TableOrderSettingDto) {
    const v = normalizeTableOrder(dto);
    await this.settings.set(u.tid!, 'tableOrder', v);
    this.rt.emit(u.oid, 'requests');
    return v;
  }

  /** Daftar meja beserta kode QR-nya (kode dibuat otomatis bila belum ada). */
  @Get('qr') @Roles('OWNER', 'MANAGER') @Menu('selforder')
  async qr(@CurrentUser() u: AuthUser) {
    const tables = await this.prisma.diningTable.findMany({ where: { outletId: u.oid!, deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
    for (const t of tables) {
      if (!t.qrToken) t.qrToken = (await this.prisma.diningTable.update({ where: { id: t.id }, data: { qrToken: randomBytes(12).toString('base64url') } })).qrToken;
    }
    return { addresses: lanAddresses(), tables: tables.map((t) => ({ id: t.id, name: t.name, area: t.area, active: t.active, token: t.qrToken })) };
  }

  /** Ganti kode QR satu meja (QR lama tidak berlaku lagi), mis. bila stiker QR difoto orang lain. */
  @Post('qr/:tableId') @HttpCode(200) @Roles('OWNER', 'MANAGER') @Menu('selforder')
  async rotate(@CurrentUser() u: AuthUser, @Param('tableId') tableId: string) {
    const t = await this.prisma.diningTable.findFirst({ where: { id: tableId, outletId: u.oid!, deletedAt: null } });
    if (!t) throw new NotFoundException('Meja tidak ditemukan');
    const n = await this.prisma.diningTable.update({ where: { id: t.id }, data: { qrToken: randomBytes(12).toString('base64url') } });
    return { id: n.id, name: n.name, area: n.area, active: n.active, token: n.qrToken };
  }

  /** Permintaan masuk hari ini: yang baru di atas, lalu yang sudah ditangani. */
  @Get('requests') @Menu('selforder', 'pos', 'orders')
  async requests(@CurrentUser() u: AuthUser) {
    const { start, end } = dayRange();
    const rows = await this.prisma.tableRequest.findMany({
      where: { outletId: u.oid!, createdAt: { gte: start, lt: end } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const fresh = rows.filter((r) => r.status === 'NEW').reverse();
    const done = rows.filter((r) => r.status !== 'NEW').slice(0, 50);
    return { fresh: fresh.map(presentRequest), done: done.map(presentRequest) };
  }

  private async request(u: AuthUser, id: string) {
    const r = await this.prisma.tableRequest.findFirst({ where: { id, outletId: u.oid! } });
    if (!r) throw new NotFoundException('Permintaan tidak ditemukan');
    if (r.status !== 'NEW') throw new BadRequestException(`Permintaan ini sudah ${r.status === 'DONE' ? 'ditangani' : 'ditolak'} oleh ${r.handledByName ?? 'orang lain'}`);
    return r;
  }

  private async finish(u: AuthUser, id: string, data: Prisma.TableRequestUpdateManyMutationInput) {
    const r = await this.prisma.tableRequest.updateMany({ where: { id, status: 'NEW' }, data: { status: 'DONE', ...data, handledById: u.sub, handledByName: u.name, handledAt: new Date() } });
    if (r.count !== 1) throw new BadRequestException('Permintaan ini baru saja ditangani di perangkat lain');
  }

  /**
   * Terima permintaan:
   * - ORDER: masuk ke tagihan meja yang masih terbuka (append) atau pesanan baru; dapur langsung menerima.
   * - CALL: tandai sudah didatangi.
   * - PAYMENT: bukti bayar sudah dicek; tagihan dilunasi dengan metode QRIS/transfer.
   */
  @Post('requests/:id/accept') @HttpCode(200) @Menu('selforder', 'pos', 'orders')
  async accept(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: AcceptDto) {
    const r = await this.request(u, id);
    let orderId: string | null = r.orderId;
    if (r.type === 'ORDER') {
      const items = (r.items ?? []) as unknown as ItemInput[];
      const { start, end } = dayRange();
      const open = await this.prisma.order.findMany({ where: { outletId: u.oid!, status: 'OPEN', type: 'DINE_IN', tableNo: r.tableName, createdAt: { gte: start, lt: end } }, orderBy: { createdAt: 'desc' }, select: { id: true } });
      const target = dto.mode === 'new' ? null : (dto.orderId && open.find((o) => o.id === dto.orderId)) || open[0] || null;
      await this.finish(u, id, {});
      try {
        const o = target
          ? await this.orders.addItems(u, target.id, items)
          : await this.orders.create(u, { type: 'DINE_IN', tableNo: r.tableName, items, source: 'TABLE', mutationId: `tr-${r.id}` });
        orderId = o.id;
        await this.prisma.tableRequest.update({ where: { id }, data: { orderId } });
      } catch (e) {
        // gagal (mis. stok habis): kembalikan ke daftar supaya bisa ditolak dengan alasan
        await this.prisma.tableRequest.update({ where: { id }, data: { status: 'NEW', handledById: null, handledByName: null, handledAt: null } });
        throw e;
      }
    } else if (r.type === 'PAYMENT') {
      if (!r.orderId) throw new BadRequestException('Bukti bayar tidak terhubung ke tagihan');
      const method = r.method === 'TRANSFER' ? 'TRANSFER' : 'QRIS';
      await this.orders.pay(u, r.orderId, [{ method, amount: r.total ?? 0, ref: dto.ref?.trim() || `Bukti dari meja ${r.tableName}`, overpay: 'tip' }]);
      await this.finish(u, id, {});
    } else {
      await this.finish(u, id, {});
    }
    this.rt.emit(u.oid, 'requests', 'notif');
    return presentRequest(await this.prisma.tableRequest.findUniqueOrThrow({ where: { id } }));
  }

  @Post('requests/:id/reject') @HttpCode(200) @Menu('selforder', 'pos', 'orders')
  async reject(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: RejectDto) {
    await this.request(u, id);
    await this.finish(u, id, { status: 'REJECTED', reason: dto.reason.trim() });
    this.rt.emit(u.oid, 'requests', 'notif');
    return presentRequest(await this.prisma.tableRequest.findUniqueOrThrow({ where: { id } }));
  }
}

/** Sisi pelanggan (tanpa login): halaman menu dari QR meja. */
@Controller('guest')
export class GuestController {
  constructor(
    private prisma: PrismaService,
    private rt: RealtimeGateway,
    private settings: SettingsService,
    private access: AccessService,
    private catalog: CatalogService,
    private orders: OrdersService,
  ) {}

  private async table(token: string) {
    const t = await this.prisma.diningTable.findUnique({ where: { qrToken: token }, include: { outlet: { select: { id: true, tenantId: true, name: true, address: true, taxRate: true, serviceRate: true, roundTo: true, roundMode: true, active: true } } } });
    if (!t || t.deletedAt || !t.active || !t.outlet.active) throw new NotFoundException('QR meja ini tidak berlaku. Minta bantuan pelayan.');
    const [features, cfg] = await Promise.all([this.access.featuresFor(t.outlet.tenantId, t.outletId), this.settings.getTableOrder(t.outlet.tenantId)]);
    if (!features.has('SELF_ORDER') || !cfg.enabled) throw new ForbiddenException('Pesan dari meja sedang tidak aktif. Silakan pesan ke kasir.');
    return { t, cfg };
  }

  /** Pengguna sistem untuk mode otomatis: pesanan dicatat atas nama pemilik pertama, berlabel sumber "Dari meja". */
  private async systemUser(tenantId: string, outletId: string): Promise<AuthUser> {
    const owner = await this.prisma.user.findFirst({ where: { tenantId, role: 'OWNER', active: true }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (!owner) throw new BadRequestException('Outlet belum siap menerima pesanan');
    return { sub: owner.id, tid: tenantId, oid: outletId, role: 'CASHIER', name: 'Pesan dari meja' };
  }

  /** Tagihan meja ini hari ini (yang belum dibayar dan yang baru lunas) + permintaan terakhir. */
  private async state(t: { id: string; name: string; outletId: string }) {
    const { start, end } = dayRange();
    const [orders, reqs] = await Promise.all([
      this.prisma.order.findMany({
        // tagihan lunas hanya tampil 30 menit supaya tamu berikutnya tidak melihat pesanan tamu sebelumnya
        where: {
          outletId: t.outletId, type: 'DINE_IN', tableNo: t.name, tableReleasedAt: null, createdAt: { gte: start, lt: end },
          OR: [{ status: 'OPEN' }, { status: 'PAID', paidAt: { gte: new Date(Date.now() - 30 * 60_000) } }],
        },
        orderBy: { createdAt: 'asc' },
        include: { items: { include: { modifiers: true } } },
      }),
      this.prisma.tableRequest.findMany({ where: { tableId: t.id, createdAt: { gte: new Date(Date.now() - 90 * 60_000) } }, orderBy: { createdAt: 'desc' }, take: 10 }),
    ]);
    return {
      bills: orders.map((o) => ({
        id: o.id,
        no: o.no.slice(-4),
        status: o.status,
        subtotal: o.subtotal,
        discount: o.discount,
        service: o.service,
        tax: o.tax,
        rounding: o.rounding,
        total: o.total,
        kitchenDone: !!o.kitchenDoneAt,
        served: !!o.servedAt,
        items: o.items.filter((i) => i.qty > 0).map((i) => ({ name: i.name, qty: i.qty, total: i.total, note: i.note, modifiers: i.modifiers.map((m) => m.name) })),
      })),
      requests: reqs.map((r) => ({ id: r.id, type: r.type, status: r.status, total: r.total, reason: r.reason, createdAt: r.createdAt, handledAt: r.handledAt, note: r.note })),
    };
  }

  @Public() @Get(':token')
  async get(@Param('token') token: string) {
    const { t, cfg } = await this.table(token);
    const tid = t.outlet.tenantId;
    const [cat, theme, receipt, payments, state] = await Promise.all([
      this.catalog.catalog(tid, t.outletId),
      this.settings.getTheme(tid),
      this.settings.getReceipt(tid),
      this.settings.getPayments(tid),
      this.state(t),
    ]);
    return {
      outlet: { name: t.outlet.name, address: t.outlet.address, logoUrl: receipt.logoUrl },
      table: { name: t.name, area: t.area },
      settings: { mode: cfg.mode, allowCall: cfg.allowCall, allowProof: cfg.allowProof, welcome: cfg.welcome },
      rules: { taxRate: t.outlet.taxRate, serviceRate: t.outlet.serviceRate, roundTo: t.outlet.roundTo, roundMode: t.outlet.roundMode },
      theme,
      payments: {
        qris: payments.methods.QRIS ? payments.qrisImage : null,
        transfer: payments.methods.TRANSFER ? payments.transferInfo || null : null,
      },
      catalog: {
        topToday: cat.topToday,
        categories: cat.categories.filter((c) => c.count > 0),
        // stok persis tidak ditampilkan ke pelanggan, hanya habis/tersedia
        products: cat.products.map((p) => ({ id: p.id, categoryId: p.categoryId, name: p.name, price: p.price, imageUrl: p.imageUrl, isSignature: p.isSignature, soldOut: p.soldOut || p.stock === 0, groupIds: p.groupIds })),
        modifierGroups: cat.modifierGroups.map((g) => ({ id: g.id, name: g.name, multi: g.multi, sortOrder: g.sortOrder, options: g.options })),
      },
      ...state,
    };
  }

  @Public() @Get(':token/state')
  async getState(@Param('token') token: string) {
    const { t } = await this.table(token);
    return this.state(t);
  }

  @Public() @Post(':token/order') @HttpCode(200)
  async order(@Param('token') token: string, @Body() dto: GuestOrderDto) {
    const { t, cfg } = await this.table(token);
    const pending = await this.prisma.tableRequest.count({ where: { tableId: t.id, type: 'ORDER', status: 'NEW' } });
    if (pending >= 3) throw new BadRequestException('Masih ada pesanan yang menunggu dikonfirmasi kasir. Tunggu sebentar ya.');
    const items: ItemInput[] = dto.items.map((i) => ({ productId: i.productId, qty: i.qty, note: i.note?.trim() || undefined, options: i.options }));
    const lines = await this.orders.buildItems(t.outlet.tenantId, items); // cek menu, opsi, dan stok
    throttle(`order:${t.id}`, 15_000, 'Pesanan baru saja dikirim.');
    const est = calcTotals(lines, t.outlet);
    const req = await this.prisma.tableRequest.create({
      data: { outletId: t.outletId, tableId: t.id, tableName: t.name, type: 'ORDER', guestName: dto.guestName?.trim() || null, note: dto.note?.trim() || null, items: items as unknown as Prisma.InputJsonValue, total: est.total },
    });
    if (cfg.mode === 'auto') {
      // langsung masuk dapur, ditambahkan ke tagihan meja yang masih terbuka
      const u = await this.systemUser(t.outlet.tenantId, t.outletId);
      const { start, end } = dayRange();
      const open = await this.prisma.order.findFirst({ where: { outletId: t.outletId, status: 'OPEN', type: 'DINE_IN', tableNo: t.name, createdAt: { gte: start, lt: end } }, orderBy: { createdAt: 'desc' }, select: { id: true } });
      try {
        const o = open ? await this.orders.addItems(u, open.id, items) : await this.orders.create(u, { type: 'DINE_IN', tableNo: t.name, items, source: 'TABLE', mutationId: `tr-${req.id}` });
        await this.prisma.tableRequest.update({ where: { id: req.id }, data: { status: 'DONE', orderId: o.id, handledByName: 'Otomatis', handledAt: new Date() } });
      } catch (e) {
        await this.prisma.tableRequest.update({ where: { id: req.id }, data: { status: 'REJECTED', reason: (e as Error).message.slice(0, 255), handledByName: 'Otomatis', handledAt: new Date() } });
        this.rt.emit(t.outletId, 'requests');
        throw e;
      }
    }
    this.rt.emit(t.outletId, 'requests', 'notif');
    return this.state(t);
  }

  @Public() @Post(':token/call') @HttpCode(200)
  async call(@Param('token') token: string, @Body() dto: GuestCallDto) {
    const { t, cfg } = await this.table(token);
    if (!cfg.allowCall) throw new ForbiddenException('Panggil pelayan tidak aktif di outlet ini');
    const pending = await this.prisma.tableRequest.findFirst({ where: { tableId: t.id, type: 'CALL', status: 'NEW' } });
    if (pending) throw new BadRequestException('Pelayan sudah dipanggil, mohon tunggu sebentar.');
    throttle(`call:${t.id}`, 20_000, 'Baru saja memanggil.');
    await this.prisma.tableRequest.create({ data: { outletId: t.outletId, tableId: t.id, tableName: t.name, type: 'CALL', note: [CALL_LABEL[dto.kind], dto.note?.trim()].filter(Boolean).join(': ') } });
    this.rt.emit(t.outletId, 'requests', 'notif');
    return this.state(t);
  }

  /** Pelanggan mengunggah foto bukti bayar QRIS/transfer; kasir mengecek lalu melunasi tagihan. */
  @Public() @Post(':token/proof') @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', imageUpload))
  async proof(@Param('token') token: string, @Body() body: { orderId?: string; method?: string; amount?: string }, @UploadedFile() file?: Express.Multer.File) {
    const { t, cfg } = await this.table(token);
    if (!cfg.allowProof) throw new ForbiddenException('Unggah bukti bayar tidak aktif. Silakan bayar ke kasir.');
    if (!file) throw new BadRequestException('Pilih foto bukti bayar (JPG/PNG, maks. 2 MB)');
    const method = body.method === 'TRANSFER' ? 'TRANSFER' : 'QRIS';
    const o = await this.prisma.order.findFirst({ where: { id: String(body.orderId ?? ''), outletId: t.outletId, tableNo: t.name, status: 'OPEN' } });
    if (!o) throw new BadRequestException('Tagihan tidak ditemukan atau sudah lunas');
    const amount = Math.round(Number(body.amount ?? o.total));
    if (!Number.isFinite(amount) || amount < o.total) throw new BadRequestException(`Nominal bayar minimal Rp${o.total.toLocaleString('id-ID')}`);
    const dup = await this.prisma.tableRequest.findFirst({ where: { orderId: o.id, type: 'PAYMENT', status: 'NEW' } });
    if (dup) throw new BadRequestException('Bukti bayar untuk tagihan ini sedang dicek kasir');
    throttle(`proof:${t.id}`, 10_000, 'Bukti baru saja dikirim.');
    await this.prisma.tableRequest.create({
      data: { outletId: t.outletId, tableId: t.id, tableName: t.name, type: 'PAYMENT', orderId: o.id, total: amount, method, imageUrl: `/uploads/${file.filename}` },
    });
    this.rt.emit(t.outletId, 'requests', 'notif');
    return this.state(t);
  }
}
