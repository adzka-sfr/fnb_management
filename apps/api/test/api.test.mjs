// Uji API end-to-end. Butuh database yang sudah dimigrasi + data contoh (npm run db:reset).
// Jalankan: npm test (dari folder apps/api atau root).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
require('dotenv/config');
const { PrismaClient } = require(join(root, 'dist/generated/prisma/client.js'));
const { createAdapter } = require(join(root, 'dist/prisma/prisma.service.js'));
const prisma = new PrismaClient({ adapter: createAdapter() });

const PORT = 3100 + Math.floor(Math.random() * 500);
const B = `http://127.0.0.1:${PORT}/api`;
let server;

async function call(path, { token, device, body, method } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (device) headers['x-device-token'] = device;
  if (body) headers['content-type'] = 'application/json';
  const res = await fetch(B + path, { method: method ?? (body ? 'POST' : 'GET'), headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

let owner, device, kasir, outletId, staff;
const startedAt = new Date();

before(async () => {
  server = spawn(process.execPath, ['dist/main.js'], { cwd: root, env: { ...process.env, PORT: String(PORT), WEB_DIST: '/nonexistent' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(B + '/health')).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  const r = await call('/auth/login', { body: { email: 'pemilik@kopisenja.test', password: 'pemilik123' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  owner = r.data.token;
  device = r.data.deviceToken;
  const d = await call('/auth/device', { device });
  outletId = d.data.outlet.id;
  staff = d.data.staff;
  const rina = staff.find((s) => s.name.startsWith('Rina'));
  await prisma.user.update({ where: { id: rina.id }, data: { failedPinCount: 0, pinLockedUntil: null } });
  const p = await call('/auth/pin', { device, body: { userId: rina.id, pin: '1234' } });
  assert.equal(p.status, 200);
  kasir = p.data.token;
});

after(async () => {
  await prisma.outletFeature.deleteMany({ where: { outletId } });
  // perangkat yang dibuat selama tes tidak perlu tampil di halaman Perangkat
  await prisma.device.deleteMany({ where: { createdAt: { gte: startedAt } } });
  await prisma.$disconnect();
  server?.kill();
});

test('login salah ditolak, PIN tanpa token perangkat ditolak', async () => {
  assert.equal((await call('/auth/login', { body: { email: 'pemilik@kopisenja.test', password: 'salah' } })).status, 401);
  const rina = staff.find((s) => s.name.startsWith('Rina'));
  assert.equal((await call('/auth/pin', { body: { userId: rina.id, pin: '1234' } })).status, 401);
});

test('PIN salah 5 kali mengunci akun sementara', async () => {
  const dimas = staff.find((s) => s.name.startsWith('Dimas'));
  for (let i = 0; i < 5; i++) assert.equal((await call('/auth/pin', { device, body: { userId: dimas.id, pin: '0001' } })).status, 401);
  const locked = await call('/auth/pin', { device, body: { userId: dimas.id, pin: '5678' } });
  assert.equal(locked.status, 403);
  await prisma.user.update({ where: { id: dimas.id }, data: { failedPinCount: 0, pinLockedUntil: null } });
});

test('kasir hanya melihat menu yang diizinkan dan tidak bisa kelola menu', async () => {
  const me = await call('/auth/me', { token: kasir });
  assert.deepEqual(me.data.nav.map((n) => n.id), ['pos', 'orders', 'shift', 'inventory', 'summary']);
  assert.equal((await call('/catalog/categories', { token: kasir, body: { name: 'X' } })).status, 403);
  assert.equal((await call('/settings/theme', { token: kasir, method: 'PUT', body: { mode: 'dark', accent: '#000000', font: 'inter' } })).status, 403);
});

test('pemilik mematikan akses Ringkasan untuk kasir', async () => {
  const nav = await call('/settings/navigation', { token: owner });
  const cfg = nav.data.config;
  await call('/settings/navigation', { token: owner, method: 'PUT', body: { ...cfg, roleAllow: { ...cfg.roleAllow, kasir: { ...cfg.roleAllow.kasir, summary: false } } } });
  assert.equal((await call('/reports/today', { token: kasir })).status, 403);
  assert.equal((await call('/reports/today', { token: owner })).status, 200);
  await call('/settings/navigation', { token: owner, method: 'PUT', body: cfg });
  assert.equal((await call('/reports/today', { token: kasir })).status, 200);
});

test('fitur yang dimatikan di outlet hilang dari menu dan API', async () => {
  await prisma.outletFeature.create({ data: { outletId, featureCode: 'REPORT_BASIC', enabled: false } });
  const me = await call('/auth/me', { token: owner });
  assert.ok(!me.data.nav.some((n) => n.id === 'summary'));
  assert.equal((await call('/reports/today', { token: owner })).status, 403);
  await prisma.outletFeature.deleteMany({ where: { outletId } });
  assert.equal((await call('/reports/today', { token: owner })).status, 200);
});

test('harga dihitung ulang di server, idempoten, dan menu habis ditolak', async () => {
  const cat = (await call('/catalog', { token: kasir })).data;
  const kopi = cat.products.find((p) => p.name === 'Kopi Susu Gula Aren');
  const esp = cat.products.find((p) => p.name === 'Espresso');
  const g = (name) => cat.modifierGroups.find((x) => x.name === name);
  const opt = (gname, oname) => g(gname).options.find((o) => o.name === oname).id;
  const options = [
    { groupId: g('Ukuran').id, optionIds: [opt('Ukuran', 'Large')] },
    { groupId: g('Gula').id, optionIds: [opt('Gula', 'Less sugar')] },
    { groupId: g('Es').id, optionIds: [opt('Es', 'Normal')] },
    { groupId: g('Tambahan').id, optionIds: [opt('Tambahan', 'Extra shot')] },
  ];
  const mutationId = 'test-' + Date.now();
  const body = { mutationId, type: 'DINE_IN', tableNo: '3', items: [{ productId: kopi.id, qty: 2, options }, { productId: esp.id, qty: 1 }], payment: { received: 100000 } };
  const a = await call('/orders', { token: kasir, body });
  assert.equal(a.status, 201, JSON.stringify(a.data));
  // (25.000 + 6.000 + 5.000) x 2 + 18.000 = 90.000; pajak 10% = 9.000
  assert.equal(a.data.subtotal, 90000);
  assert.equal(a.data.tax, 9000);
  assert.equal(a.data.total, 99000);
  assert.equal(a.data.payment.change, 1000);
  const b = await call('/orders', { token: kasir, body });
  assert.equal(b.data.id, a.data.id, 'kirim ulang tidak membuat transaksi ganda');

  const sold = cat.products.find((p) => p.soldOut);
  assert.equal((await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: sold.id, qty: 1 }] } })).status, 400);
  assert.equal((await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: kopi.id, qty: 1 }] } })).status, 400, 'opsi wajib belum dipilih');
  assert.equal((await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: esp.id, qty: 1 }], payment: { received: 1000 } } })).status, 400, 'uang kurang');

  // kasir tidak boleh membatalkan pesanan lunas; pemilik boleh
  assert.equal((await call(`/orders/${a.data.id}/cancel`, { token: kasir, body: { reason: 'tes batal' } })).status, 403);
  const c = await call(`/orders/${a.data.id}/cancel`, { token: owner, body: { reason: 'tes batal' } });
  assert.equal(c.data.status, 'CANCELLED');
});

