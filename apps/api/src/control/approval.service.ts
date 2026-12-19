import { ForbiddenException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/auth-user';
import type { Prisma } from '../generated/prisma/client';

/** Persetujuan dari perangkat kasir: PIN manajer, atau kata sandi pemilik. */
export interface ApprovalInput {
  pin?: string;
  password?: string;
}
export interface Approver {
  id: string;
  name: string;
  self: boolean;
}

const MAX_FAIL = 5;
const LOCK_MS = 5 * 60_000;

@Injectable()
export class ApprovalService {
  private fails = new Map<string, { n: number; until: number }>();

  constructor(private prisma: PrismaService) {}

  /** Pemilik dan manajer menyetujui tindakannya sendiri. */
  canSelfApprove(u: AuthUser) {
    return u.role === 'OWNER' || u.role === 'MANAGER';
  }

  /**
   * Kembalikan penyetuju atau lempar 403 dengan kode `APPROVAL_REQUIRED` supaya layar kasir
   * menampilkan isian PIN manajer.
   */
  async require(u: AuthUser, approval: ApprovalInput | undefined, what: string): Promise<Approver> {
    if (this.canSelfApprove(u)) return { id: u.sub, name: u.name, self: true };
    const lock = this.fails.get(u.sub);
    if (lock && lock.until > Date.now()) {
      throw new ForbiddenException({ code: 'APPROVAL_LOCKED', message: `Terlalu banyak PIN salah. Coba lagi ${Math.ceil((lock.until - Date.now()) / 60000)} menit lagi.` });
    }
    const pin = approval?.pin?.trim();
    const password = approval?.password;
    if (!pin && !password) {
      throw new ForbiddenException({ code: 'APPROVAL_REQUIRED', message: `${what} perlu persetujuan manajer atau pemilik` });
    }
    let found: Approver | null = null;
    if (pin && /^\d{4,6}$/.test(pin)) {
      const managers = await this.prisma.user.findMany({
        where: { tenantId: u.tid!, role: 'MANAGER', active: true, pinHash: { not: null }, OR: [{ outletId: u.oid }, { outletId: null }] },
        select: { id: true, name: true, pinHash: true },
      });
      for (const m of managers) if (await bcrypt.compare(pin, m.pinHash!)) found = { id: m.id, name: m.name, self: false };
    } else if (password) {
      const owners = await this.prisma.user.findMany({ where: { tenantId: u.tid!, role: 'OWNER', active: true, passwordHash: { not: null } }, select: { id: true, name: true, passwordHash: true } });
      for (const o of owners) if (await bcrypt.compare(password, o.passwordHash!)) found = { id: o.id, name: o.name, self: false };
    }
    if (!found) {
      const cur = this.fails.get(u.sub) ?? { n: 0, until: 0 };
      cur.n += 1;
      if (cur.n >= MAX_FAIL) {
        cur.n = 0;
        cur.until = Date.now() + LOCK_MS;
      }
      this.fails.set(u.sub, cur);
      throw new ForbiddenException({ code: 'APPROVAL_INVALID', message: pin ? 'PIN manajer salah' : 'Kata sandi pemilik salah' });
    }
    this.fails.delete(u.sub);
    return found;
  }
}

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}

  async log(
    u: AuthUser,
    action: string,
    summary: string,
    opts: { entity?: string; entityId?: string; detail?: Prisma.InputJsonValue; approver?: Approver; tx?: Prisma.TransactionClient } = {},
  ) {
    const db = opts.tx ?? this.prisma;
    await db.auditLog.create({
      data: {
        tenantId: u.tid!,
        outletId: u.oid,
        userId: u.sub,
        userName: u.name,
        action,
        entity: opts.entity,
        entityId: opts.entityId,
        summary: summary.slice(0, 255),
        detail: opts.detail,
        approvedById: opts.approver && !opts.approver.self ? opts.approver.id : null,
        approvedByName: opts.approver && !opts.approver.self ? opts.approver.name : null,
      },
    });
  }
}
