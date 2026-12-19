import { Controller, Get, Query } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, Menu } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { addDays, dayRange, localDate } from '../common/time';
import type { Prisma } from '../generated/prisma/client';

export const AUDIT_GROUPS: Record<string, string[]> = {
  void: ['item.void', 'order.cancel'],
  discount: ['order.discount', 'order.discount_remove'],
  cash: ['cash.in', 'cash.out', 'shift.open', 'shift.close'],
};

@Controller('audit')
export class AuditController {
  constructor(private prisma: PrismaService) {}

  @Get() @Menu('audit')
  async list(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string, @Query('group') group?: string) {
    const ok = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
    const end = ok(to) ?? localDate();
    const start = ok(from) ?? addDays(end, -6);
    const where: Prisma.AuditLogWhereInput = { tenantId: u.tid!, outletId: u.oid, createdAt: { gte: dayRange(start).start, lt: dayRange(end).end } };
    if (group && AUDIT_GROUPS[group]) where.action = { in: AUDIT_GROUPS[group] };
    const rows = await this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: 500 });
    return {
      from: start,
      to: end,
      rows: rows.map((r) => ({ id: r.id, action: r.action, summary: r.summary, userName: r.userName, approvedByName: r.approvedByName, createdAt: r.createdAt, detail: r.detail })),
    };
  }
}
