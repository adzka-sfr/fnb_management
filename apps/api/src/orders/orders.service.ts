import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SettingsService } from '../settings/settings.service';
import { calcTotals } from '../common/pricing';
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
  payment?: { received: number };
}

const orderInclude = {
  items: { include: { modifiers: true } },
  payments: true,
  cashier: { select: { name: true } },
  outlet: { select: { name: true, address: true, phone: true, receiptFooter: true, code: true } },
} satisfies Prisma.OrderInclude;

type OrderFull = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

function present(o: OrderFull) {
  const pay = o.payments[0];
  return {
    id: o.id,
    no: o.no,
    type: o.type,
    tableNo: o.tableNo,
    status: o.status,
    subtotal: o.subtotal,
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
    payment: pay ? { method: pay.method, received: pay.received, change: pay.change } : null,
    itemCount: o.items.reduce((a, i) => a + i.qty, 0),
    items: o.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      name: i.name,
      qty: i.qty,
      basePrice: i.basePrice,
      unitPrice: i.unitPrice,
      total: i.total,
      note: i.note,
      modifiers: i.modifiers.map((m) => ({ groupName: m.groupName, name: m.name, price: m.price })),
    })),
  };
}

@Injectable()
export class OrdersService {
  constructor(private prisma: PrismaService, private rt: RealtimeGateway, private settings: SettingsService) {}

  /** Hitung ulang semua harga di server dari data menu; harga dari perangkat tidak dipercaya. */
  private async buildItems(tenantId: string, items: ItemInput[]) {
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
    const totals = calcTotals(lines, outlet.taxRate);
    if (input.payment && input.payment.received < totals.total) throw new BadRequestException('Uang diterima kurang dari total');

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const order = await this.prisma.$transaction(async (tx) => {
          const no = await this.nextNo(tx, outlet.id, outlet.code);
          const paid = !!input.payment;
          await this.takeStock(tx, lines);
          return tx.order.create({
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
              cashierId: u.sub,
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
              payments: paid
                ? { create: { method: 'CASH', amount: totals.total, received: input.payment!.received, change: input.payment!.received - totals.total } }
                : undefined,
            },
            include: orderInclude,
          });
        });
        this.rt.emit(outlet.id, 'orders', 'tables', 'notif', ...(lines.some((l) => l.tracked) ? (['stock'] as const) : []));
        return present(order);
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

  async pay(u: AuthUser, id: string, received: number) {
    const o = await this.load(u, id);
    if (o.status !== 'OPEN') throw new BadRequestException('Pesanan ini sudah lunas atau dibatalkan');
    if (received < o.total) throw new BadRequestException('Uang diterima kurang dari total');
    const res = await this.prisma.order.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'PAID', paidAt: new Date() } });
    if (res.count) this.rt.emit(u.oid, 'orders', 'tables', 'notif');
    if (res.count === 0) throw new BadRequestException('Pesanan ini baru saja diproses di perangkat lain');
    await this.prisma.payment.create({ data: { orderId: id, method: 'CASH', amount: o.total, received, change: received - o.total } });
    return this.get(u, id);
  }

  async cancel(u: AuthUser, id: string, reason: string) {
    const o = await this.load(u, id);
    if (o.status === 'CANCELLED') throw new BadRequestException('Pesanan sudah dibatalkan');
    if (o.status === 'PAID' && u.role !== 'OWNER') throw new ForbiddenException('Pesanan lunas hanya bisa dibatalkan pemilik');
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.order.updateMany({ where: { id, status: { not: 'CANCELLED' } }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason.trim() } });
      if (r.count !== 1) throw new BadRequestException('Pesanan sudah dibatalkan');
      // stok menu yang dilacak dikembalikan
      const per = new Map<string, number>();
      for (const i of o.items) per.set(i.productId, (per.get(i.productId) ?? 0) + i.qty);
      for (const [productId, qty] of per) {
        await tx.product.updateMany({ where: { id: productId, stock: { not: null } }, data: { stock: { increment: qty } } });
      }
    });
    this.rt.emit(u.oid, 'orders', 'tables', 'notif', 'stock');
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

  async list(u: AuthUser, date?: string, status?: string) {
    const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localDate();
    if (u.role !== 'OWNER' && day !== localDate()) throw new ForbiddenException('Kasir hanya bisa melihat pesanan hari ini');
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