test('pesanan disimpan lalu dibayar belakangan', async () => {
  const cat = (await call('/catalog', { token: kasir })).data;
  const esp = cat.products.find((p) => p.name === 'Espresso');
  const o = await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: esp.id, qty: 2 }] } });
  assert.equal(o.data.status, 'OPEN');
  const p = await call(`/orders/${o.data.id}/pay`, { token: kasir, body: { received: 50000 } });
  assert.equal(p.data.status, 'PAID');
  assert.equal(p.data.payment.change, 50000 - o.data.total);
  assert.equal((await call(`/orders/${o.data.id}/pay`, { token: kasir, body: { received: 50000 } })).status, 400);
});

test('pemilik tidak bisa masuk dengan PIN dan tidak tampil di daftar PIN', async () => {
  assert.ok(staff.every((s) => s.role !== 'OWNER'));
  assert.ok(staff.some((s) => s.role === 'KITCHEN'), 'akun dapur ada di layar PIN');
  const ownerRow = await prisma.user.findFirst({ where: { email: 'pemilik@kopisenja.test' } });
  assert.equal((await call('/auth/pin', { device, body: { userId: ownerRow.id, pin: '0000' } })).status, 403);
});

test('link aktivasi perangkat hanya bisa dipakai satu perangkat, dan perangkat bisa dicabut', async () => {
  const c = await call('/devices', { token: owner, body: { name: 'Tablet kasir 2' } });
  assert.equal(c.status, 201, JSON.stringify(c.data));
  assert.equal((await call(`/auth/activate/${c.data.code}`)).status, 200);
  const a = await call(`/auth/activate/${c.data.code}`, { body: {} });
  assert.equal(a.status, 200);
  const dev2 = a.data.deviceToken;
  assert.equal((await call('/auth/device', { device: dev2 })).status, 200);
  assert.equal((await call(`/auth/activate/${c.data.code}`, { body: {} })).status, 404, 'link kedua kali ditolak');
  const list = await call('/devices', { token: owner });
  assert.ok(list.data.devices.some((d) => d.id === c.data.id && d.status === 'ACTIVE'));
  assert.ok(Array.isArray(list.data.addresses));
  assert.equal((await call(`/devices/${c.data.id}`, { token: owner, method: 'DELETE' })).status, 200);
  assert.equal((await call('/auth/device', { device: dev2 })).status, 401, 'perangkat yang dicabut ditolak');
  assert.equal((await call('/devices', { token: kasir })).status, 403);
});

