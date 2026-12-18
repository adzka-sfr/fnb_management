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
  assert.deepEqual(me.data.nav.map((n) => n.id), ['pos', 'orders', 'summary']);
  assert.equal((await call('/catalog/categories', { token: kasir, body: { name: 'X' } })).status, 403);
  assert.equal((await call('/settings/theme', { token: kasir, method: 'PUT', body: { mode: 'dark', accent: '#000000', font: 'inter' } })).status, 403);
});

test('pemilik mematikan akses Ringkasan untuk kasir', async () => {
  const nav = await call('/settings/navigation', { token: owner });
  const cfg = nav.data.config;
  await call('/settings/navigation', { token: owner, method: 'PUT', body: { ...cfg, kasirAllow: { ...cfg.kasirAllow, summary: false } } });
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
