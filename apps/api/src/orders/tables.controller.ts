import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Put } from '@nestjs/common';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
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

/** Daftar meja per outlet. Pemilik mengelola; kasir membaca untuk memilih meja dine-in. */
@Controller('tables')
export class TablesController {
  constructor(private prisma: PrismaService) {}

  @Get() @Menu('pos', 'tables')
  async list(@CurrentUser() u: AuthUser) {
    const { start, end } = dayRange();
    const [tables, open] = await Promise.all([
      this.prisma.diningTable.findMany({ where: { outletId: u.oid!, deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.order.findMany({
        where: { outletId: u.oid!, type: 'DINE_IN', status: 'OPEN', createdAt: { gte: start, lt: end } },
        select: { tableNo: true, total: true, no: true },
      }),
    ]);
    return tables.map((t) => {
      const orders = open.filter((o) => o.tableNo === t.name);
      return { id: t.id, name: t.name, area: t.area, seats: t.seats, active: t.active, sortOrder: t.sortOrder, openOrders: orders.length, openTotal: orders.reduce((a, o) => a + o.total, 0) };
    });
  }

  private async clash(outletId: string, name: string, exceptId?: string) {
    const dup = await this.prisma.diningTable.findFirst({ where: { outletId, name, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) } });
    if (dup) throw new BadRequestException(`Meja ${name} sudah ada`);
  }
  private async nextSort(outletId: string) {
    const max = await this.prisma.diningTable.aggregate({ where: { outletId, deletedAt: null }, _max: { sortOrder: true } });
    return (max._max.sortOrder ?? 0) + 1;
  }

  @Post() @Roles('OWNER') @Menu('tables')
  async create(@CurrentUser() u: AuthUser, @Body() dto: TableDto) {
    const name = dto.name.trim();
    await this.clash(u.oid!, name);
    return this.prisma.diningTable.create({
      data: { outletId: u.oid!, name, area: dto.area?.trim() || null, seats: dto.seats ?? null, sortOrder: await this.nextSort(u.oid!) },
    });
  }

  /** Buat banyak meja sekaligus, mis. 1 sampai 10. Nomor yang sudah ada dilewati. */
  @Post('range') @Roles('OWNER') @Menu('tables')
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
    return { created: fresh.length, skipped: names.length - fresh.length };
  }

  @Put('order') @Roles('OWNER') @Menu('tables')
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

  @Patch(':id') @Roles('OWNER') @Menu('tables')
  async update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: TablePatchDto) {
    await this.one(u, id);
    const name = dto.name?.trim();
    if (name) await this.clash(u.oid!, name, id);
    return this.prisma.diningTable.update({
      where: { id },
      data: { name, area: dto.area !== undefined ? dto.area.trim() || null : undefined, seats: dto.seats, active: dto.active },
    });
  }

  @Delete(':id') @Roles('OWNER') @Menu('tables')
  async remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.one(u, id);
    // riwayat pesanan tetap menyimpan nomor meja sebagai teks
    await this.prisma.diningTable.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  }
}