test('pemilik membuka kunci kasir yang salah PIN', async () => {
  const dimas = staff.find((s) => s.name.startsWith('Dimas'));
  for (let i = 0; i < 5; i++) await call('/auth/pin', { device, body: { userId: dimas.id, pin: '0001' } });
  assert.equal((await call('/auth/pin', { device, body: { userId: dimas.id, pin: '5678' } })).status, 403);
  const n = await call('/notifications', { token: owner });
  assert.ok(n.data.lockedStaff.some((x) => x.id === dimas.id));
  assert.equal((await call(`/accounts/${dimas.id}/unlock`, { token: kasir, body: {} })).status, 403);
  assert.equal((await call(`/accounts/${dimas.id}/unlock`, { token: owner, body: {} })).status, 200);
  assert.equal((await call('/auth/pin', { device, body: { userId: dimas.id, pin: '5678' } })).status, 200);
});

test('stok berkurang saat terjual, ditolak bila kurang, kembali saat batal', async () => {
  const cat = (await call('/catalog', { token: kasir })).data;
  const bread = cat.products.find((p) => p.name === 'Banana Bread');
  assert.equal((await call('/catalog/stock', { token: owner, method: 'PATCH', body: { items: [{ id: bread.id, stock: 3 }] } })).status, 200);
  assert.equal((await call('/catalog/stock', { token: kasir, method: 'PATCH', body: { items: [{ id: bread.id, stock: 9 }] } })).status, 403);
  const tooMany = await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: bread.id, qty: 4 }] } });
  assert.equal(tooMany.status, 400);
  assert.match(tooMany.data.message, /tinggal 3/);
  const o = await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: bread.id, qty: 2 }] } });
  assert.equal(o.status, 201);
  const stockOf = async () => (await call('/catalog', { token: kasir })).data.products.find((p) => p.id === bread.id).stock;
  assert.equal(await stockOf(), 1);
  // kasir membatalkan perlu PIN manajer
  assert.equal((await call(`/orders/${o.data.id}/cancel`, { token: kasir, body: { reason: 'tes stok' } })).status, 403);
  assert.equal((await call(`/orders/${o.data.id}/cancel`, { token: kasir, body: { reason: 'tes stok', approval: { pin: '9999' } } })).status, 200);
  assert.equal(await stockOf(), 3);
  await call('/catalog/stock', { token: owner, method: 'PATCH', body: { items: [{ id: bread.id, delta: -5 }] } });
  assert.equal(await stockOf(), 0, 'stok tidak pernah minus');
  await call('/catalog/stock', { token: owner, method: 'PATCH', body: { items: [{ id: bread.id, stock: 6 }] } });
});

test('Signature dan pindah kategori untuk banyak menu sekaligus, grup opsi massal', async () => {
  const cat = (await call('/catalog', { token: owner })).data;
  const teh = cat.categories.find((c) => c.name === 'Teh');
  const ids = cat.products.filter((p) => p.name.startsWith('Jus')).map((p) => p.id);
  const r = await call('/catalog/products/bulk', { token: owner, method: 'PATCH', body: { ids, isSignature: true } });
  assert.equal(r.data.count, ids.length);
  assert.equal((await call('/catalog/products/bulk', { token: kasir, method: 'PATCH', body: { ids, isSignature: false } })).status, 403);
  const jusCat = cat.products.find((p) => p.id === ids[0]).categoryId;
  await call('/catalog/products/bulk', { token: owner, method: 'PATCH', body: { ids, categoryId: teh.id } });
  let after = (await call('/catalog', { token: owner })).data;
  assert.ok(ids.every((id) => after.products.find((p) => p.id === id).categoryId === teh.id && after.products.find((p) => p.id === id).isSignature));
  await call('/catalog/products/bulk', { token: owner, method: 'PATCH', body: { ids, categoryId: jusCat, isSignature: false } });

  const ice = cat.modifierGroups.find((g) => g.name === 'Es');
  const before = cat.products.filter((p) => p.groupIds.includes(ice.id)).map((p) => p.id);
  await call(`/catalog/modifier-groups/${ice.id}/products`, { token: owner, method: 'PUT', body: { productIds: [...before, ...ids] } });
  after = (await call('/catalog', { token: owner })).data;
  assert.equal(after.modifierGroups.find((g) => g.id === ice.id).usedBy, before.length + ids.length);
  await call(`/catalog/modifier-groups/${ice.id}/products`, { token: owner, method: 'PUT', body: { productIds: before } });
});

