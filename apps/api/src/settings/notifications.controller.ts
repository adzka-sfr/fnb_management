import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { CurrentUser } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { dayRange } from '../common/time';

/** Lonceng notifikasi: pesanan belum dibayar hari ini, dan (untuk pemilik) akun yang terkunci karena PIN salah. */
@Controller('notifications')
export class NotificationsController {
  constructor(private prisma: PrismaService, private access: AccessService) {}

  @Get()
  async list(@CurrentUser() u: AuthUser) {
    if (!u.tid || !u.oid) return { openOrders: [], readyOrders: [], lockedStaff: [], lowIngredients: [], tableRequests: [] };
    const { start, end } = dayRange();
    const [canOrders, canAccounts, canServe, canIngr, canReq] = await Promise.all([
      this.access.canUserOpen(u, ['orders']),
      this.access.canUserOpen(u, ['accounts']),
      this.access.canUserOpen(u, ['pos', 'orders']),
      this.access.canUserOpen(u, ['ingredients']),
      this.access.canUserOpen(u, ['selforder']),
    ]);
    const [openOrders, lockedStaff, readyOrders, ingredients, tableRequests] = await Promise.all([
      canOrders
        ? this.prisma.order.findMany({
            where: { outletId: u.oid, status: 'OPEN', createdAt: { gte: start, lt: end } },
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: { id: true, no: true, type: true, tableNo: true, total: true, createdAt: true },
          })
        : [],
      canAccounts
        ? this.prisma.user.findMany({
            where: { tenantId: u.tid, active: true, pinLockedUntil: { gt: new Date() } },
            select: { id: true, name: true, pinLockedUntil: true },
          })
        : [],
      // pesanan sudah selesai dimasak tapi belum diantar ke meja
      canServe && u.role !== 'KITCHEN'
        ? this.prisma.order.findMany({
            where: { outletId: u.oid, status: { not: 'CANCELLED' }, kitchenDoneAt: { not: null }, servedAt: null, createdAt: { gte: start, lt: end } },
            orderBy: { kitchenDoneAt: 'asc' },
            take: 20,
            select: { id: true, no: true, type: true, tableNo: true, kitchenDoneAt: true },
          })
        : [],
      canIngr ? this.prisma.ingredient.findMany({ where: { outletId: u.oid, deletedAt: null }, select: { id: true, name: true, unit: true, stock: true, lowStockAt: true } }) : [],
      // permintaan dari QR meja yang belum ditangani
      canReq && u.role !== 'KITCHEN'
        ? this.prisma.tableRequest.findMany({ where: { outletId: u.oid, status: 'NEW' }, orderBy: { createdAt: 'asc' }, take: 20, select: { id: true, type: true, tableName: true, note: true, total: true, createdAt: true } })
        : [],
    ]);
    const lowIngredients = ingredients
      .map((i) => ({ id: i.id, name: i.name, unit: i.unit, stock: Number(i.stock), lowStockAt: i.lowStockAt == null ? null : Number(i.lowStockAt) }))
      .filter((i) => i.stock <= 0 || (i.lowStockAt != null && i.stock <= i.lowStockAt));
    return { openOrders, readyOrders, lockedStaff, lowIngredients, tableRequests };
  }
}
