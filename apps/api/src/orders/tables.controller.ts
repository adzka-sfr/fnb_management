import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Put } from '@nestjs/common';
import { IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { RealtimeGateway } from '../realtime/realtime.gateway';

/** Benda di denah selain meja. */
const OBJECT_TYPES = ['wall', 'zone', 'door', 'window', 'bar', 'plant', 'label', 'toilet', 'stairs'];
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, Menu, Roles } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { dayRange } from '../common/time';

class TableDto {
  @IsString() @Length(1, 10, { message: 'Nomor meja 1 sampai 10 karakter' }) name: string;
  @IsOptional() @IsString() @Length(0, 40) area?: string;
  @IsOptional() @IsInt() @Min(1) @Max(99) seats?: number | null;
}
class TablePatchDto {
  @IsOptional() @IsString() @Length(1, 10, { message: 'Nomor meja 1 sampai 10 karakter' }) name?: string;
  @IsOptional() @IsString() @Length(0, 40) area?: string;
  @IsOptional() @IsInt() @Min(1) @Max(99) seats?: number | null;
  @IsOptional() @IsBoolean() active?: boolean;
}
class TableRangeDto {
  @IsOptional() @IsString() @Length(0, 6) prefix?: string;
  @IsInt() @Min(1) @Max(999) from: number;
  @IsInt() @Min(1) @Max(999) to: number;
  @IsOptional() @IsString() @Length(0, 40) area?: string;
  @IsOptional() @IsInt() @Min(1) @Max(99) seats?: number | null;
}
class OrderIdsDto {
  @IsArray() @IsString({ each: true }) ids: string[];
}
class LayoutTableDto {
  @IsString() id: string;
  @IsOptional() @IsInt() x: number | null;
  @IsOptional() @IsInt() y: number | null;
  @IsOptional() @IsInt() @Min(20) @Max(2000) w: number | null;
  @IsOptional() @IsInt() @Min(20) @Max(2000) h: number | null;
  @IsIn(['rect', 'round']) shape: 'rect' | 'round';
  @IsInt() rotation: number;
  @IsOptional() @IsInt() @Min(0) @Max(99) seats: number | null;
}
class LayoutObjectDto {
  @IsIn(OBJECT_TYPES) type: string;
  @IsInt() x: number;
  @IsInt() y: number;
  @IsInt() @Min(4) @Max(4000) w: number;
  @IsInt() @Min(4) @Max(4000) h: number;
  @IsInt() rotation: number;
  @IsOptional() @IsString() @Length(0, 60) label?: string | null;
}
class LayoutDto {
  @IsString() @Length(0, 40) area: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => LayoutTableDto) tables: LayoutTableDto[];
  @IsArray() @ValidateNested({ each: true }) @Type(() => LayoutObjectDto) objects: LayoutObjectDto[];
}

/** Daftar meja per outlet. Pemilik mengelola; kasir membaca untuk memilih meja dine-in. */
@Controller('tables')
export class TablesController {
  constructor(private prisma: PrismaService, private rt: RealtimeGateway) {}

