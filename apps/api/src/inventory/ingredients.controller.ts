import { BadRequestException, Body, Controller, Delete, Get, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { IsIn, IsNumber, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CurrentUser, Menu, Roles } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { Prisma } from '../generated/prisma/client';
import type { Ingredient, IngredientMove } from '../generated/prisma/client';

const MAX = 100_000_000;
class IngredientDto {
  @IsString() @Length(1, 80) name: string;
  @IsString() @Length(1, 20) unit: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(MAX) stock?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(MAX) lowStockAt?: number | null;
  @IsOptional() @IsString() @Length(0, 255) note?: string | null;
}
class IngredientPatchDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @IsString() @Length(1, 20) unit?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(MAX) lowStockAt?: number | null;
  @IsOptional() @IsString() @Length(0, 255) note?: string | null;
}
class MoveDto {
  @IsIn(['IN', 'OUT', 'WASTE', 'ADJUST']) type: 'IN' | 'OUT' | 'WASTE' | 'ADJUST';
  /** IN/OUT/WASTE: jumlah yang masuk/keluar. ADJUST: jumlah hasil hitung fisik (stok baru). */
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(MAX) qty: number;
  @IsOptional() @IsString() @Length(0, 255) note?: string;
}

const num = (d: Prisma.Decimal | null) => (d == null ? null : Number(d));
function present(i: Ingredient) {
  const stock = Number(i.stock);
  const low = num(i.lowStockAt);
  return { id: i.id, name: i.name, unit: i.unit, stock, lowStockAt: low, note: i.note, status: stock <= 0 ? 'OUT' : low != null && stock <= low ? 'LOW' : 'OK', updatedAt: i.updatedAt };
}
function presentMove(m: IngredientMove) {
  return { id: m.id, type: m.type, qty: Number(m.qty), stockAfter: Number(m.stockAfter), note: m.note, userName: m.userName, createdAt: m.createdAt };
}

/**
 * Bahan baku per outlet (gas, beras, es batu, ...). Tahap ini dicatat manual: barang masuk, pemakaian,
 * terbuang, dan penyesuaian hasil hitung fisik. Pengurangan otomatis lewat resep menyusul di Tahap 5.
 */
@Controller('ingredients')
export class IngredientsController {
  constructor(private prisma: PrismaService, private rt: RealtimeGateway) {}

  @Get() @Menu('ingredients')
  async list(@CurrentUser() u: AuthUser) {
    const rows = await this.prisma.ingredient.findMany({ where: { outletId: u.oid!, deletedAt: null }, orderBy: { name: 'asc' } });
    return rows.map(present);
  }

  private async one(u: AuthUser, id: string) {
    const i = await this.prisma.ingredient.findFirst({ where: { id, outletId: u.oid!, deletedAt: null } });
    if (!i) throw new NotFoundException('Bahan tidak ditemukan');
    return i;
  }

  private async userName(u: AuthUser) {
    return (await this.prisma.user.findUnique({ where: { id: u.sub }, select: { name: true } }))?.name ?? '-';
  }

  @Post() @Roles('OWNER', 'MANAGER', 'WAREHOUSE') @Menu('ingredients')
  async create(@CurrentUser() u: AuthUser, @Body() dto: IngredientDto) {
    const name = dto.name.trim();
    const dup = await this.prisma.ingredient.findFirst({ where: { outletId: u.oid!, deletedAt: null, name } });
    if (dup) throw new BadRequestException(`Bahan "${name}" sudah ada`);
    const stock = dto.stock ?? 0;
    const userName = await this.userName(u);
    const i = await this.prisma.ingredient.create({
      data: {
        outletId: u.oid!,
        name,
        unit: dto.unit.trim(),
        stock,
        lowStockAt: dto.lowStockAt ?? null,
        note: dto.note?.trim() || null,
        moves: stock ? { create: { type: 'ADJUST', qty: stock, stockAfter: stock, note: 'Stok awal', userId: u.sub, userName } } : undefined,
      },
    });
    this.rt.emit(u.oid, 'ingredients');
    return present(i);
  }

  @Patch(':id') @Roles('OWNER', 'MANAGER', 'WAREHOUSE') @Menu('ingredients')
  async update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: IngredientPatchDto) {
    await this.one(u, id);
    const name = dto.name?.trim();
    if (name) {
      const dup = await this.prisma.ingredient.findFirst({ where: { outletId: u.oid!, deletedAt: null, name, id: { not: id } } });
      if (dup) throw new BadRequestException(`Bahan "${name}" sudah ada`);
    }
    const i = await this.prisma.ingredient.update({
      where: { id },
      data: { name, unit: dto.unit?.trim(), lowStockAt: dto.lowStockAt, note: dto.note !== undefined ? dto.note?.trim() || null : undefined },
    });
    this.rt.emit(u.oid, 'ingredients');
    return present(i);
  }

  @Delete(':id') @Roles('OWNER', 'MANAGER', 'WAREHOUSE') @Menu('ingredients')
  async remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.one(u, id);
    await this.prisma.ingredient.update({ where: { id }, data: { deletedAt: new Date() } });
    this.rt.emit(u.oid, 'ingredients');
    return { ok: true };
  }

  @Get(':id/moves') @Menu('ingredients')
  async moves(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.one(u, id);
    const rows = await this.prisma.ingredientMove.findMany({ where: { ingredientId: id }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map(presentMove);
  }

  /** Catat barang masuk, pemakaian, terbuang, atau penyesuaian. Kasir dan dapur boleh mencatat. */
  @Post(':id/moves') @Menu('ingredients')
  async move(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: MoveDto) {
    await this.one(u, id);
    if (dto.type !== 'ADJUST' && dto.qty <= 0) throw new BadRequestException('Jumlah harus lebih dari 0');
    const userName = await this.userName(u);
    const result = await this.prisma.$transaction(async (tx) => {
      // kunci baris bahan supaya dua catatan bersamaan tidak saling menimpa
      await tx.$queryRaw`SELECT id FROM Ingredient WHERE id = ${id} FOR UPDATE`;
      const cur = await tx.ingredient.findUniqueOrThrow({ where: { id } });
      const before = new Prisma.Decimal(cur.stock);
      const qty = new Prisma.Decimal(dto.qty);
      let after: Prisma.Decimal;
      let moveQty = qty;
      if (dto.type === 'IN') after = before.plus(qty);
      else if (dto.type === 'ADJUST') {
        after = qty;
        moveQty = qty.minus(before); // selisih (bisa minus)
      } else {
        if (qty.greaterThan(before)) throw new BadRequestException(`Stok ${cur.name} hanya ${Number(before)} ${cur.unit}`);
        after = before.minus(qty);
      }
      const updated = await tx.ingredient.update({ where: { id }, data: { stock: after } });
      const m = await tx.ingredientMove.create({ data: { ingredientId: id, type: dto.type, qty: moveQty, stockAfter: after, note: dto.note?.trim() || null, userId: u.sub, userName } });
      return { ingredient: present(updated), move: presentMove(m) };
    });
    this.rt.emit(u.oid, 'ingredients');
    return result;
  }
}

@Module({ controllers: [IngredientsController] })
export class InventoryModule {}