test('akun dapur hanya melihat Dapur, Stok, Bahan baku, lalu menandai pesanan selesai dan diantar', async () => {
  const bayu = staff.find((s) => s.role === 'KITCHEN');
  const p = await call('/auth/pin', { device, body: { userId: bayu.id, pin: '2468' } });
  assert.equal(p.status, 200);
  const dapur = p.data.token;
  const me = await call('/auth/me', { token: dapur });
  assert.deepEqual(me.data.nav.flatMap((n) => (n.kids ? n.kids : [n])).map((n) => n.id), ['kitchen', 'stock', 'ingredients']);
  assert.equal((await call('/orders', { token: dapur })).status, 403);
  const k = await call('/orders/kitchen', { token: dapur });
  assert.equal(k.status, 200);
  assert.ok(k.data.queue.length > 0);
  const first = k.data.queue[0];
  const d = await call(`/orders/${first.id}/kitchen-done`, { token: dapur, body: {} });
  assert.ok(d.data.kitchenDoneAt);
  const k2 = await call('/orders/kitchen', { token: dapur });
  assert.ok(k2.data.ready.some((o) => o.id === first.id), 'pindah ke Siap diantar');
  assert.ok(k2.data.settings.warnMinutes > 0);
  const notif = await call('/notifications', { token: kasir });
  assert.ok(notif.data.readyOrders.some((o) => o.id === first.id), 'kasir/pelayan diberi tahu');
  const sv = await call(`/orders/${first.id}/served`, { token: kasir, body: {} });
  assert.ok(sv.data.servedAt);
  const k3 = await call('/orders/kitchen', { token: dapur });
  assert.ok(!k3.data.ready.some((o) => o.id === first.id) && k3.data.served.some((o) => o.id === first.id));
  await call(`/orders/${first.id}/kitchen-undo`, { token: dapur, body: {} });
  // batas waktu kartu dapur diatur pemilik
  assert.equal((await call('/settings/kitchen', { token: owner, method: 'PUT', body: { warnMinutes: 20, dangerMinutes: 10 } })).status, 400);
  assert.equal((await call('/settings/kitchen', { token: owner, method: 'PUT', body: { warnMinutes: 7, dangerMinutes: 15 } })).data.warnMinutes, 7);
  assert.equal((await call('/orders/kitchen', { token: dapur })).data.settings.dangerMinutes, 15);
  await call('/settings/kitchen', { token: owner, method: 'PUT', body: { warnMinutes: 10, dangerMinutes: 20 } });
});

test('desain struk dan profil keamanan pemilik', async () => {
  const r = await call('/settings/receipt', { token: owner });
  assert.equal(r.status, 200);
  const put = await call('/settings/receipt', { token: owner, method: 'PUT', body: { ...r.data, paper: '80', headerNote: 'IG @kopisenja' } });
  assert.equal(put.data.paper, '80');
  const me = await call('/auth/me', { token: kasir });
  assert.equal(me.data.receipt.headerNote, 'IG @kopisenja');
  await call('/settings/receipt', { token: owner, method: 'PUT', body: r.data });
  const prof = await call('/settings/profile', { token: owner });
  assert.equal(prof.data.idleMinutes, undefined, 'profil tidak lagi berisi pengaturan keamanan');
  assert.equal((await call('/settings/security', { token: kasir })).status, 403);
  const sec = (await call('/settings/security', { token: owner })).data;
  const rina = sec.accounts.find((a) => a.name.startsWith('Rina'));
  const base = { owner: sec.owner, cashier: sec.cashier, kitchen: sec.kitchen };
  await call('/settings/security', { token: owner, method: 'PUT', body: { owner: 45, cashier: 5, kitchen: 0 } });
  assert.equal((await call('/auth/me', { token: kasir })).data.security.idleMinutes, 5, 'ikut peran kasir');
  assert.equal((await call('/auth/me', { token: owner })).data.security.idleMinutes, 45, 'ikut peran pemilik');
  await call('/settings/security', { token: owner, method: 'PUT', body: { ...base, overrides: { [rina.id]: 90 } } });
  assert.equal((await call('/auth/me', { token: kasir })).data.security.idleMinutes, 90, 'pengaturan khusus akun menang');
  await call('/settings/security', { token: owner, method: 'PUT', body: { ...base, overrides: { [rina.id]: null } } });
  assert.equal((await call('/auth/me', { token: kasir })).data.security.idleMinutes, base.cashier);
  assert.equal((await call('/settings/profile/password', { token: owner, method: 'PUT', body: { current: 'salah', next: 'abcdefgh1' } })).status, 401);
});

