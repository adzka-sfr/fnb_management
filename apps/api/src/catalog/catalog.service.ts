import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { dayRange } from '../common/time';

export interface OptionInput {
  name: string;
  price: number;
}

@Injectable()
export class CatalogService {
  constructor(private prisma: PrismaService) {}

  async catalog(tenantId: string, outletId: string | null) {
    const { start, end } = dayRange();
    const [categories, products, groups, top] = await Promise.all([
      this.prisma.category.findMany({ where: { tenantId, deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.product.findMany({
        where: { tenantId, deletedAt: null, category: { deletedAt: null } },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: { modifierGroups: { orderBy: { sortOrder: 'asc' }, select: { groupId: true } } },
      }),
      this.prisma.modifierGroup.findMany({
        where: { tenantId, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: { options: { orderBy: { sortOrder: 'asc' } } },
      }),
      outletId
        ? this.prisma.orderItem.groupBy({
            by: ['productId'],
            where: { order: { outletId, status: 'PAID', createdAt: { gte: start, lt: end } } },
            _sum: { qty: true },
            orderBy: { _sum: { qty: 'desc' } },
            take: 8,
          })
        : Promise.resolve([]),
    ]);
    return {
      topToday: top.map((t) => t.productId),
      categories: categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon, sortOrder: c.sortOrder, count: products.filter((p) => p.categoryId === c.id).length })),
      products: products.map((p) => ({
        id: p.id,
        categoryId: p.categoryId,
        name: p.name,
        price: p.price,
        imageUrl: p.imageUrl,
        isSignature: p.isSignature,
        soldOut: p.soldOut,
        stock: p.stock,
        lowStockAt: p.lowStockAt,
        sortOrder: p.sortOrder,
        groupIds: p.modifierGroups.map((g) => g.groupId),
      })),
      modifierGroups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        multi: g.multi,
        sortOrder: g.sortOrder,
        options: g.options.map((o) => ({ id: o.id, name: o.name, price: o.price })),
        usedBy: products.filter((p) => p.modifierGroups.some((m) => m.groupId === g.id)).length,
      })),
    };
  }

  private async category(tenantId: string, id: string) {
    const c = await this.prisma.category.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!c) throw new NotFoundException('Kategori tidak ditemukan');
    return c;
  }
  private async product(tenantId: string, id: string) {
    const p = await this.prisma.product.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!p) throw new NotFoundException('Menu tidak ditemukan');
    return p;
  }
  private async group(tenantId: string, id: string) {
    const g = await this.prisma.modifierGroup.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!g) throw new NotFoundException('Grup opsi tidak ditemukan');
    return g;
  }

  async createCategory(tenantId: string, data: { name: string; icon?: string }) {
    const max = await this.prisma.category.aggregate({ where: { tenantId, deletedAt: null }, _max: { sortOrder: true } });
    return this.prisma.category.create({ data: { tenantId, name: data.name.trim(), icon: data.icon ?? 'cup', sortOrder: (max._max.sortOrder ?? 0) + 1 } });
  }
  async updateCategory(tenantId: string, id: string, data: { name?: string; icon?: string }) {
    await this.category(tenantId, id);
    return this.prisma.category.update({ where: { id }, data: { name: data.name?.trim(), icon: data.icon } });
  }
  async deleteCategory(tenantId: string, id: string) {
    await this.category(tenantId, id);
    const n = await this.prisma.product.count({ where: { categoryId: id, deletedAt: null } });
    if (n > 0) throw new BadRequestException(`Kategori masih berisi ${n} menu. Pindahkan atau hapus menunya dulu.`);
    await this.prisma.category.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  }
  async reorderCategories(tenantId: string, ids: string[]) {
    const owned = await this.prisma.category.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true } });
    const ok = new Set(owned.map((c) => c.id));
    await this.prisma.$transaction(ids.filter((id) => ok.has(id)).map((id, i) => this.prisma.category.update({ where: { id }, data: { sortOrder: i + 1 } })));
    return { ok: true };
  }

  async createProduct(tenantId: string, data: { categoryId: string; name: string; price: number; isSignature?: boolean; soldOut?: boolean; stock?: number | null; lowStockAt?: number | null }) {
    await this.category(tenantId, data.categoryId);
    const max = await this.prisma.product.aggregate({ where: { tenantId, categoryId: data.categoryId }, _max: { sortOrder: true } });
    return this.prisma.product.create({
      data: { tenantId, categoryId: data.categoryId, name: data.name.trim(), price: data.price, isSignature: !!data.isSignature, soldOut: !!data.soldOut, stock: data.stock ?? null, lowStockAt: data.lowStockAt ?? null, sortOrder: (max._max.sortOrder ?? 0) + 1 },
    });
  }
  async updateProduct(tenantId: string, id: string, data: { categoryId?: string; name?: string; price?: number; isSignature?: boolean; soldOut?: boolean; stock?: number | null; lowStockAt?: number | null }) {
    await this.product(tenantId, id);
    if (data.categoryId) await this.category(tenantId, data.categoryId);
    return this.prisma.product.update({ where: { id }, data: { ...data, name: data.name?.trim() } });
  }
  async bulkUpdate(tenantId: string, data: { ids: string[]; isSignature?: boolean; soldOut?: boolean; categoryId?: string }) {
    if (data.categoryId) await this.category(tenantId, data.categoryId);
    const patch: { isSignature?: boolean; soldOut?: boolean; categoryId?: string } = {};
    if (data.isSignature !== undefined) patch.isSignature = data.isSignature;
    if (data.soldOut !== undefined) patch.soldOut = data.soldOut;
    if (data.categoryId) patch.categoryId = data.categoryId;
    if (!Object.keys(patch).length) throw new BadRequestException('Tidak ada perubahan');
    const res = await this.prisma.product.updateMany({ where: { tenantId, deletedAt: null, id: { in: data.ids } }, data: patch });
    return { ok: true, count: res.count };
  }
  async setStock(tenantId: string, items: { id: string; stock?: number | null; delta?: number; lowStockAt?: number | null }[]) {
    const ids = items.map((i) => i.id);
    const owned = new Set((await this.prisma.product.findMany({ where: { tenantId, deletedAt: null, id: { in: ids } }, select: { id: true } })).map((p) => p.id));
    const ops = items.filter((i) => owned.has(i.id)).map((i) => {
      if (i.stock === undefined && i.delta === undefined) {
        return this.prisma.product.update({ where: { id: i.id }, data: { lowStockAt: i.lowStockAt ?? null } });
      }
      if (i.delta !== undefined && i.stock === undefined) {
        // tambah/kurangi; stok tidak pernah di bawah 0
        return this.prisma.$executeRaw`UPDATE Product SET stock = GREATEST(0, COALESCE(stock, 0) + ${i.delta}) WHERE id = ${i.id}`;
      }
      return this.prisma.product.update({ where: { id: i.id }, data: { stock: i.stock ?? null, ...(i.lowStockAt !== undefined ? { lowStockAt: i.lowStockAt } : {}) } });
    });
    await this.prisma.$transaction(ops);
    const rows = await this.prisma.product.findMany({ where: { id: { in: [...owned] } }, select: { id: true, stock: true, lowStockAt: true } });
    return { ok: true, items: rows };
  }
  async setGroupProducts(tenantId: string, groupId: string, productIds: string[]) {
    await this.group(tenantId, groupId);
    const products = await this.prisma.product.findMany({ where: { tenantId, deletedAt: null, id: { in: productIds } }, select: { id: true } });
    const keep = products.map((p) => p.id);
    const existing = await this.prisma.productModifierGroup.findMany({ where: { groupId }, select: { productId: true } });
    const has = new Set(existing.map((e) => e.productId));
    const add = keep.filter((id) => !has.has(id));
    await this.prisma.$transaction([
      this.prisma.productModifierGroup.deleteMany({ where: { groupId, productId: { notIn: keep } } }),
      this.prisma.productModifierGroup.createMany({ data: add.map((productId) => ({ productId, groupId, sortOrder: 99 })) }),
    ]);
    return { ok: true, count: keep.length };
  }
  async setImage(tenantId: string, id: string, imageUrl: string | null) {
    await this.product(tenantId, id);
    return this.prisma.product.update({ where: { id }, data: { imageUrl } });
  }
  async deleteProduct(tenantId: string, id: string) {
    await this.product(tenantId, id);
    await this.prisma.product.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  }
  async setProductGroups(tenantId: string, id: string, groupIds: string[]) {
    await this.product(tenantId, id);
    const groups = await this.prisma.modifierGroup.findMany({ where: { tenantId, deletedAt: null, id: { in: groupIds } }, orderBy: { sortOrder: 'asc' } });
    await this.prisma.$transaction([
      this.prisma.productModifierGroup.deleteMany({ where: { productId: id } }),
      this.prisma.productModifierGroup.createMany({ data: groups.map((g, i) => ({ productId: id, groupId: g.id, sortOrder: i })) }),
    ]);
    return { ok: true, groupIds: groups.map((g) => g.id) };
  }

  private checkOptions(options: OptionInput[]) {
    if (!options.length) throw new BadRequestException('Grup opsi butuh minimal satu pilihan');
  }
  async createGroup(tenantId: string, data: { name: string; multi: boolean; options: OptionInput[] }) {
    this.checkOptions(data.options);
    const max = await this.prisma.modifierGroup.aggregate({ where: { tenantId }, _max: { sortOrder: true } });
    return this.prisma.modifierGroup.create({
      data: {
        tenantId,
        name: data.name.trim(),
        multi: data.multi,
        sortOrder: (max._max.sortOrder ?? 0) + 1,
        options: { create: data.options.map((o, i) => ({ name: o.name.trim(), price: o.price, sortOrder: i })) },
      },
      include: { options: true },
    });
  }
  async updateGroup(tenantId: string, id: string, data: { name: string; multi: boolean; options: OptionInput[] }) {
    await this.group(tenantId, id);
    this.checkOptions(data.options);
    // opsi lama diganti; pesanan lama aman karena menyimpan salinan nama dan harga opsi
    await this.prisma.$transaction([
      this.prisma.modifier.deleteMany({ where: { groupId: id } }),
      this.prisma.modifierGroup.update({
        where: { id },
        data: { name: data.name.trim(), multi: data.multi, options: { create: data.options.map((o, i) => ({ name: o.name.trim(), price: o.price, sortOrder: i })) } },
      }),
    ]);
    return { ok: true };
  }
  async deleteGroup(tenantId: string, id: string) {
    await this.group(tenantId, id);
    await this.prisma.$transaction([
      this.prisma.productModifierGroup.deleteMany({ where: { groupId: id } }),
      this.prisma.modifierGroup.update({ where: { id }, data: { deletedAt: new Date() } }),
    ]);
    return { ok: true };
  }
}
