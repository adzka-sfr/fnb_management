import { BadRequestException, Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CurrentUser, Menu } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { ApprovalService, AuditService } from './approval.service';
import { PAY_LABEL, type PayMethod } from '../settings/settings.service';

const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID');

class OpenDto {
  @IsInt() @Min(0) @Max(1_000_000_000) openingCash: number;
  @IsOptional() @IsString() @Length(0, 255) note?: string;
}
class ApprovalDto {
  @IsOptional() @IsString() @Length(4, 6) pin?: string;
  @IsOptional() @IsString() @Length(1, 200) password?: string;
}
class MoveDto {
  @IsIn(['IN', 'OUT']) type: 'IN' | 'OUT';
  @IsInt() @Min(1) @Max(1_000_000_000) amount: number;
  @IsString() @Length(3, 255, { message: 'Tulis keterangan (minimal 3 huruf)' }) note: string;
  @IsOptional() @ValidateNested() @Type(() => ApprovalDto) approval?: ApprovalDto;
}
class CloseDto {
  @IsInt() @Min(0) @Max(1_000_000_000) countedCash: number;
  @IsOptional() @IsString() @Length(0, 255) note?: string;
}

/** Kas & shift: satu laci kas per outlet, satu shift terbuka pada satu waktu. */
@Controller('shifts')
export class ShiftsController {
  constructor(private prisma: PrismaService, private rt: RealtimeGateway, private approval: ApprovalService, private audit: AuditService) {}

  private current(outletId: string) {
    return this.prisma.cashShift.findFirst({ where: { outletId, closedAt: null }, orderBy: { openedAt: 'desc' } });
  }

