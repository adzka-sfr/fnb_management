import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SettingsService, PAY_LABEL, type PayMethod, type PaymentSetting, type MemberSetting } from '../settings/settings.service';
import { AccessService } from '../access/access.service';
import { calcTotals, type Discount } from '../common/pricing';
import { ApprovalService, AuditService, type ApprovalInput } from '../control/approval.service';
import { dayRange, localDate } from '../common/time';
import type { AuthUser } from '../common/auth-user';
import { Prisma } from '../generated/prisma/client';

export interface ItemInput {
  productId: string;
  qty: number;
  note?: string;
  options?: { groupId: string; optionIds: string[] }[];
}
export interface CreateOrderInput {
  mutationId?: string;
  type: 'DINE_IN' | 'TAKE_AWAY';
  tableNo?: string;
  items: ItemInput[];
  payment?: { received: number }; // format lama: tunai saja
  payments?: PayInput[];
  discount?: DiscountInput;
  approval?: ApprovalInput;
  memberId?: string | null;
  source?: 'POS' | 'TABLE';
}
export interface PayInput {
  method: PayMethod;
  amount?: number; // untuk non-tunai: nominal yang dibayar pelanggan (boleh lebih dari sisa tagihan); tunai dihitung dari sisa
  received?: number; // khusus tunai
  ref?: string;
  overpay?: 'tip' | 'change'; // kelebihan non-tunai: disimpan sebagai tip atau dikembalikan tunai
}
export interface DiscountInput {
  rate?: number;
  amount?: number;
  note?: string;
}

const NEEDS_REF: PayMethod[] = ['DEBIT', 'CREDIT', 'TRANSFER'];

const orderInclude = {
  items: { include: { modifiers: true }, orderBy: [{ batch: 'asc' }, { id: 'asc' }] },
  payments: true,
  cashier: { select: { name: true } },
  member: { select: { id: true, name: true, phone: true, points: true } },
  outlet: { select: { name: true, address: true, phone: true, receiptFooter: true, code: true } },
} satisfies Prisma.OrderInclude;

type OrderFull = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

function present(o: OrderFull) {
  const pays = [...o.payments].sort((a, b) => (a.method === 'CASH' ? 1 : 0) - (b.method === 'CASH' ? 1 : 0));
  const cash = pays.find((p) => p.method === 'CASH');
  const lastBatch = o.items.reduce((m, i) => Math.max(m, i.batch), 1);
  return {
    id: o.id,
    no: o.no,
    type: o.type,
    tableNo: o.tableNo,
    status: o.status,
    subtotal: o.subtotal,
    discount: o.discount,
    discountRate: o.discountRate,
    discountNote: o.discountNote,
    serviceRate: o.serviceRate,
    service: o.service,
    rounding: o.rounding,
    tax: o.tax,
    taxRate: o.taxRate,
    total: o.total,
    createdAt: o.createdAt,
    paidAt: o.paidAt,
    cancelledAt: o.cancelledAt,
    cancelReason: o.cancelReason,
    kitchenDoneAt: o.kitchenDoneAt,
    servedAt: o.servedAt,
    tableReleasedAt: o.tableReleasedAt,
    cashier: o.cashier.name,
    outlet: o.outlet,
    // ringkasan lama (satu baris) tetap dikirim untuk layar yang belum diperbarui
    payment: pays.length ? { method: pays.length > 1 ? 'MIXED' : pays[0].method, received: pays.reduce((a, p) => a + p.received, 0), change: cash?.change ?? 0 } : null,
    payments: pays.map((p) => ({ method: p.method, label: PAY_LABEL[p.method as PayMethod] ?? p.method, amount: p.amount, received: p.received, change: p.change, tip: p.tip, ref: p.ref })),
    member: o.member ? { id: o.member.id, name: o.member.name, phone: o.member.phone, points: o.member.points } : null,
    pointsEarned: o.pointsEarned,
    pointsUsed: o.pointsUsed,
    source: o.source,
    lastBatch,
    itemCount: o.items.reduce((a, i) => a + i.qty, 0),
    items: o.items.filter((i) => i.qty > 0).map((i) => ({
      id: i.id,
      productId: i.productId,
      name: i.name,
      qty: i.qty,
      basePrice: i.basePrice,
      unitPrice: i.unitPrice,
      total: i.total,
      note: i.note,
      batch: i.batch,
      voidQty: i.voidQty,
      modifiers: i.modifiers.map((m) => ({ groupName: m.groupName, name: m.name, price: m.price })),
    })),
  };
}

