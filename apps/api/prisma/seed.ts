/**
 * Data contoh Tahap 1: satu usaha "Kopi Senja" dengan outlet Dago, menu cafe, opsi menu,
 * akun pemilik + 2 kasir, paket yang menyalakan semua fitur Tahap 1, dan beberapa transaksi hari ini.
 * Jalankan: npm run db:seed (aman diulang; data yang sudah ada tidak digandakan).
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '../src/generated/prisma/client';
import { createAdapter } from '../src/prisma/prisma.service';
import { FEATURES } from '../src/common/nav';
import { calcTotals } from '../src/common/pricing';
import { addDays, dayRange, localDate } from '../src/common/time';

const prisma = new PrismaClient({ adapter: createAdapter() });

const CATS: [string, string, string][] = [
  ['kopi', 'Kopi', 'cup'], ['nonkopi', 'Non-kopi', 'glass'], ['teh', 'Teh', 'leaf'], ['jus', 'Jus & smoothie', 'juice'],
  ['nasi', 'Nasi', 'bowl'], ['mie', 'Mie', 'noodle'], ['camilan', 'Camilan', 'fries'], ['roti', 'Roti & pastry', 'bread'],
  ['dessert', 'Dessert', 'cake'], ['paket', 'Paket hemat', 'gift'], ['tambahan', 'Tambahan', 'plus'], ['botol', 'Kopi botolan', 'bottle'],
];
const MENU: { k: string; cat: string; name: string; price: number; fav?: boolean; soldOut?: boolean; stock?: number }[] = [
  { k: 'k1', cat: 'kopi', name: 'Espresso', price: 18000 },
  { k: 'k2', cat: 'kopi', name: 'Americano', price: 22000 },
  { k: 'k3', cat: 'kopi', name: 'Kopi Susu Gula Aren', price: 25000, fav: true },
  { k: 'k4', cat: 'kopi', name: 'Cappuccino', price: 28000, fav: true },
  { k: 'k5', cat: 'kopi', name: 'Caffe Latte', price: 28000 },
  { k: 'k6', cat: 'kopi', name: 'V60 Single Origin', price: 32000 },
  { k: 'n1', cat: 'nonkopi', name: 'Matcha Latte', price: 30000, fav: true },
  { k: 'n2', cat: 'nonkopi', name: 'Coklat Panas', price: 26000 },
  { k: 'n5', cat: 'nonkopi', name: 'Red Velvet Latte', price: 28000 },
  { k: 'n3', cat: 'teh', name: 'Teh Tarik', price: 20000 },
  { k: 'n4', cat: 'teh', name: 'Lemon Tea', price: 18000 },
  { k: 't1', cat: 'teh', name: 'Teh Melati', price: 15000 },
  { k: 't2', cat: 'teh', name: 'Thai Tea', price: 22000 },
  { k: 'j1', cat: 'jus', name: 'Jus Alpukat', price: 25000 },
  { k: 'j2', cat: 'jus', name: 'Mango Smoothie', price: 28000 },
  { k: 'j3', cat: 'jus', name: 'Jus Jeruk', price: 20000 },
  { k: 'm1', cat: 'nasi', name: 'Nasi Goreng Kampung', price: 35000, fav: true },
  { k: 'm3', cat: 'nasi', name: 'Chicken Katsu Rice', price: 38000 },
  { k: 'm5', cat: 'nasi', name: 'Nasi Ayam Sambal Matah', price: 34000 },
  { k: 'm2', cat: 'mie', name: 'Mie Goreng Jawa', price: 32000 },
  { k: 'm6', cat: 'mie', name: 'Mie Kuah Pedas', price: 30000 },
  { k: 'c1', cat: 'camilan', name: 'Kentang Goreng', price: 22000, fav: true },
  { k: 'c2', cat: 'camilan', name: 'Pisang Goreng Madu', price: 20000 },
  { k: 'c4', cat: 'camilan', name: 'Cireng Rujak', price: 18000 },
  { k: 'c5', cat: 'camilan', name: 'Tahu Cabai Garam', price: 20000 },
  { k: 'm4', cat: 'roti', name: 'Roti Bakar Coklat Keju', price: 24000, stock: 12 },
  { k: 'c3', cat: 'roti', name: 'Croissant Butter', price: 25000, soldOut: true, stock: 0 },
  { k: 'r1', cat: 'roti', name: 'Banana Bread', price: 22000, stock: 6 },
  { k: 'd1', cat: 'dessert', name: 'Affogato', price: 30000 },
  { k: 'd2', cat: 'dessert', name: 'Puding Coklat', price: 18000, stock: 8 },
  { k: 'd3', cat: 'dessert', name: 'Es Krim Vanila', price: 15000 },
  { k: 'p1', cat: 'paket', name: 'Paket Sarapan', price: 35000, fav: true, stock: 20 },
  { k: 'p2', cat: 'paket', name: 'Paket Makan Siang', price: 45000 },
  { k: 'a1', cat: 'tambahan', name: 'Nasi Putih', price: 6000 },
  { k: 'a2', cat: 'tambahan', name: 'Telur Ceplok', price: 5000 },
  { k: 'a3', cat: 'tambahan', name: 'Kerupuk', price: 3000 },
  { k: 'b1', cat: 'botol', name: 'Kopi Susu 1 Liter', price: 85000, stock: 4 },
  { k: 'b2', cat: 'botol', name: 'Cold Brew Botol', price: 35000, stock: 15 },
];
/** Foto bawaan menu contoh: ilustrasi di apps/web/public/menu (dibuat oleh scripts/gen-menu-art.mjs). */
const menuImage = (name: string) => `/menu/${name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.svg`;