  /**
   * Meja terisi = ada pesanan dine-in hari ini (belum batal) yang mejanya belum dikosongkan.
   * Pesanan yang sudah lunas tetap membuat meja terisi sampai kasir/pelayan menekan "Kosongkan meja".
   */
  @Get() @Menu('pos', 'tables')
  async list(@CurrentUser() u: AuthUser) {
    const { start, end } = dayRange();
    const [tables, active] = await Promise.all([
      this.prisma.diningTable.findMany({ where: { outletId: u.oid!, deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.order.findMany({
        where: { outletId: u.oid!, type: 'DINE_IN', status: { not: 'CANCELLED' }, tableReleasedAt: null, createdAt: { gte: start, lt: end } },
        select: { id: true, tableNo: true, total: true, no: true, status: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return tables.map((t) => {
      const orders = active.filter((o) => o.tableNo === t.name);
      const open = orders.filter((o) => o.status === 'OPEN');
      return {
        id: t.id,
        name: t.name,
        area: t.area,
        seats: t.seats,
        active: t.active,
        sortOrder: t.sortOrder,
        x: t.x,
        y: t.y,
        w: t.w,
        h: t.h,
        shape: t.shape,
        rotation: t.rotation,
        occupied: orders.length > 0,
        since: orders[0]?.createdAt ?? null,
        orderNos: orders.map((o) => o.no),
        openOrders: open.length,
        openTotal: open.reduce((a, o) => a + o.total, 0),
        paidOrders: orders.length - open.length,
      };
    });
  }

  /** Kosongkan meja setelah pelanggan pergi. Ditolak kalau masih ada pesanan yang belum dibayar. */
  @Post(':id/release') @Menu('pos', 'tables')
  async release(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const t = await this.one(u, id);
    const { start, end } = dayRange();
    const where = { outletId: u.oid!, type: 'DINE_IN' as const, tableNo: t.name, tableReleasedAt: null, createdAt: { gte: start, lt: end } };
    const unpaid = await this.prisma.order.count({ where: { ...where, status: 'OPEN' } });
    if (unpaid) throw new BadRequestException(`Meja ${t.name} masih punya ${unpaid} pesanan belum dibayar. Selesaikan pembayaran dulu.`);
    const res = await this.prisma.order.updateMany({ where: { ...where, status: 'PAID' }, data: { tableReleasedAt: new Date() } });
    this.rt.emit(u.oid, 'tables');
    return { ok: true, released: res.count };
  }

  /** Denah: benda (dinding, pintu, bar, ...) per area. */
  @Get('floor') @Menu('pos', 'tables')
  async floor(@CurrentUser() u: AuthUser) {
    return this.prisma.floorObject.findMany({ where: { outletId: u.oid! }, orderBy: { createdAt: 'asc' } });
  }

  /** Simpan denah satu area: posisi meja + semua benda di area itu (diganti seluruhnya). */
  @Put('layout') @Roles('OWNER', 'MANAGER') @Menu('tables')
  async layout(@CurrentUser() u: AuthUser, @Body() dto: LayoutDto) {
    const area = dto.area.trim();
    const owned = new Set((await this.prisma.diningTable.findMany({ where: { outletId: u.oid!, deletedAt: null, id: { in: dto.tables.map((t) => t.id) } }, select: { id: true } })).map((t) => t.id));
    const rot = (r: number) => ((Math.round(r) % 360) + 360) % 360;
    await this.prisma.$transaction([
      ...dto.tables
        .filter((t) => owned.has(t.id))
        .map((t) =>
          this.prisma.diningTable.update({
            where: { id: t.id },
            data: { x: t.x, y: t.y, w: t.w, h: t.h, shape: t.shape, rotation: rot(t.rotation), seats: t.seats, area: area || null },
          }),
        ),
      this.prisma.floorObject.deleteMany({ where: { outletId: u.oid!, area } }),
      this.prisma.floorObject.createMany({
        data: dto.objects.map((o) => ({ outletId: u.oid!, area, type: o.type, x: o.x, y: o.y, w: o.w, h: o.h, rotation: rot(o.rotation), label: o.label?.trim() || null })),
      }),
    ]);
    this.rt.emit(u.oid, 'tables');
    return { ok: true };
  }

  private async clash(outletId: string, name: string, exceptId?: string) {
    const dup = await this.prisma.diningTable.findFirst({ where: { outletId, name, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) } });
    if (dup) throw new BadRequestException(`Meja ${name} sudah ada`);
  }
  private async nextSort(outletId: string) {
    const max = await this.prisma.diningTable.aggregate({ where: { outletId, deletedAt: null }, _max: { sortOrder: true } });
    return (max._max.sortOrder ?? 0) + 1;
  }

  @Post() @Roles('OWNER', 'MANAGER') @Menu('tables')
  async create(@CurrentUser() u: AuthUser, @Body() dto: TableDto) {
    const name = dto.name.trim();
    await this.clash(u.oid!, name);
    const t = await this.prisma.diningTable.create({
      data: { outletId: u.oid!, name, area: dto.area?.trim() || null, seats: dto.seats ?? null, sortOrder: await this.nextSort(u.oid!) },
    });
    this.rt.emit(u.oid, 'tables');
    return t;
  }

  /** Buat banyak meja sekaligus, mis. 1 sampai 10. Nomor yang sudah ada dilewati. */
  @Post('range') @Roles('OWNER', 'MANAGER') @Menu('tables')
  async range(@CurrentUser() u: AuthUser, @Body() dto: TableRangeDto) {
    if (dto.to < dto.from) throw new BadRequestException('Nomor akhir harus lebih besar dari nomor awal');
    if (dto.to - dto.from > 199) throw new BadRequestException('Maksimal 200 meja sekali buat');
    const prefix = dto.prefix?.trim() ?? '';
    const names = Array.from({ length: dto.to - dto.from + 1 }, (_, i) => `${prefix}${dto.from + i}`);
    if (names.some((n) => n.length > 10)) throw new BadRequestException('Nomor meja maksimal 10 karakter');
    const existing = new Set((await this.prisma.diningTable.findMany({ where: { outletId: u.oid!, deletedAt: null, name: { in: names } }, select: { name: true } })).map((t) => t.name));
    let sort = await this.nextSort(u.oid!);
    const fresh = names.filter((n) => !existing.has(n));
    await this.prisma.diningTable.createMany({ data: fresh.map((name) => ({ outletId: u.oid!, name, area: dto.area?.trim() || null, seats: dto.seats ?? null, sortOrder: sort++ })) });
    this.rt.emit(u.oid, 'tables');
    return { created: fresh.length, skipped: names.length - fresh.length };
  }

  @Put('order') @Roles('OWNER', 'MANAGER') @Menu('tables')
  async reorder(@CurrentUser() u: AuthUser, @Body() dto: OrderIdsDto) {
    const owned = new Set((await this.prisma.diningTable.findMany({ where: { outletId: u.oid!, id: { in: dto.ids } }, select: { id: true } })).map((t) => t.id));
    await this.prisma.$transaction(dto.ids.filter((id) => owned.has(id)).map((id, i) => this.prisma.diningTable.update({ where: { id }, data: { sortOrder: i + 1 } })));
    return { ok: true };
  }

  private async one(u: AuthUser, id: string) {
    const t = await this.prisma.diningTable.findFirst({ where: { id, outletId: u.oid!, deletedAt: null } });
    if (!t) throw new NotFoundException('Meja tidak ditemukan');
    return t;
  }

  @Patch(':id') @Roles('OWNER', 'MANAGER') @Menu('tables')
  async update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: TablePatchDto) {
    await this.one(u, id);
    const name = dto.name?.trim();
    if (name) await this.clash(u.oid!, name, id);
    const t = await this.prisma.diningTable.update({
      where: { id },
      data: { name, area: dto.area !== undefined ? dto.area.trim() || null : undefined, seats: dto.seats, active: dto.active },
    });
    this.rt.emit(u.oid, 'tables');
    return t;
  }

  @Delete(':id') @Roles('OWNER', 'MANAGER') @Menu('tables')
  async remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.one(u, id);
    // riwayat pesanan tetap menyimpan nomor meja sebagai teks
    await this.prisma.diningTable.update({ where: { id }, data: { deletedAt: new Date() } });
    this.rt.emit(u.oid, 'tables');
    return { ok: true };
  }
}