test('pemilik mengelola meja dan kasir hanya bisa memakai meja dari daftar', async () => {
  const list = await call('/tables', { token: kasir });
  assert.equal(list.status, 200);
  assert.ok(list.data.length >= 10, 'meja contoh ada');
  assert.equal((await call('/tables', { token: kasir, body: { name: 'X1' } })).status, 403);
  const t = await call('/tables', { token: owner, body: { name: 'VIP1', area: 'Lantai 2', seats: 6 } });
  assert.equal(t.status, 201, JSON.stringify(t.data));
  assert.equal((await call('/tables', { token: owner, body: { name: 'VIP1' } })).status, 400, 'nomor ganda ditolak');
  const r = await call('/tables/range', { token: owner, body: { prefix: 'T', from: 1, to: 3, area: 'Teras' } });
  assert.equal(r.data.created, 3);
  const r2 = await call('/tables/range', { token: owner, body: { prefix: 'T', from: 2, to: 4 } });
  assert.deepEqual([r2.data.created, r2.data.skipped], [1, 2]);

  const cat = (await call('/catalog', { token: kasir })).data;
  const esp = cat.products.find((p) => p.name === 'Espresso');
  const bad = await call('/orders', { token: kasir, body: { type: 'DINE_IN', tableNo: '99', items: [{ productId: esp.id, qty: 1 }] } });
  assert.equal(bad.status, 400, 'meja di luar daftar ditolak');
  const ok = await call('/orders', { token: kasir, body: { type: 'DINE_IN', tableNo: 'VIP1', items: [{ productId: esp.id, qty: 1 }] } });
  assert.equal(ok.status, 201);
  const after = (await call('/tables', { token: kasir })).data.find((x) => x.name === 'VIP1');
  assert.equal(after.openOrders, 1, 'meja terisi terlihat');
  assert.equal((await call(`/tables/${t.data.id}/release`, { token: kasir, body: {} })).status, 400, 'belum dibayar tidak bisa dikosongkan');
  await call(`/orders/${ok.data.id}/cancel`, { token: kasir, body: { reason: 'tes meja', approval: { pin: '9999' } } });

  // bayar langsung: meja tetap terisi sampai dikosongkan
  const paid = await call('/orders', { token: kasir, body: { type: 'DINE_IN', tableNo: 'VIP1', items: [{ productId: esp.id, qty: 1 }], payment: { method: 'CASH', received: 100000 } } });
  assert.equal(paid.status, 201, JSON.stringify(paid.data));
  assert.equal(paid.data.tableNo, 'VIP1');
  const occ = (await call('/tables', { token: kasir })).data.find((x) => x.name === 'VIP1');
  assert.ok(occ.occupied && occ.paidOrders === 1 && occ.openOrders === 0, 'meja lunas tetap terisi');
  assert.equal((await call(`/tables/${t.data.id}/release`, { token: kasir, body: {} })).data.released, 1);
  assert.equal((await call('/tables', { token: kasir })).data.find((x) => x.name === 'VIP1').occupied, false);
  await call(`/orders/${paid.data.id}/cancel`, { token: owner, body: { reason: 'tes meja' } });

  // denah: posisi meja + benda di area
  const lay = await call('/tables/layout', { token: owner, method: 'PUT', body: { area: 'Lantai 2', tables: [{ id: t.data.id, x: 100, y: 80, w: 120, h: 80, shape: 'round', rotation: 45, seats: 6 }], objects: [{ type: 'wall', x: 0, y: 0, w: 600, h: 10, rotation: 0 }, { type: 'door', x: 280, y: 0, w: 60, h: 10, rotation: 0, label: 'Pintu' }] } });
  assert.equal(lay.status, 200, JSON.stringify(lay.data));
  assert.equal((await call('/tables/layout', { token: kasir, method: 'PUT', body: { area: 'x', tables: [], objects: [] } })).status, 403);
  const placed = (await call('/tables', { token: kasir })).data.find((x) => x.name === 'VIP1');
  assert.deepEqual([placed.x, placed.shape, placed.rotation], [100, 'round', 45]);
  const floor = (await call('/tables/floor', { token: kasir })).data.filter((o) => o.area === 'Lantai 2');
  assert.equal(floor.length, 2);
  await call('/tables/layout', { token: owner, method: 'PUT', body: { area: 'Lantai 2', tables: [], objects: [] } });

  await call(`/tables/${t.data.id}`, { token: owner, method: 'PATCH', body: { active: false } });
  assert.equal((await call('/orders', { token: kasir, body: { type: 'DINE_IN', tableNo: 'VIP1', items: [{ productId: esp.id, qty: 1 }] } })).status, 400, 'meja nonaktif ditolak');
  const extra = (await call('/tables', { token: owner })).data.filter((x) => x.name === 'VIP1' || x.name.startsWith('T'));
  for (const x of extra) assert.equal((await call(`/tables/${x.id}`, { token: owner, method: 'DELETE' })).status, 200);
});