  /** Laporan shift (X bila masih terbuka, Z bila sudah ditutup). */
  async report(shiftId: string, outletId: string) {
    const shift = await this.prisma.cashShift.findFirst({ where: { id: shiftId, outletId }, include: { moves: { orderBy: { createdAt: 'asc' } } } });
    if (!shift) throw new NotFoundException('Shift tidak ditemukan');
    const until = shift.closedAt ?? new Date();
    const [payments, orders, cancelledAfter, activity] = await Promise.all([
      this.prisma.payment.findMany({ where: { shiftId, order: { status: 'PAID' } }, select: { method: true, amount: true, received: true, change: true, tip: true } }),
      this.prisma.order.findMany({
        where: { shiftId, status: 'PAID' },
        select: { subtotal: true, discount: true, service: true, tax: true, rounding: true, total: true, cashierId: true, cashier: { select: { name: true } }, items: { select: { qty: true } } },
      }),
      // pesanan yang dibayar di shift ini lalu dibatalkan (uangnya dikembalikan dari laci)
      this.prisma.order.findMany({ where: { shiftId, status: 'CANCELLED' }, select: { no: true, total: true, cancelReason: true, payments: { select: { method: true, amount: true } } } }),
      this.prisma.auditLog.findMany({
        where: { outletId, createdAt: { gte: shift.openedAt, lte: until }, action: { in: ['order.cancel', 'item.void', 'order.discount', 'cash.out', 'cash.in', 'pay.overpay'] } },
        orderBy: { createdAt: 'asc' },
        select: { action: true, summary: true, userName: true, approvedByName: true, createdAt: true },
      }),
    ]);
    const byMethod: Record<string, { method: string; label: string; count: number; amount: number }> = {};
    for (const p of payments) {
      const m = (byMethod[p.method] ??= { method: p.method, label: PAY_LABEL[p.method as PayMethod] ?? p.method, count: 0, amount: 0 });
      m.count += 1;
      m.amount += p.amount;
    }
    const sum = <K extends keyof (typeof orders)[number]>(k: K) => orders.reduce((a, o) => a + (o[k] as number), 0);
    const cashSales = byMethod.CASH?.amount ?? 0;
    const cashIn = shift.moves.filter((m) => m.type === 'IN').reduce((a, m) => a + m.amount, 0);
    const cashOut = shift.moves.filter((m) => m.type === 'OUT').reduce((a, m) => a + m.amount, 0);
    // kelebihan bayar non-tunai yang dikembalikan tunai mengurangi isi laci
    const overpayChange = payments.filter((p) => p.method !== 'CASH').reduce((a, p) => a + p.change, 0);
    const tips: Record<string, { method: string; label: string; count: number; amount: number }> = {};
    for (const p of payments) {
      if (!p.tip) continue;
      const t = (tips[p.method] ??= { method: p.method, label: PAY_LABEL[p.method as PayMethod] ?? p.method, count: 0, amount: 0 });
      t.count += 1;
      t.amount += p.tip;
    }
    const expectedCash = shift.openingCash + cashSales + cashIn - cashOut - overpayChange;
    const perCashier = new Map<string, { name: string; count: number; total: number }>();
    for (const o of orders) {
      const c = perCashier.get(o.cashierId) ?? { name: o.cashier.name, count: 0, total: 0 };
      c.count += 1;
      c.total += o.total;
      perCashier.set(o.cashierId, c);
    }
    return {
      kind: shift.closedAt ? 'Z' : 'X',
      shift: {
        id: shift.id,
        openedAt: shift.openedAt,
        openedByName: shift.openedByName,
        closedAt: shift.closedAt,
        closedByName: shift.closedByName,
        openingCash: shift.openingCash,
        countedCash: shift.countedCash,
        note: shift.note,
      },
      sales: {
        orders: orders.length,
        items: orders.reduce((a, o) => a + o.items.reduce((b, i) => b + i.qty, 0), 0),
        subtotal: sum('subtotal'),
        discount: sum('discount'),
        service: sum('service'),
        tax: sum('tax'),
        rounding: sum('rounding'),
        total: sum('total'),
      },
      byMethod: Object.values(byMethod).sort((a, b) => b.amount - a.amount),
      tips: Object.values(tips),
      perCashier: [...perCashier.values()].sort((a, b) => b.total - a.total),
      cash: {
        opening: shift.openingCash,
        sales: cashSales,
        in: cashIn,
        out: cashOut,
        overpayChange,
        expected: shift.closedAt ? (shift.expectedCash ?? expectedCash) : expectedCash,
        counted: shift.countedCash,
        difference: shift.countedCash === null ? null : shift.countedCash - (shift.expectedCash ?? expectedCash),
      },
      moves: shift.moves.map((m) => ({ id: m.id, type: m.type, amount: m.amount, note: m.note, userName: m.userName, createdAt: m.createdAt })),
      cancelled: cancelledAfter.map((o) => ({ no: o.no, total: o.total, reason: o.cancelReason })),
      activity,
    };
  }

  @Get('current') @Menu('shift', 'pos')
  async getCurrent(@CurrentUser() u: AuthUser) {
    const s = await this.current(u.oid!);
    return { shift: s ? await this.report(s.id, u.oid!) : null, canApprove: this.approval.canSelfApprove(u) };
  }

  @Post('open') @HttpCode(200) @Menu('shift')
  async open(@CurrentUser() u: AuthUser, @Body() dto: OpenDto) {
    const s = await this.prisma.$transaction(async (tx) => {
      // kunci baris outlet supaya dua perangkat tidak membuka dua shift bersamaan
      await tx.$queryRaw`SELECT id FROM Outlet WHERE id = ${u.oid} FOR UPDATE`;
      if (await tx.cashShift.findFirst({ where: { outletId: u.oid!, closedAt: null } })) throw new BadRequestException('Masih ada shift yang terbuka. Tutup dulu sebelum membuka yang baru.');
      const created = await tx.cashShift.create({ data: { outletId: u.oid!, openedById: u.sub, openedByName: u.name, openingCash: dto.openingCash, note: dto.note?.trim() || null } });
      await this.audit.log(u, 'shift.open', `Buka kas dengan modal ${rp(dto.openingCash)}`, { entity: 'shift', entityId: created.id, tx });
      return created;
    });
    this.rt.emit(u.oid, 'shift');
    return this.report(s.id, u.oid!);
  }