@Injectable()
export class OrdersService {
  constructor(
    private prisma: PrismaService,
    private rt: RealtimeGateway,
    private settings: SettingsService,
    private approval: ApprovalService,
    private audit: AuditService,
    private access: AccessService,
  ) {}

  /** Pengaturan yang dibutuhkan layar kasir: pajak/service/pembulatan, metode bayar, dan shift kas yang terbuka. */
  async config(u: AuthUser) {
    const [outlet, payments, shift, members, features] = await Promise.all([
      this.prisma.outlet.findUniqueOrThrow({ where: { id: u.oid! }, select: { taxRate: true, serviceRate: true, roundTo: true, roundMode: true, requireShift: true } }),
      this.settings.getPayments(u.tid!),
      this.openShift(u.oid!),
      this.settings.getMembers(u.tid!),
      this.access.featuresFor(u.tid!, u.oid),
    ]);
    return {
      ...outlet,
      payments: { ...payments, labels: PAY_LABEL },
      members: features.has('MEMBER') ? members : null,
      display: features.has('CUSTOMER_DISPLAY'),
      shift: shift ? { id: shift.id, openedAt: shift.openedAt, openedByName: shift.openedByName } : null,
      canApprove: this.approval.canSelfApprove(u),
    };
  }

  openShift(outletId: string, db: Prisma.TransactionClient | PrismaService = this.prisma) {
    return db.cashShift.findFirst({ where: { outletId, closedAt: null }, orderBy: { openedAt: 'desc' } });
  }

  /**
   * Ubah daftar pembayaran dari layar kasir menjadi baris Payment.
   * Non-tunai dipakai sebesar nominalnya. Baris non-tunai terakhir boleh lebih dari sisa tagihan
   * (pelanggan membulatkan ke atas): kelebihannya disimpan sebagai tip atau dikembalikan tunai dari laci,
   * sesuai pengaturan pemilik. Tunai selalu menutup sisa tagihan dan menghitung kembalian.
   * Poin member (POINTS) dipakai sebesar nilai rupiahnya.
   */
  private async settle(
    o: { total: number; memberId: string | null; no?: string },
    input: PayInput[],
    ctx: { setting: PaymentSetting; members: MemberSetting; memberOn: boolean },
    u: AuthUser,
    shiftId: string | null,
    approval?: ApprovalInput,
  ) {
    const { setting, members } = ctx;
    if (!input.length) throw new BadRequestException('Pilih metode pembayaran');
    const rows: Prisma.PaymentCreateWithoutOrderInput[] = [];
    const cashLines = input.filter((p) => p.method === 'CASH');
    if (cashLines.length > 1) throw new BadRequestException('Tunai cukup satu baris');
    if (input.filter((p) => p.method === 'POINTS').length > 1) throw new BadRequestException('Poin member cukup satu baris');
    const nonCash = input.filter((p) => p.method !== 'CASH');
    let rest = o.total;
    let pointsUsed = 0;
    let overpay: { method: string; amount: number; as: 'tip' | 'change'; approver?: Awaited<ReturnType<ApprovalService['require']>> } | null = null;
    for (const [i, p] of nonCash.entries()) {
      const label = PAY_LABEL[p.method] ?? p.method;
      if (p.method === 'POINTS') {
        if (!ctx.memberOn) throw new BadRequestException('Fitur member belum aktif');
        if (!o.memberId) throw new BadRequestException('Pilih member dulu sebelum menukar poin');
      } else if (!setting.methods[p.method]) throw new BadRequestException(`Metode ${label} tidak aktif di outlet ini`);
      const paid = Math.round(p.amount ?? 0);
      if (paid <= 0) throw new BadRequestException(`Isi nominal ${label}`);
      if (rest <= 0) throw new BadRequestException('Tagihan sudah lunas, hapus pembayaran yang berlebih');
      const ref = p.ref?.trim() || null;
      if (setting.requireRef && NEEDS_REF.includes(p.method) && !ref) throw new BadRequestException(`Isi nomor referensi ${label}`);
      const applied = Math.min(paid, rest);
      const excess = paid - applied;
      let tip = 0;
      let change = 0;
      if (p.method === 'POINTS') {
        if (excess > 0) throw new BadRequestException('Nilai poin melebihi sisa tagihan');
        if (applied % members.pointValue !== 0) throw new BadRequestException(`Nilai tukar poin harus kelipatan Rp${members.pointValue.toLocaleString('id-ID')}`);
        pointsUsed = applied / members.pointValue;
        if (pointsUsed < members.minRedeem) throw new BadRequestException(`Poin minimal ditukar ${members.minRedeem}`);
      }
      if (excess > 0) {
        if (i !== nonCash.length - 1 || cashLines.some((c) => (c.received ?? c.amount ?? 0) > 0)) {
          throw new BadRequestException('Hanya pembayaran terakhir yang boleh melebihi tagihan');
        }
        if (setting.overpay === 'off') throw new BadRequestException(`Nominal ${label} melebihi sisa tagihan Rp${rest.toLocaleString('id-ID')}`);
        const as = setting.overpay === 'ask' ? (p.overpay ?? 'tip') : setting.overpay;
        const approver = setting.overpayMax > 0 && excess > setting.overpayMax
          ? await this.approval.require(u, approval, `Kelebihan bayar ${label} Rp${excess.toLocaleString('id-ID')} (batas Rp${setting.overpayMax.toLocaleString('id-ID')})`)
          : undefined;
        if (as === 'tip') tip = excess;
        else change = excess;
        overpay = { method: p.method, amount: excess, as, approver };
      }
      rest -= applied;
      rows.push({ method: p.method, amount: applied, received: paid, change, tip, ref: p.method === 'POINTS' ? `${pointsUsed} poin` : ref, shiftId, userId: u.sub });
    }
    if (cashLines.length) {
      const received = Math.round(cashLines[0].received ?? cashLines[0].amount ?? 0);
      if (received < rest) throw new BadRequestException('Uang diterima kurang dari total');
      if (rest > 0 || received > 0) rows.push({ method: 'CASH', amount: rest, received, change: received - rest, tip: 0, ref: null, shiftId, userId: u.sub });
    } else if (rest > 0) {
      throw new BadRequestException(`Pembayaran masih kurang Rp${rest.toLocaleString('id-ID')}`);
    }
    return { rows, pointsUsed, overpay };
  }