const GROUPS: { k: string; name: string; multi: boolean; opts: [string, number][] }[] = [
  { k: 'size', name: 'Ukuran', multi: false, opts: [['Regular', 0], ['Large', 6000]] },
  { k: 'sugar', name: 'Gula', multi: false, opts: [['Normal', 0], ['Less sugar', 0], ['No sugar', 0]] },
  { k: 'ice', name: 'Es', multi: false, opts: [['Normal', 0], ['Less ice', 0], ['Tanpa es (panas)', 0]] },
  { k: 'extra', name: 'Tambahan', multi: true, opts: [['Extra shot', 5000], ['Oat milk', 8000], ['Sirup vanila', 4000]] },
  { k: 'spicy', name: 'Level pedas', multi: false, opts: [['Tidak pedas', 0], ['Sedang', 0], ['Pedas', 0]] },
  { k: 'topping', name: 'Topping', multi: true, opts: [['Telur mata sapi', 5000], ['Kerupuk', 3000]] },
];
const ASSIGN: Record<string, string[]> = {
  k3: ['size', 'sugar', 'ice', 'extra'], k4: ['size', 'sugar', 'ice', 'extra'], k5: ['size', 'sugar', 'ice', 'extra'],
  n1: ['size', 'sugar', 'ice'], m1: ['spicy', 'topping'], m2: ['spicy', 'topping'],
};
// [jam, jenis, item (kode, qty)] untuk transaksi contoh hari ini
const SAMPLE_TX: [string, 'DINE_IN' | 'TAKE_AWAY', [string, number][]][] = [
  ['07:42', 'TAKE_AWAY', [['k2', 2]]], ['08:05', 'DINE_IN', [['k6', 1], ['m4', 1]]], ['08:31', 'TAKE_AWAY', [['k2', 1], ['c2', 1]]],
  ['09:10', 'DINE_IN', [['k1', 1], ['m3', 1], ['n3', 1]]], ['09:48', 'DINE_IN', [['t2', 2], ['c1', 1]]], ['10:22', 'TAKE_AWAY', [['n4', 3]]],
  ['11:05', 'DINE_IN', [['m3', 2], ['n4', 2]]], ['12:14', 'DINE_IN', [['m5', 2], ['m6', 1], ['n3', 3]]], ['12:40', 'TAKE_AWAY', [['k1', 1], ['j3', 1]]],
  ['13:26', 'DINE_IN', [['j1', 2], ['c4', 1]]],
];