  @Post('current/moves') @HttpCode(200) @Menu('shift')
  async move(@CurrentUser() u: AuthUser, @Body() dto: MoveDto) {
    const s = await this.current(u.oid!);
    if (!s) throw new BadRequestException('Belum ada shift yang terbuka');
    // kas keluar oleh kasir perlu persetujuan manajer
    const approver = dto.type === 'OUT' ? await this.approval.require(u, dto.approval, 'Kas keluar') : undefined;
    await this.prisma.$transaction(async (tx) => {
      await tx.cashMove.create({ data: { shiftId: s.id, type: dto.type, amount: dto.amount, note: dto.note.trim(), userId: u.sub, userName: u.name } });
      await this.audit.log(u, dto.type === 'IN' ? 'cash.in' : 'cash.out', `Kas ${dto.type === 'IN' ? 'masuk' : 'keluar'} ${rp(dto.amount)}: ${dto.note.trim()}`, { entity: 'shift', entityId: s.id, approver, tx });
    });
    this.rt.emit(u.oid, 'shift');
    return this.report(s.id, u.oid!);
  }

  @Post('current/close') @HttpCode(200) @Menu('shift')
  async close(@CurrentUser() u: AuthUser, @Body() dto: CloseDto) {
    const s = await this.current(u.oid!);
    if (!s) throw new BadRequestException('Belum ada shift yang terbuka');
    const open = await this.prisma.order.count({ where: { outletId: u.oid!, status: 'OPEN' } });
    const x = await this.report(s.id, u.oid!);
    const expected = x.cash.expected;
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.cashShift.updateMany({
        where: { id: s.id, closedAt: null },
        data: { closedAt: new Date(), closedById: u.sub, closedByName: u.name, expectedCash: expected, countedCash: dto.countedCash, note: [s.note, dto.note?.trim()].filter(Boolean).join(' · ') || null },
      });
      if (r.count !== 1) throw new BadRequestException('Shift ini baru saja ditutup di perangkat lain');
      const diff = dto.countedCash - expected;
      await this.audit.log(u, 'shift.close', `Tutup kas: seharusnya ${rp(expected)}, dihitung ${rp(dto.countedCash)}, selisih ${diff >= 0 ? '+' : '−'}${rp(Math.abs(diff))}`, {
        entity: 'shift', entityId: s.id, tx, detail: { expected, counted: dto.countedCash, difference: diff, openOrders: open },
      });
    });
    this.rt.emit(u.oid, 'shift');
    return { ...(await this.report(s.id, u.oid!)), openOrders: open };
  }

  /** Riwayat shift (pemilik/manajer melihat semua, kasir melihat miliknya). */
  @Get() @Menu('shift')
  async list(@CurrentUser() u: AuthUser, @Query('take') take?: string) {
    const all = u.role === 'OWNER' || u.role === 'MANAGER';
    const rows = await this.prisma.cashShift.findMany({
      where: { outletId: u.oid!, ...(all ? {} : { openedById: u.sub }) },
      orderBy: { openedAt: 'desc' },
      take: Math.min(100, Math.max(1, Number(take) || 30)),
    });
    return rows.map((s) => ({
      id: s.id,
      openedAt: s.openedAt,
      openedByName: s.openedByName,
      closedAt: s.closedAt,
      closedByName: s.closedByName,
      openingCash: s.openingCash,
      expectedCash: s.expectedCash,
      countedCash: s.countedCash,
      difference: s.countedCash === null || s.expectedCash === null ? null : s.countedCash - s.expectedCash,
    }));
  }

  @Get(':id/report') @Menu('shift')
  async get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.report(id, u.oid!);
  }
}