test('perangkat hanya menampilkan karyawan yang dipilih pemilik', async () => {
  const devs = (await call('/devices', { token: owner })).data.devices;
  const me = (await call('/auth/device', { device })).data.device;
  const rina = staff.find((s) => s.name.startsWith('Rina'));
  const dimas = staff.find((s) => s.name.startsWith('Dimas'));
  assert.ok(devs.some((d) => d.id === me.id));
  const r = await call(`/devices/${me.id}/staff`, { token: owner, method: 'PATCH', body: { staffIds: [rina.id] } });
  assert.deepEqual(r.data.staffIds, [rina.id]);
  const info = (await call('/auth/device', { device })).data;
  assert.deepEqual(info.staff.map((s) => s.id), [rina.id]);
  assert.equal((await call('/auth/pin', { device, body: { userId: dimas.id, pin: '5678' } })).status, 403, 'karyawan lain ditolak di perangkat ini');
  await call(`/devices/${me.id}/staff`, { token: owner, method: 'PATCH', body: { staffIds: null } });
  assert.ok((await call('/auth/device', { device })).data.staff.length > 1);
});

test('bahan baku: masuk, pakai, penyesuaian, dan peringatan menipis', async () => {
  const name = 'Tes bahan ' + Date.now();
  assert.equal((await call('/ingredients', { token: kasir, body: { name, unit: 'kg' } })).status, 403, 'kasir tidak membuat bahan');
  const c = await call('/ingredients', { token: owner, body: { name, unit: 'kg', stock: 10, lowStockAt: 3 } });
  assert.equal(c.status, 201, JSON.stringify(c.data));
  const id = c.data.id;
  const out = await call(`/ingredients/${id}/moves`, { token: kasir, body: { type: 'OUT', qty: 2.5, note: 'masak nasi' } });
  assert.equal(out.data.ingredient.stock, 7.5);
  assert.equal((await call(`/ingredients/${id}/moves`, { token: kasir, body: { type: 'WASTE', qty: 100 } })).status, 400, 'tidak bisa melebihi stok');
  const adj = await call(`/ingredients/${id}/moves`, { token: kasir, body: { type: 'ADJUST', qty: 2 } });
  assert.equal(adj.data.move.qty, -5.5);
  assert.equal(adj.data.ingredient.status, 'LOW');
  const n = await call('/notifications', { token: owner });
  assert.ok(n.data.lowIngredients.some((i) => i.id === id));
  await call(`/ingredients/${id}/moves`, { token: kasir, body: { type: 'IN', qty: 5 } });
  const moves = (await call(`/ingredients/${id}/moves`, { token: kasir })).data;
  assert.deepEqual(moves.map((m) => m.type), ['IN', 'ADJUST', 'OUT', 'ADJUST']);
  assert.equal((await call(`/ingredients/${id}`, { token: owner, method: 'DELETE' })).status, 200);
});

test('batas stok menipis per menu', async () => {
  const cat = (await call('/catalog', { token: owner })).data;
  const p = cat.products.find((x) => x.stock !== null);
  const r = await call('/catalog/stock', { token: owner, method: 'PATCH', body: { items: [{ id: p.id, lowStockAt: 12 }] } });
  assert.equal(r.data.items.find((x) => x.id === p.id).lowStockAt, 12);
  assert.equal(r.data.items.find((x) => x.id === p.id).stock, p.stock, 'stok tidak berubah');
  await call('/catalog/stock', { token: owner, method: 'PATCH', body: { items: [{ id: p.id, lowStockAt: null }] } });
});

// ===== Tahap 2: kasir operasional =====
async function pinLogin(prefix, pin) {
  const d = await call('/auth/device', { device });
  const who = d.data.staff.find((s) => s.name.startsWith(prefix));
  assert.ok(who, `akun ${prefix} ada di layar PIN`);
  await prisma.user.update({ where: { id: who.id }, data: { failedPinCount: 0, pinLockedUntil: null } });
  const r = await call('/auth/pin', { device, body: { userId: who.id, pin } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.token;
}
const espressoId = async () => (await call('/catalog', { token: kasir })).data.products.find((p) => p.name === 'Espresso').id;
const baseBilling = async () => (await call('/settings/billing', { token: owner })).data;
async function putBilling(patch) {
  const cur = await baseBilling();
  const body = { taxRate: cur.taxRate, serviceRate: cur.serviceRate, roundTo: cur.roundTo, roundMode: cur.roundMode, requireShift: cur.requireShift, methods: cur.methods, transferInfo: cur.transferInfo, requireRef: cur.requireRef, ...patch };
  const r = await call('/settings/billing', { token: owner, method: 'PUT', body });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}

test('Tahap 2: pajak, service charge, dan pembulatan dihitung di server', async () => {
  const before = await baseBilling();
  assert.equal((await call('/settings/billing', { token: kasir, method: 'PUT', body: { ...before } })).status, 403);
  await putBilling({ taxRate: 10, serviceRate: 5, roundTo: 500, roundMode: 'nearest', requireShift: false });
  const cfg = (await call('/orders/config', { token: kasir })).data;
  assert.equal(cfg.serviceRate, 5);
  assert.equal(cfg.roundTo, 500);
  const o = await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: await espressoId(), qty: 1 }] } });
  assert.equal(o.status, 201, JSON.stringify(o.data));
  // 18.000 + service 5% 900 = 18.900; pajak 10% 1.890; 20.790 dibulatkan ke 500 terdekat = 21.000
  assert.equal(o.data.service, 900);
  assert.equal(o.data.tax, 1890);
  assert.equal(o.data.rounding, 210);
  assert.equal(o.data.total, 21000);
  await putBilling({ taxRate: before.taxRate, serviceRate: 0, roundTo: 0, roundMode: 'nearest' });
  await call(`/orders/${o.data.id}/cancel`, { token: owner, body: { reason: 'tes pajak' } });
});