async function main() {
  // 1. Katalog fitur dan paket
  for (const f of FEATURES) {
    await prisma.feature.upsert({
      where: { code: f.code },
      create: { code: f.code, name: f.name, stage: f.stage, core: !!f.core, description: f.description },
      update: { name: f.name, stage: f.stage, core: !!f.core, description: f.description },
    });
  }
  // paket contoh berisi fitur Tahap 1 sampai 3 yang sudah dibangun
  const stage1 = FEATURES.filter((f) => f.stage <= 3).map((f) => f.code);
  const plan = await prisma.plan.upsert({ where: { code: 'starter' }, create: { code: 'starter', name: 'Starter', priceMonth: 0 }, update: {} });
  for (const code of stage1) {
    await prisma.planFeature.upsert({ where: { planId_featureCode: { planId: plan.id, featureCode: code } }, create: { planId: plan.id, featureCode: code }, update: {} });
  }

  // 2. Super admin (penyedia platform)
  const adminEmail = 'admin@platform.test';
  if (!(await prisma.user.findUnique({ where: { email: adminEmail } }))) {
    await prisma.user.create({ data: { name: 'Super Admin', email: adminEmail, passwordHash: await bcrypt.hash('admin12345', 10), role: 'SUPER_ADMIN' } });
  }

  // 3. Usaha contoh
  const existing = await prisma.tenant.findUnique({ where: { slug: 'kopi-senja' } });
  if (existing) {
    await upgradeExisting(existing.id);
    console.log('Data contoh Kopi Senja sudah ada, hanya dilengkapi (akun dapur/manajer/pelayan/gudang, stok, meja, bahan baku contoh).');
    return;
  }
  const tenant = await prisma.tenant.create({ data: { name: 'Kopi Senja', slug: 'kopi-senja', planId: plan.id } });
  const outlet = await prisma.outlet.create({
    data: { tenantId: tenant.id, code: 'KS', name: 'Kopi Senja Dago', address: 'Jl. Ir. H. Juanda No. 88, Bandung', phone: '0812-0000-0000', taxRate: 10, receiptFooter: 'Terima kasih, sampai jumpa lagi!' },
  });
  await seedTables(outlet.id);
  const pin = (p: string) => bcrypt.hash(p, 10);
  await prisma.user.create({
    // pemilik masuk dengan email + kata sandi saja (tanpa PIN)
    data: { tenantId: tenant.id, name: 'Maya Sari', email: 'pemilik@kopisenja.test', passwordHash: await bcrypt.hash('pemilik123', 10), role: 'OWNER' },
  });
  const rina = await prisma.user.create({ data: { tenantId: tenant.id, outletId: outlet.id, name: 'Rina Putri', pinHash: await pin('1234'), role: 'CASHIER' } });
  const dimas = await prisma.user.create({ data: { tenantId: tenant.id, outletId: outlet.id, name: 'Dimas Arya', pinHash: await pin('5678'), role: 'CASHIER' } });
  await prisma.user.create({ data: { tenantId: tenant.id, outletId: outlet.id, name: 'Bayu Dapur', pinHash: await pin('2468'), role: 'KITCHEN' } });
  await seedStage2Staff(tenant.id, outlet.id);
  await seedIngredients(outlet.id, tenant.id);
  await seedMembers(tenant.id);

  const catId: Record<string, string> = {};
  for (const [i, [k, name, icon]] of CATS.entries()) {
    catId[k] = (await prisma.category.create({ data: { tenantId: tenant.id, name, icon, sortOrder: i + 1 } })).id;
  }
  const prod: Record<string, { id: string; name: string; price: number }> = {};
  for (const [i, m] of MENU.entries()) {
    const p = await prisma.product.create({
      data: { tenantId: tenant.id, categoryId: catId[m.cat], name: m.name, price: m.price, imageUrl: menuImage(m.name), isSignature: !!m.fav, soldOut: !!m.soldOut, stock: m.stock ?? null, sortOrder: i + 1 },
    });
    prod[m.k] = p;
  }
  const grp: Record<string, string> = {};
  for (const [i, g] of GROUPS.entries()) {
    grp[g.k] = (
      await prisma.modifierGroup.create({
        data: { tenantId: tenant.id, name: g.name, multi: g.multi, sortOrder: i + 1, options: { create: g.opts.map(([name, price], j) => ({ name, price, sortOrder: j })) } },
      })
    ).id;
  }
  for (const [k, gs] of Object.entries(ASSIGN)) {
    await prisma.productModifierGroup.createMany({ data: gs.map((g, i) => ({ productId: prod[k].id, groupId: grp[g], sortOrder: i })) });
  }

  // 4. Transaksi contoh: kemarin (untuk perbandingan) dan hari ini, termasuk pesanan belum dibayar dan dibatalkan
  type Line = [string, number, [string, string][]?, string?]; // kode menu, qty, opsi [grup, pilihan], catatan
  const optPrice = (g: string, o: string) => GROUPS.find((x) => x.name === g)?.opts.find(([n]) => n === o)?.[1] ?? 0;
  const counter: Record<string, number> = {};
  const makeOrder = async (date: string, at: Date, type: 'DINE_IN' | 'TAKE_AWAY', items: Line[], status: 'PAID' | 'OPEN' | 'CANCELLED', cashierId: string, table?: string) => {
    const lines = items.map(([k, qty, mods = [], note]) => {
      const unitPrice = prod[k].price + mods.reduce((sum, [g, o]) => sum + optPrice(g, o), 0);
      return {
        productId: prod[k].id, name: prod[k].name, basePrice: prod[k].price, unitPrice, qty, total: unitPrice * qty, note: note ?? null,
        modifiers: { create: mods.map(([groupName, name]) => ({ groupName, name, price: optPrice(groupName, name) })) },
      };
    });
    const t = calcTotals(lines, outlet.taxRate);
    const received = Math.ceil(t.total / 10000) * 10000;
    counter[date] = (counter[date] ?? 0) + 1;
    await prisma.order.create({
      data: {
        tenantId: tenant.id, outletId: outlet.id, no: `KS-${date.replace(/-/g, '')}-${String(counter[date]).padStart(4, '0')}`,
        type, tableNo: type === 'DINE_IN' ? (table ?? '1') : null, status, taxRate: outlet.taxRate, ...t, cashierId, createdAt: at,
        paidAt: status === 'PAID' ? at : null,
        cancelledAt: status === 'CANCELLED' ? new Date(at.getTime() + 3 * 60000) : null,
        cancelReason: status === 'CANCELLED' ? 'Pelanggan batal pesan' : null,
        items: { create: lines },
        payments:
          status === 'PAID'
            ? { create: counter[date] % 3 === 0 ? { method: counter[date] % 2 ? 'QRIS' : 'DEBIT', amount: t.total, received: t.total, change: 0, createdAt: at } : { method: 'CASH', amount: t.total, received, change: received - t.total, createdAt: at } }
            : undefined,
      },
    });
  };
  const toLines = (items: [string, number][]): Line[] => items.map(([k, q]) => [k, q]);
  const at = (date: string, hm: string) => {
    const [h, m] = hm.split(':').map(Number);
    return new Date(dayRange(date).start.getTime() + (h * 60 + m) * 60000);
  };

  // Kemarin: semua transaksi contoh + satu yang dibatalkan
  const yesterday = addDays(localDate(), -1);
  for (const [i, [hm, type, items]] of SAMPLE_TX.entries()) {
    await makeOrder(yesterday, at(yesterday, hm), type, toLines(items), 'PAID', i % 2 ? dimas.id : rina.id, String((i % 9) + 1));
  }
  await makeOrder(yesterday, at(yesterday, '14:02'), 'TAKE_AWAY', [['k3', 1]], 'CANCELLED', rina.id);

  // Hari ini: transaksi yang jamnya sudah lewat. Kalau seed dijalankan pagi sekali, tetap buat 4 transaksi
  // beberapa menit sebelum sekarang supaya ringkasan hari ini tidak kosong.
  const today = localDate();
  const now = Date.now();
  let todayTx = SAMPLE_TX.map(([hm, type, items], i) => ({ when: at(today, hm), type, items, i })).filter((x) => x.when.getTime() <= now);
  if (todayTx.length < 4) {
    todayTx = SAMPLE_TX.slice(0, 4).map(([, type, items], i) => ({ when: new Date(now - (4 - i) * 12 * 60000), type, items, i }));
  }
  for (const { when, type, items, i } of todayTx) {
    await makeOrder(today, when, type, toLines(items), 'PAID', i < 6 ? rina.id : dimas.id, String((i % 9) + 1));
  }
  // Satu transaksi lunas dengan opsi, satu dibatalkan, dan dua pesanan belum dibayar (untuk tes "bayar nanti")
  const recent = (min: number) => new Date(now - min * 60000);
  await makeOrder(today, recent(9), 'DINE_IN', [['k3', 2, [['Ukuran', 'Large'], ['Gula', 'Less sugar'], ['Tambahan', 'Extra shot']]], ['m1', 1, [['Level pedas', 'Pedas'], ['Topping', 'Telur mata sapi']]]], 'PAID', rina.id, '4');
  await makeOrder(today, recent(7), 'TAKE_AWAY', [['k2', 1]], 'CANCELLED', rina.id);
  await makeOrder(today, recent(5), 'DINE_IN', [['k4', 2, [['Ukuran', 'Regular'], ['Es', 'Tanpa es (panas)']]], ['c1', 1, [], 'Saus dipisah']], 'OPEN', rina.id, '7');
  await makeOrder(today, recent(2), 'TAKE_AWAY', [['n1', 1, [['Ukuran', 'Large'], ['Gula', 'No sugar']]]], 'OPEN', dimas.id);

  console.log(`Data contoh dibuat: outlet ${outlet.name}, ${MENU.length} menu, ${counter[today]} pesanan hari ini (2 belum dibayar), ${counter[yesterday]} kemarin.`);
}

