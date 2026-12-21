import { BadRequestException, Controller, Get, Module, Query } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, Menu } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { addDays, dayRange, localDate, localHour } from '../common/time';
import { PAY_LABEL, type PayMethod } from '../settings/settings.service';

@Controller('reports')
export class ReportsController {
  constructor(private prisma: PrismaService) {}

  private async day(outletId: string, date: string) {
    const { start, end } = dayRange(date);
    const agg = await this.prisma.order.aggregate({
      where: { outletId, status: 'PAID', createdAt: { gte: start, lt: end } },
      _sum: { total: true },
      _count: true,
    });
    return { sales: agg._sum.total ?? 0, count: agg._count };
  }

  /** Ringkasan penjualan hari ini (hanya pesanan lunas). */
  @Get('today')
  @Menu('summary')
  async today(@CurrentUser() u: AuthUser) {
    const outletId = u.oid!;
    const date = localDate();
    const { start, end } = dayRange(date);
    const paidToday = { outletId, status: 'PAID' as const, createdAt: { gte: start, lt: end } };
    const [today, yesterday, items, byType, recent, openCount] = await Promise.all([
      this.day(outletId, date),
      this.day(outletId, addDays(date, -1)),
      this.prisma.orderItem.groupBy({ by: ['productId', 'name'], where: { order: paidToday }, _sum: { qty: true, total: true } }),
      this.prisma.order.groupBy({ by: ['type'], where: paidToday, _count: true, _sum: { total: true } }),
      this.prisma.order.findMany({
        where: paidToday,
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { id: true, no: true, type: true, tableNo: true, total: true, createdAt: true, items: { select: { qty: true } } },
      }),
      this.prisma.order.count({ where: { outletId, status: 'OPEN', createdAt: { gte: start, lt: end } } }),
    ]);
    const itemsSold = items.reduce((a, i) => a + (i._sum.qty ?? 0), 0);
    // gabungkan per produk (nama bisa berubah di tengah hari)
    const perProduct = new Map<string, { name: string; qty: number; total: number }>();
    for (const i of items) {
      const cur = perProduct.get(i.productId) ?? { name: i.name, qty: 0, total: 0 };
      cur.qty += i._sum.qty ?? 0;
      cur.total += i._sum.total ?? 0;
      perProduct.set(i.productId, cur);
    }
    const top = [...perProduct.values()].sort((a, b) => b.qty - a.qty).slice(0, 5);
    const t = (type: 'DINE_IN' | 'TAKE_AWAY') => byType.find((b) => b.type === type);
    return {
      date,
      sales: today.sales,
      count: today.count,
      average: today.count ? Math.round(today.sales / today.count) : 0,
      itemsSold,
      openCount,
      yesterday,
      top,
      split: {
        dineIn: { count: t('DINE_IN')?._count ?? 0, total: t('DINE_IN')?._sum.total ?? 0 },
        takeAway: { count: t('TAKE_AWAY')?._count ?? 0, total: t('TAKE_AWAY')?._sum.total ?? 0 },
      },
      recent: recent.map((r) => ({ id: r.id, no: r.no, type: r.type, tableNo: r.tableNo, total: r.total, createdAt: r.createdAt, itemCount: r.items.reduce((a, i) => a + i.qty, 0) })),
    };
  }
}

/** Laporan penjualan untuk rentang tanggal: per hari, per jam, per metode bayar, menu terlaris, per kasir. */
@Controller('reports')
export class SalesReportController {
  constructor(private prisma: PrismaService) {}