test('Tahap 2: bayar campuran QRIS + tunai, metode nonaktif ditolak', async () => {
  await putBilling({ methods: { CASH: true, QRIS: true, DEBIT: true, CREDIT: false, TRANSFER: true, OTHER: false } });
  const o = await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: await espressoId(), qty: 2 }] } });
  const total = o.data.total;
  assert.equal((await call(`/orders/${o.data.id}/pay`, { token: kasir, body: { payments: [{ method: 'CREDIT', amount: total }] } })).status, 400, 'kartu kredit nonaktif');
  assert.equal((await call(`/orders/${o.data.id}/pay`, { token: kasir, body: { payments: [{ method: 'QRIS', amount: total + 1 }] } })).status, 400, 'non-tunai melebihi total');
  assert.equal((await call(`/orders/${o.data.id}/pay`, { token: kasir, body: { payments: [{ method: 'QRIS', amount: 20000 }] } })).status, 400, 'masih kurang');
  const p = await call(`/orders/${o.data.id}/pay`, { token: kasir, body: { payments: [{ method: 'QRIS', amount: 20000 }, { method: 'CASH', received: 50000 }] } });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  assert.equal(p.data.status, 'PAID');
  assert.equal(p.data.payments.length, 2);
  const cash = p.data.payments.find((x) => x.method === 'CASH');
  assert.equal(cash.amount, total - 20000);
  assert.equal(cash.change, 50000 - (total - 20000));
});

test('Tahap 2: open bill tambah item, void dan diskon perlu PIN manajer, tercatat di jejak aktivitas', async () => {
  const esp = await espressoId();
  const o = await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: esp, qty: 1 }] } });
  const add = await call(`/orders/${o.data.id}/items`, { token: kasir, body: { items: [{ productId: esp, qty: 2, note: 'tambahan' }] } });
  assert.equal(add.status, 200, JSON.stringify(add.data));
  assert.equal(add.data.subtotal, 54000);
  assert.equal(add.data.lastBatch, 2);
  const extra = add.data.items.find((i) => i.batch === 2);
  const noPin = await call(`/orders/${o.data.id}/void`, { token: kasir, body: { itemId: extra.id, qty: 1, reason: 'salah input' } });
  assert.equal(noPin.status, 403);
  assert.equal(noPin.data.code, 'APPROVAL_REQUIRED');
  const wrong = await call(`/orders/${o.data.id}/void`, { token: kasir, body: { itemId: extra.id, qty: 1, reason: 'salah input', approval: { pin: '0000' } } });
  assert.equal(wrong.data.code, 'APPROVAL_INVALID');
  const v = await call(`/orders/${o.data.id}/void`, { token: kasir, body: { itemId: extra.id, qty: 1, reason: 'salah input', approval: { pin: '9999' } } });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  assert.equal(v.data.subtotal, 36000);
  assert.equal((await call(`/orders/${o.data.id}/discount`, { token: kasir, body: { rate: 10, note: 'pelanggan tetap' } })).status, 403);
  const d = await call(`/orders/${o.data.id}/discount`, { token: kasir, body: { rate: 10, note: 'pelanggan tetap', approval: { pin: '9999' } } });
  assert.equal(d.data.discount, 3600);
  assert.equal(d.data.total, Math.round((36000 - 3600) * (1 + d.data.taxRate / 100)));
  // manajer menyetujui sendiri tanpa PIN
  const manajer = await pinLogin('Sari', '9999');
  const d2 = await call(`/orders/${o.data.id}/discount`, { token: manajer, body: { amount: 5000 } });
  assert.equal(d2.status, 200, JSON.stringify(d2.data));
  assert.equal(d2.data.discount, 5000);
  const log = await call('/audit?group=void', { token: owner });
  const row = log.data.rows.find((r) => r.action === 'item.void' && r.summary.includes(o.data.no));
  assert.ok(row, 'void tercatat');
  assert.equal(row.approvedByName, 'Sari Manajer');
  assert.equal((await call('/audit', { token: kasir })).status, 403);
  assert.equal((await call('/audit', { token: manajer })).status, 200);
  await call(`/orders/${o.data.id}/cancel`, { token: manajer, body: { reason: 'selesai tes' } });
});