/** Data contoh lama (sebelum catatan uji Tahap 1): tambah akun dapur, hapus PIN pemilik, isi stok contoh. Aman diulang. */
/** Meja contoh: 1-6 Indoor, 7-10 Teras. Dilewati kalau outlet sudah punya meja. */
async function seedTables(outletId: string) {
  if (await prisma.diningTable.count({ where: { outletId } })) return;
  await prisma.diningTable.createMany({
    data: Array.from({ length: 10 }, (_, i) => ({ outletId, name: String(i + 1), area: i < 6 ? 'Indoor' : 'Teras', seats: i < 6 ? 4 : 2, sortOrder: i + 1 })),
  });
}

/** Bahan baku contoh. Dilewati kalau outlet sudah punya bahan. */
async function seedIngredients(outletId: string, tenantId: string) {
  if (await prisma.ingredient.count({ where: { outletId } })) return;
  const owner = await prisma.user.findFirst({ where: { tenantId, role: 'OWNER' } });
  const list: [string, string, number, number][] = [
    ['Gas LPG 3 kg', 'tabung', 3, 1],
    ['Beras', 'kg', 20, 5],
    ['Es batu', 'kg', 8, 5],
    ['Gula pasir', 'kg', 4, 2],
    ['Biji kopi', 'kg', 1.5, 1],
    ['Susu UHT', 'liter', 12, 4],
    ['Minyak goreng', 'liter', 2, 3],
  ];
  for (const [name, unit, stock, low] of list) {
    await prisma.ingredient.create({
      data: {
        outletId,
        name,
        unit,
        stock,
        lowStockAt: low,
        moves: owner ? { create: { type: 'ADJUST', qty: stock, stockAfter: stock, note: 'Stok awal (data contoh)', userId: owner.id, userName: owner.name } } : undefined,
      },
    });
  }
}