  private async paymentContext(u: AuthUser, requireShift: boolean) {
    const [setting, shift, members, features] = await Promise.all([
      this.settings.getPayments(u.tid!),
      this.openShift(u.oid!),
      this.settings.getMembers(u.tid!),
      this.access.featuresFor(u.tid!, u.oid),
    ]);
    if (requireShift && !shift) throw new BadRequestException({ code: 'SHIFT_REQUIRED', message: 'Buka kas (shift) dulu sebelum menerima pembayaran' });
    return { setting, members, memberOn: features.has('MEMBER'), shiftId: shift?.id ?? null };
  }

  /**
   * Setelah pesanan lunas: catat poin yang dipakai/didapat dan statistik member, plus jejak kelebihan bayar.
   * Dijalankan di dalam transaksi yang sama dengan pembayaran.
   */
  private async afterPaid(
    tx: Prisma.TransactionClient,
    u: AuthUser,
    order: { id: string; no: string; total: number; memberId: string | null },
    settled: Awaited<ReturnType<OrdersService['settle']>>,
    members: MemberSetting,
  ) {
    let earned = 0;
    if (order.memberId) {
      const spend = order.total - settled.pointsUsed * members.pointValue;
      earned = members.earnPer > 0 ? Math.floor(Math.max(0, spend) / members.earnPer) : 0;
      const r = await tx.member.updateMany({
        where: { id: order.memberId, deletedAt: null, points: { gte: settled.pointsUsed } },
        data: { points: { increment: earned - settled.pointsUsed }, totalSpent: { increment: order.total }, visits: { increment: 1 }, lastVisit: new Date() },
      });
      if (r.count !== 1) throw new BadRequestException('Poin member tidak cukup atau member sudah dihapus');
      await tx.order.update({ where: { id: order.id }, data: { pointsEarned: earned, pointsUsed: settled.pointsUsed } });
    }
    if (settled.overpay) {
      const op = settled.overpay;
      const label = PAY_LABEL[op.method as PayMethod] ?? op.method;
      await this.audit.log(u, 'pay.overpay', `Kelebihan ${label} Rp${op.amount.toLocaleString('id-ID')} pada ${order.no}: ${op.as === 'tip' ? 'disimpan sebagai tip' : 'dikembalikan tunai'}`, {
        entity: 'order', entityId: order.id, approver: op.approver, tx,
        detail: { method: op.method, amount: op.amount, as: op.as },
      });
    }
    return earned;
  }