test('Tahap 2: kas & shift dari buka sampai tutup dengan selisih', async () => {
  await prisma.cashShift.updateMany({ where: { outletId, closedAt: null }, data: { closedAt: new Date(), countedCash: 0, expectedCash: 0 } });
  await putBilling({ requireShift: true });
  const esp = await espressoId();
  const o1 = await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: esp, qty: 1 }] } });
  const blocked = await call(`/orders/${o1.data.id}/pay`, { token: kasir, body: { received: 50000 } });
  assert.equal(blocked.status, 400);
  assert.equal(blocked.data.code, 'SHIFT_REQUIRED');
  const opened = await call('/shifts/open', { token: kasir, body: { openingCash: 200000 } });
  assert.equal(opened.status, 200, JSON.stringify(opened.data));
  assert.equal((await call('/shifts/open', { token: kasir, body: { openingCash: 1 } })).status, 400, 'tidak bisa buka dua shift');
  assert.equal((await call(`/orders/${o1.data.id}/pay`, { token: kasir, body: { received: 50000 } })).status, 200);
  const o2 = await call('/orders', { token: kasir, body: { type: 'TAKE_AWAY', items: [{ productId: esp, qty: 1 }], payments: [{ method: 'QRIS', amount: o1.data.total }] } });
  assert.equal(o2.status, 201, JSON.stringify(o2.data));
  assert.equal((await call('/shifts/current/moves', { token: kasir, body: { type: 'IN', amount: 50000, note: 'tambah uang receh' } })).status, 200);
  assert.equal((await call('/shifts/current/moves', { token: kasir, body: { type: 'OUT', amount: 10000, note: 'beli es batu' } })).status, 403);
  assert.equal((await call('/shifts/current/moves', { token: kasir, body: { type: 'OUT', amount: 10000, note: 'beli es batu', approval: { pin: '9999' } } })).status, 200);
  const x = (await call('/shifts/current', { token: kasir })).data.shift;
  assert.equal(x.kind, 'X');
  assert.equal(x.cash.expected, 200000 + o1.data.total + 50000 - 10000);
  assert.equal(x.sales.orders, 2);
  assert.ok(x.byMethod.some((m) => m.method === 'QRIS' && m.amount === o1.data.total));
  const z = await call('/shifts/current/close', { token: kasir, body: { countedCash: x.cash.expected - 800 } });
  assert.equal(z.status, 200, JSON.stringify(z.data));
  assert.equal(z.data.kind, 'Z');
  assert.equal(z.data.cash.difference, -800);
  assert.equal((await call('/shifts/current', { token: kasir })).data.shift, null);
  const list = await call('/shifts', { token: owner });
  assert.equal(list.data[0].difference, -800);
  await putBilling({ requireShift: false });
});

test('Tahap 2: laporan penjualan per jam, metode bayar, dan menu terlaris', async () => {
  const r = await call('/reports/sales', { token: owner });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.byHour.length, 24);
  assert.ok(r.data.summary.orders > 0);
  assert.ok(r.data.byMethod.some((m) => m.method === 'CASH'));
  assert.ok(r.data.topProducts.length > 0);
  assert.equal((await call('/reports/sales', { token: kasir })).status, 403);
  const manajer = await pinLogin('Sari', '9999');
  assert.equal((await call('/reports/sales?from=2026-01-01&to=2026-01-07', { token: manajer })).status, 200);
});

test('Tahap 2: peran manajer, pelayan, gudang punya menu sendiri', async () => {
  const ids = async (t) => {
    const me = (await call('/auth/me', { token: t })).data;
    return me.nav.flatMap((n) => [n.id, ...(n.kids ?? []).map((k) => k.id)]);
  };
  const manajer = await pinLogin('Sari', '9999');
  const m = await ids(manajer);
  for (const id of ['pos', 'shift', 'reports', 'audit', 'products']) assert.ok(m.includes(id), `manajer punya ${id}`);
  assert.ok(!m.includes('settings'));
  const pelayan = await pinLogin('Joko', '1111');
  const p = await ids(pelayan);
  for (const id of ['pos', 'orders', 'kitchen', 'tables']) assert.ok(p.includes(id), `pelayan punya ${id}`);
  assert.ok(!p.includes('shift') && !p.includes('reports'));
  const gudang = await pinLogin('Wawan', '3333');
  const g = await ids(gudang);
  assert.deepEqual(g.filter((x) => !['inventory'].includes(x)).sort(), ['ingredients', 'opname', 'stock', 'supplier'].filter((x) => g.includes(x)).sort());
  assert.equal((await call('/orders', { token: gudang, body: { type: 'TAKE_AWAY', items: [{ productId: await espressoId(), qty: 1 }] } })).status, 403);
});