/** Akun contoh Tahap 2: manajer (menyetujui void/diskon), pelayan, gudang. */
async function seedStage2Staff(tenantId: string, outletId: string) {
  const people: [string, string, 'MANAGER' | 'WAITER' | 'WAREHOUSE'][] = [
    ['Sari Manajer', '9999', 'MANAGER'],
    ['Joko Pelayan', '1111', 'WAITER'],
    ['Wawan Gudang', '3333', 'WAREHOUSE'],
  ];
  for (const [name, p, role] of people) {
    if (await prisma.user.findFirst({ where: { tenantId, role } })) continue;
    await prisma.user.create({ data: { tenantId, outletId, name, pinHash: await bcrypt.hash(p, 10), role } });
  }
}

/** Member contoh (hanya bila belum ada member sama sekali). */
async function seedMembers(tenantId: string) {
  if (await prisma.member.count({ where: { tenantId } })) return;
  const rows: [string, string, number, number, number][] = [
    ['Andi Pratama', '081234567801', 125, 1_350_000, 14],
    ['Bunga Lestari', '081234567802', 48, 520_000, 6],
    ['Citra Maharani', '081234567803', 9, 98_000, 1],
  ];
  for (const [name, phone, points, totalSpent, visits] of rows) {
    await prisma.member.create({ data: { tenantId, name, phone, points, totalSpent, visits, lastVisit: new Date(Date.now() - visits * 86_400_000) } });
  }
}

async function upgradeExisting(tenantId: string) {
  await seedMembers(tenantId);
  const outlet = await prisma.outlet.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' } });
  if (outlet) await seedTables(outlet.id);
  if (outlet) await seedIngredients(outlet.id, tenantId);
  if (!(await prisma.user.findFirst({ where: { tenantId, role: 'KITCHEN' } }))) {
    await prisma.user.create({ data: { tenantId, outletId: outlet?.id, name: 'Bayu Dapur', pinHash: await bcrypt.hash('2468', 10), role: 'KITCHEN' } });
  }
  await prisma.user.updateMany({ where: { tenantId, role: 'OWNER' }, data: { pinHash: null } });
  if (outlet) await seedStage2Staff(tenantId, outlet.id);
  // Lengkapi foto menu contoh yang masih kosong (foto yang sudah diunggah pemilik tidak disentuh).
  let filled = 0;
  for (const m of MENU) {
    filled += (await prisma.product.updateMany({ where: { tenantId, name: m.name, imageUrl: null, deletedAt: null }, data: { imageUrl: menuImage(m.name) } })).count;
  }
  if (filled) console.log(`Foto contoh dipasang untuk ${filled} menu yang belum punya foto.`);
  if (!(await prisma.product.count({ where: { tenantId, stock: { not: null } } }))) {
    for (const m of MENU.filter((x) => x.stock !== undefined)) {
      await prisma.product.updateMany({ where: { tenantId, name: m.name, deletedAt: null }, data: { stock: m.stock } });
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