  @Get('sales')
  @Menu('reports')
  async sales(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    const ok = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
    const end = ok(to) ?? localDate();
    const start = ok(from) ?? end;
    if (start > end) throw new BadRequestException('Tanggal awal harus sebelum tanggal akhir');
    if (start < addDays(end, -92)) throw new BadRequestException('Rentang laporan maksimal 93 hari');
    const range = { gte: dayRange(start).start, lt: dayRange(end).end };
    const [orders, cancelled, voids] = await Promise.all([
      this.prisma.order.findMany({
        where: { outletId: u.oid!, status: 'PAID', createdAt: range },
        select: {
          createdAt: true, type: true, subtotal: true, discount: true, service: true, tax: true, rounding: true, total: true, cashierId: true,
          cashier: { select: { name: true } },
          payments: { select: { method: true, amount: true, received: true, change: true, tip: true } },
          items: { select: { productId: true, name: true, qty: true, total: true } },
        },
      }),
      this.prisma.order.aggregate({ where: { outletId: u.oid!, status: 'CANCELLED', createdAt: range }, _count: true, _sum: { total: true } }),
      this.prisma.auditLog.count({ where: { outletId: u.oid, action: 'item.void', createdAt: range } }),
    ]);
    const days: string[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
    const byDay = new Map(days.map((d) => [d, { date: d, count: 0, total: 0 }]));
    const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, count: 0, total: 0 }));
    const byMethod = new Map<string, { method: string; label: string; count: number; amount: number }>();
    const products = new Map<string, { name: string; qty: number; total: number }>();
    const cashiers = new Map<string, { name: string; count: number; total: number }>();
    const types = { DINE_IN: { count: 0, total: 0 }, TAKE_AWAY: { count: 0, total: 0 } };
    const sum = { orders: 0, items: 0, subtotal: 0, discount: 0, service: 0, tax: 0, rounding: 0, total: 0 };
    // kelebihan bayar non-tunai: disimpan sebagai tip atau dikembalikan tunai
    const overpay = { count: 0, tips: 0, change: 0, byMethod: new Map<string, { method: string; label: string; count: number; tips: number; change: number }>() };
    for (const o of orders) {
      sum.orders += 1;
      sum.subtotal += o.subtotal;
      sum.discount += o.discount;
      sum.service += o.service;
      sum.tax += o.tax;
      sum.rounding += o.rounding;
      sum.total += o.total;
      const d = byDay.get(localDate(o.createdAt));
      if (d) { d.count += 1; d.total += o.total; }
      const h = byHour[localHour(o.createdAt)];
      h.count += 1;
      h.total += o.total;
      types[o.type].count += 1;
      types[o.type].total += o.total;
      for (const p of o.payments) {
        const m = byMethod.get(p.method) ?? { method: p.method, label: PAY_LABEL[p.method as PayMethod] ?? p.method, count: 0, amount: 0 };
        m.count += 1;
        m.amount += p.amount;
        byMethod.set(p.method, m);
        if (p.method !== 'CASH' && p.received > p.amount) {
          const x = overpay.byMethod.get(p.method) ?? { method: p.method, label: m.label, count: 0, tips: 0, change: 0 };
          x.count += 1;
          x.tips += p.tip;
          x.change += p.change;
          overpay.byMethod.set(p.method, x);
          overpay.count += 1;
          overpay.tips += p.tip;
          overpay.change += p.change;
        }
      }
      for (const i of o.items) {
        if (i.qty <= 0) continue;
        sum.items += i.qty;
        const p = products.get(i.productId) ?? { name: i.name, qty: 0, total: 0 };
        p.qty += i.qty;
        p.total += i.total;
        products.set(i.productId, p);
      }
      const c = cashiers.get(o.cashierId) ?? { name: o.cashier.name, count: 0, total: 0 };
      c.count += 1;
      c.total += o.total;
      cashiers.set(o.cashierId, c);
    }
    const top = [...products.values()].sort((a, b) => b.qty - a.qty || b.total - a.total);
    return {
      from: start,
      to: end,
      summary: { ...sum, average: sum.orders ? Math.round(sum.total / sum.orders) : 0, cancelled: cancelled._count, cancelledTotal: cancelled._sum.total ?? 0, voids },
      byDay: [...byDay.values()],
      byHour,
      byMethod: [...byMethod.values()].sort((a, b) => b.amount - a.amount),
      overpay: { count: overpay.count, tips: overpay.tips, change: overpay.change, byMethod: [...overpay.byMethod.values()] },
      byType: types,
      topProducts: top.slice(0, 20),
      byCashier: [...cashiers.values()].sort((a, b) => b.total - a.total),
    };
  }
}

@Module({ controllers: [ReportsController, SalesReportController] })
export class ReportsModule {}