  private discountOf(d?: DiscountInput): Discount {
    return { rate: d?.rate ? Math.round(d.rate) : 0, amount: d?.rate ? 0 : Math.round(d?.amount ?? 0) };
  }

  /** Hitung ulang total pesanan terbuka setelah item ditambah/di-void atau diskon diubah. */
  private async recompute(tx: Prisma.TransactionClient, orderId: string) {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, outlet: { select: { roundTo: true, roundMode: true } } } });
    const t = calcTotals(o.items, { taxRate: o.taxRate, serviceRate: o.serviceRate, roundTo: o.outlet.roundTo, roundMode: o.outlet.roundMode }, { rate: o.discountRate, amount: o.discount });
    await tx.order.update({
      where: { id: orderId },
      data: { subtotal: t.subtotal, discount: t.discount, discountRate: t.discountRate, service: t.service, tax: t.tax, rounding: t.rounding, total: t.total },
    });
    return t;
  }

  /** Hitung ulang semua harga di server dari data menu; harga dari perangkat tidak dipercaya. */
  async buildItems(tenantId: string, items: ItemInput[]) {
    if (!items.length) throw new BadRequestException('Pesanan masih kosong');
    const ids = [...new Set(items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { tenantId, id: { in: ids }, deletedAt: null },
      include: { modifierGroups: { include: { group: { include: { options: true } } } } },
    });
    const wanted = new Map<string, number>();
    for (const it of items) wanted.set(it.productId, (wanted.get(it.productId) ?? 0) + it.qty);
    return items.map((it) => {
      const p = products.find((x) => x.id === it.productId);
      if (!p) throw new BadRequestException('Ada menu yang sudah tidak tersedia. Muat ulang kasir.');
      if (p.soldOut || p.stock === 0) throw new BadRequestException(`${p.name} sedang habis`);
      if (p.stock !== null && p.stock < wanted.get(p.id)!) throw new BadRequestException(`Stok ${p.name} tinggal ${p.stock}`);
      const mods: { groupName: string; name: string; price: number }[] = [];
      for (const link of p.modifierGroups) {
        const g = link.group;
        if (g.deletedAt) continue;
        const chosen = it.options?.find((o) => o.groupId === g.id)?.optionIds ?? [];
        const opts = chosen.map((id) => {
          const o = g.options.find((x) => x.id === id);
          if (!o) throw new BadRequestException(`Pilihan ${g.name} untuk ${p.name} tidak valid. Muat ulang kasir.`);
          return o;
        });
        if (!g.multi && opts.length !== 1) throw new BadRequestException(`Pilih satu ${g.name} untuk ${p.name}`);
        const sorted = [...new Set(opts)].sort((a, b) => a.sortOrder - b.sortOrder);
        for (const o of sorted) mods.push({ groupName: g.name, name: o.name, price: o.price });
      }
      const unitPrice = p.price + mods.reduce((s, m) => s + m.price, 0);
      return { productId: p.id, tracked: p.stock !== null, name: p.name, basePrice: p.price, unitPrice, qty: it.qty, total: unitPrice * it.qty, note: it.note?.trim() || null, mods };
    });
  }

  private async nextNo(tx: Prisma.TransactionClient, outletId: string, code: string) {
    const prefix = `${code}-${localDate().replace(/-/g, '')}-`;
    const last = await tx.order.findFirst({ where: { outletId, no: { startsWith: prefix } }, orderBy: { no: 'desc' }, select: { no: true } });
    const n = last ? parseInt(last.no.slice(prefix.length), 10) + 1 : 1;
    return prefix + String(n).padStart(4, '0');
  }

  async create(u: AuthUser, input: CreateOrderInput) {
    if (input.mutationId) {
      const dup = await this.prisma.order.findUnique({ where: { mutationId: input.mutationId }, include: orderInclude });
      if (dup) {
        if (dup.outletId !== u.oid) throw new ForbiddenException('Pesanan milik outlet lain');
        return present(dup);
      }
    }
    if (input.type === 'DINE_IN' && !input.tableNo?.trim()) throw new BadRequestException('Isi nomor meja untuk dine-in');
    const outlet = await this.prisma.outlet.findUniqueOrThrow({ where: { id: u.oid! } });
    if (input.type === 'DINE_IN') {
      // kalau pemilik sudah membuat daftar meja, nomor meja harus salah satu meja aktif
      const tables = await this.prisma.diningTable.findMany({ where: { outletId: outlet.id, deletedAt: null, active: true }, select: { name: true } });
      if (tables.length && !tables.some((t) => t.name === input.tableNo!.trim())) {
        throw new BadRequestException(`Meja ${input.tableNo!.trim()} tidak ada di daftar meja. Pilih meja dari daftar.`);
      }
    }
    const lines = await this.buildItems(u.tid!, input.items);
    const disc = this.discountOf(input.discount);
    const hasDiscount = !!(disc.rate || disc.amount);
    const approver = hasDiscount ? await this.approval.require(u, input.approval, 'Diskon') : undefined;
    const totals = calcTotals(lines, outlet, disc);
    const memberId = input.memberId ? await this.checkMember(u, input.memberId) : null;
    const payIn = input.payments ?? (input.payment ? [{ method: 'CASH' as const, received: input.payment.received }] : null);
    const ctx = payIn ? await this.paymentContext(u, outlet.requireShift) : null;
    const settled = payIn ? await this.settle({ total: totals.total, memberId }, payIn, ctx!, u, ctx!.shiftId, input.approval) : null;
    const payRows = settled?.rows ?? null;

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const order = await this.prisma.$transaction(async (tx) => {
          const no = await this.nextNo(tx, outlet.id, outlet.code);
          const paid = !!payRows;
          await this.takeStock(tx, lines);
          const created = await tx.order.create({
            data: {
              tenantId: u.tid!,
              outletId: outlet.id,
              no,
              mutationId: input.mutationId,
              type: input.type,
              tableNo: input.type === 'DINE_IN' ? input.tableNo!.trim() : null,
              status: paid ? 'PAID' : 'OPEN',
              taxRate: outlet.taxRate,
              ...totals,
              discountNote: hasDiscount ? input.discount?.note?.trim().slice(0, 120) || null : null,
              shiftId: paid ? ctx!.shiftId : null,
              cashierId: u.sub,
              memberId,
              source: input.source ?? 'POS',
              paidAt: paid ? new Date() : null,
              items: {
                create: lines.map((l) => ({
                  productId: l.productId,
                  name: l.name,
                  basePrice: l.basePrice,
                  unitPrice: l.unitPrice,
                  qty: l.qty,
                  total: l.total,
                  note: l.note,
                  modifiers: { create: l.mods },
                })),
              },
              payments: paid ? { create: payRows! } : undefined,
            },
            include: orderInclude,
          });
          if (settled) await this.afterPaid(tx, u, created, settled, ctx!.members);
          if (hasDiscount) {
            await this.audit.log(u, 'order.discount', `Diskon ${disc.rate ? disc.rate + '%' : 'Rp' + totals.discount.toLocaleString('id-ID')} pada ${no}`, {
              entity: 'order', entityId: created.id, approver, tx,
              detail: { rate: disc.rate ?? 0, amount: totals.discount, note: input.discount?.note ?? null },
            });
          }
          return created;
        });
        this.rt.emit(outlet.id, 'orders', 'tables', 'notif', ...(lines.some((l) => l.tracked) ? (['stock'] as const) : []), ...(memberId ? (['members'] as const) : []));
        return settled && memberId ? this.get(u, order.id) : present(order);
      } catch (e) {
        // nomor transaksi bentrok karena dua kasir bersamaan: coba nomor berikutnya
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && attempt < 3) {
          if (input.mutationId) {
            const dup = await this.prisma.order.findUnique({ where: { mutationId: input.mutationId }, include: orderInclude });
            if (dup) return present(dup);
          }
          continue;
        }
        throw e;
      }
    }
    throw new BadRequestException('Gagal membuat nomor transaksi, coba lagi');
  }

  /** Kurangi stok menu yang dilacak. Gagal bila stok tidak cukup (mis. dua kasir menjual bersamaan). */
  private async takeStock(tx: Prisma.TransactionClient, lines: { productId: string; tracked: boolean; name: string; qty: number }[]) {
    const per = new Map<string, { name: string; qty: number }>();
    for (const l of lines) {
      if (!l.tracked) continue;
      const cur = per.get(l.productId) ?? { name: l.name, qty: 0 };
      cur.qty += l.qty;
      per.set(l.productId, cur);
    }
    for (const [id, { name, qty }] of per) {
      const r = await tx.product.updateMany({ where: { id, stock: { gte: qty } }, data: { stock: { decrement: qty } } });
      if (r.count !== 1) {
        const p = await tx.product.findUnique({ where: { id }, select: { stock: true } });
        throw new BadRequestException(p?.stock ? `Stok ${name} tinggal ${p.stock}` : `${name} sedang habis`);
      }
    }
  }

  private async load(u: AuthUser, id: string) {
    const o = await this.prisma.order.findFirst({ where: { id, outletId: u.oid! }, include: orderInclude });
    if (!o) throw new NotFoundException('Pesanan tidak ditemukan');
    return o;
  }

  async get(u: AuthUser, id: string) {
    return present(await this.load(u, id));
  }

  async pay(u: AuthUser, id: string, input: PayInput[], approval?: ApprovalInput) {
    const o = await this.load(u, id);
    if (o.status !== 'OPEN') throw new BadRequestException('Pesanan ini sudah lunas atau dibatalkan');
    const outlet = await this.prisma.outlet.findUniqueOrThrow({ where: { id: u.oid! }, select: { requireShift: true } });
    const ctx = await this.paymentContext(u, outlet.requireShift);
    const settled = await this.settle(o, input, ctx, u, ctx.shiftId, approval);
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.order.updateMany({ where: { id, status: 'OPEN', total: o.total }, data: { status: 'PAID', paidAt: new Date(), shiftId: ctx.shiftId } });
      if (res.count === 0) throw new BadRequestException('Pesanan ini baru saja diubah atau diproses di perangkat lain. Muat ulang lalu coba lagi.');
      for (const r of settled.rows) await tx.payment.create({ data: { ...r, orderId: id } });
      await this.afterPaid(tx, u, o, settled, ctx.members);
    });
    this.rt.emit(u.oid, 'orders', 'tables', 'notif', ...(o.memberId ? (['members'] as const) : []));
    return this.get(u, id);
  }

  /** Pastikan member milik usaha ini. */
  private async checkMember(u: AuthUser, memberId: string) {
    const m = await this.prisma.member.findFirst({ where: { id: memberId, tenantId: u.tid!, deletedAt: null }, select: { id: true } });
    if (!m) throw new BadRequestException('Member tidak ditemukan');
    return m.id;
  }

  /** Pasang/lepas member pada pesanan yang belum dibayar (open bill). */
  async setMember(u: AuthUser, id: string, memberId: string | null) {
    const o = await this.load(u, id);
    if (o.status !== 'OPEN') throw new BadRequestException('Member hanya bisa diganti sebelum dibayar');
    const mid = memberId ? await this.checkMember(u, memberId) : null;
    await this.prisma.order.update({ where: { id }, data: { memberId: mid } });
    this.rt.emit(u.oid, 'orders');
    return this.get(u, id);
  }

  /** Open bill: tambah item ke pesanan yang belum dibayar. */
  async addItems(u: AuthUser, id: string, items: ItemInput[]) {
    const o = await this.load(u, id);
    if (o.status !== 'OPEN') throw new BadRequestException('Item hanya bisa ditambah ke pesanan yang belum dibayar');
    const lines = await this.buildItems(u.tid!, items);
    const batch = o.items.reduce((m, i) => Math.max(m, i.batch), 1) + 1;
    await this.prisma.$transaction(async (tx) => {
      const still = await tx.order.updateMany({ where: { id, status: 'OPEN' }, data: { kitchenDoneAt: null, servedAt: null } });
      if (still.count !== 1) throw new BadRequestException('Pesanan ini baru saja dibayar atau dibatalkan');
      await this.takeStock(tx, lines);
      for (const l of lines) {
        await tx.orderItem.create({
          data: { orderId: id, productId: l.productId, name: l.name, basePrice: l.basePrice, unitPrice: l.unitPrice, qty: l.qty, total: l.total, note: l.note, batch, modifiers: { create: l.mods } },
        });
      }
      await this.recompute(tx, id);
    });
    this.rt.emit(u.oid, 'orders', 'tables', 'notif', ...(lines.some((l) => l.tracked) ? (['stock'] as const) : []));
    return this.get(u, id);
  }

  /** Void sebagian/seluruh item pada pesanan yang belum dibayar. Perlu persetujuan manajer. */
  async voidItem(u: AuthUser, id: string, itemId: string, qty: number, reason: string, approval?: ApprovalInput) {
    const o = await this.load(u, id);
    if (o.status !== 'OPEN') throw new BadRequestException('Void item hanya untuk pesanan yang belum dibayar. Pesanan lunas dibatalkan seluruhnya.');
    const item = o.items.find((i) => i.id === itemId);
    if (!item || item.qty <= 0) throw new NotFoundException('Item tidak ditemukan');
    const n = Math.min(item.qty, Math.max(1, Math.round(qty)));
    const remaining = o.items.reduce((a, i) => a + i.qty, 0) - n;
    if (remaining <= 0) throw new BadRequestException('Semua item akan habis. Batalkan pesanannya saja.');
    const approver = await this.approval.require(u, approval, 'Void item');
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.orderItem.updateMany({ where: { id: itemId, qty: { gte: n } }, data: { qty: { decrement: n }, voidQty: { increment: n }, total: { decrement: item.unitPrice * n } } });
      if (r.count !== 1) throw new BadRequestException('Item baru saja diubah di perangkat lain');
      await tx.product.updateMany({ where: { id: item.productId, stock: { not: null } }, data: { stock: { increment: n } } });
      await this.recompute(tx, id);
      await this.audit.log(u, 'item.void', `Void ${n}× ${item.name} pada ${o.no}: ${reason.trim()}`, {
        entity: 'order', entityId: id, approver, tx,
        detail: { item: item.name, qty: n, amount: item.unitPrice * n, reason: reason.trim() },
      });
    });
    this.rt.emit(u.oid, 'orders', 'tables', 'notif', 'stock');
    return this.get(u, id);
  }

  /** Ubah diskon pesanan yang belum dibayar. Menambah diskon perlu persetujuan manajer; menghapus tidak. */
  async setDiscount(u: AuthUser, id: string, input: DiscountInput, approval?: ApprovalInput) {
    const o = await this.load(u, id);
    if (o.status !== 'OPEN') throw new BadRequestException('Diskon hanya bisa diubah sebelum dibayar');
    const disc = this.discountOf(input);
    const removing = !disc.rate && !disc.amount;
    const approver = removing ? { id: u.sub, name: u.name, self: true } : await this.approval.require(u, approval, 'Diskon');
    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({ where: { id }, data: { discountRate: disc.rate ?? 0, discount: disc.amount ?? 0, discountNote: removing ? null : input.note?.trim().slice(0, 120) || null } });
      const t = await this.recompute(tx, id);
      await this.audit.log(u, removing ? 'order.discount_remove' : 'order.discount', removing ? `Hapus diskon pada ${o.no}` : `Diskon ${disc.rate ? disc.rate + '%' : 'Rp' + t.discount.toLocaleString('id-ID')} pada ${o.no}`, {
        entity: 'order', entityId: id, approver, tx,
        detail: { rate: disc.rate ?? 0, amount: t.discount, note: input.note ?? null },
      });
    });
    this.rt.emit(u.oid, 'orders', 'tables');
    return this.get(u, id);
  }

  async cancel(u: AuthUser, id: string, reason: string, approval?: ApprovalInput) {
    const o = await this.load(u, id);
    if (o.status === 'CANCELLED') throw new BadRequestException('Pesanan sudah dibatalkan');
    const approver = await this.approval.require(u, approval, o.status === 'PAID' ? 'Membatalkan pesanan lunas' : 'Membatalkan pesanan');
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.order.updateMany({ where: { id, status: { not: 'CANCELLED' } }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason.trim() } });
      if (r.count !== 1) throw new BadRequestException('Pesanan sudah dibatalkan');
      // stok menu yang dilacak dikembalikan
      const per = new Map<string, number>();
      for (const i of o.items) per.set(i.productId, (per.get(i.productId) ?? 0) + i.qty);
      for (const [productId, qty] of per) {
        await tx.product.updateMany({ where: { id: productId, stock: { not: null } }, data: { stock: { increment: qty } } });
      }
      // poin member dikembalikan: poin yang ditukar kembali, poin yang didapat ditarik
      if (o.status === 'PAID' && o.memberId) {
        await tx.member.update({
          where: { id: o.memberId },
          data: { points: { increment: o.pointsUsed - o.pointsEarned }, totalSpent: { decrement: o.total }, visits: { decrement: 1 } },
        });
      }
      await this.audit.log(u, 'order.cancel', `Batal ${o.status === 'PAID' ? 'pesanan lunas ' : ''}${o.no} (Rp${o.total.toLocaleString('id-ID')}): ${reason.trim()}`, {
        entity: 'order', entityId: id, approver, tx,
        detail: { status: o.status, total: o.total, reason: reason.trim(), payments: o.payments.map((p) => ({ method: p.method, amount: p.amount })) },
      });
    });
    this.rt.emit(u.oid, 'orders', 'tables', 'notif', 'stock', ...(o.memberId ? (['members'] as const) : []));
    return this.get(u, id);
  }

  // ===== Dapur =====
  /** Antrean dapur hari ini: pesanan yang belum dibatalkan, yang belum selesai lebih dulu (paling lama di atas). */
  async kitchen(u: AuthUser) {
    const { start, end } = dayRange();
    const base: Prisma.OrderWhereInput = { outletId: u.oid!, status: { not: 'CANCELLED' }, createdAt: { gte: start, lt: end } };
    const [queue, ready, served, settings] = await Promise.all([
      this.prisma.order.findMany({ where: { ...base, kitchenDoneAt: null }, orderBy: { createdAt: 'asc' }, include: orderInclude, take: 100 }),
      // selesai dimasak tapi belum diantar pelayan
      this.prisma.order.findMany({ where: { ...base, kitchenDoneAt: { not: null }, servedAt: null }, orderBy: { kitchenDoneAt: 'asc' }, include: orderInclude, take: 100 }),
      this.prisma.order.findMany({ where: { ...base, servedAt: { not: null } }, orderBy: { servedAt: 'desc' }, include: orderInclude, take: 15 }),
      this.settings.getKitchen(u.tid!),
    ]);
    return { queue: queue.map(present), ready: ready.map(present), served: served.map(present), done: ready.map(present), settings };
  }

  /** step: done = selesai dimasak, undo = kembali ke antrean, served = sudah diantar, unserve = batal antar */
  async kitchenStep(u: AuthUser, id: string, step: 'done' | 'undo' | 'served' | 'unserve') {
    const o = await this.load(u, id);
    if (o.status === 'CANCELLED') throw new BadRequestException('Pesanan sudah dibatalkan');
    const now = new Date();
    const data: Prisma.OrderUpdateInput =
      step === 'done' ? { kitchenDoneAt: now } : step === 'undo' ? { kitchenDoneAt: null, servedAt: null } : step === 'served' ? { servedAt: now, kitchenDoneAt: o.kitchenDoneAt ?? now } : { servedAt: null };
    await this.prisma.order.update({ where: { id }, data });
    this.rt.emit(u.oid, 'orders');
    return this.get(u, id);
  }

  async kitchenDone(u: AuthUser, id: string, done: boolean) {
    return this.kitchenStep(u, id, done ? 'done' : 'undo');
  }

  async openBills(u: AuthUser) {
    const rows = await this.prisma.order.findMany({ where: { outletId: u.oid!, status: 'OPEN' }, orderBy: { createdAt: 'asc' }, include: orderInclude, take: 100 });
    return rows.map(present);
  }

  async list(u: AuthUser, date?: string, status?: string) {
    const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localDate();
    if (u.role !== 'OWNER' && u.role !== 'MANAGER' && day !== localDate()) throw new ForbiddenException('Kasir hanya bisa melihat pesanan hari ini');
    const { start, end } = dayRange(day);
    const where: Prisma.OrderWhereInput = { outletId: u.oid!, createdAt: { gte: start, lt: end } };
    if (status && ['OPEN', 'PAID', 'CANCELLED'].includes(status)) where.status = status as Prisma.OrderWhereInput['status'];
    const orders = await this.prisma.order.findMany({ where, orderBy: { createdAt: 'desc' }, include: orderInclude, take: 500 });
    const all = await this.prisma.order.groupBy({ by: ['status'], where: { outletId: u.oid!, createdAt: { gte: start, lt: end } }, _count: true });
    const counts = { OPEN: 0, PAID: 0, CANCELLED: 0 } as Record<string, number>;
    for (const c of all) counts[c.status] = c._count;
    return { date: day, counts, orders: orders.map(present) };
  }
}
