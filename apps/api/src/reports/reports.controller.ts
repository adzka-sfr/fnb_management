import { Controller, Get, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, Menu } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { addDays, dayRange, localDate } from '../common/time';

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

@Module({ controllers: [ReportsController] })
export class ReportsModule {}
