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
    if (!u.tid || !u.oid) return { openOrders: [], lockedStaff: [] };
    const { start, end } = dayRange();
    const [canOrders, canAccounts] = await Promise.all([this.access.canUserOpen(u, ['orders']), this.access.canUserOpen(u, ['accounts'])]);
    const [openOrders, lockedStaff] = await Promise.all([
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
    ]);
    return { openOrders, lockedStaff };
  }
}
