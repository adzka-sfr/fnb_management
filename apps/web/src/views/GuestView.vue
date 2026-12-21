<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { io, type Socket } from 'socket.io-client';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import OptionDialog from '../components/OptionDialog.vue';
import { api } from '../lib/api';
import { applyTheme, type Theme } from '../lib/theme';
import { calcTotals, clock, initials, rp } from '../lib/format';
import type { Product } from '../lib/types';
import { useCatalog } from '../stores/catalog';
import type { CartLine } from '../stores/cart';

/**
 * Halaman menu pelanggan dari QR meja (tanpa login): lihat menu, pesan, panggil pelayan,
 * lihat tagihan, dan kirim bukti bayar QRIS/transfer.
 */
interface Bill { id: string; no: string; status: 'OPEN' | 'PAID'; subtotal: number; discount: number; service: number; tax: number; rounding: number; total: number; kitchenDone: boolean; served: boolean; items: { name: string; qty: number; total: number; note: string | null; modifiers: string[] }[] }
interface Req { id: string; type: 'ORDER' | 'CALL' | 'PAYMENT'; status: 'NEW' | 'DONE' | 'REJECTED'; total: number | null; reason: string | null; createdAt: string; handledAt: string | null; note: string | null }
interface Info {
  outlet: { name: string; address: string | null; logoUrl: string | null };
  table: { name: string; area: string | null };
  settings: { mode: 'confirm' | 'auto'; allowCall: boolean; allowProof: boolean; welcome: string };
  rules: { taxRate: number; serviceRate: number; roundTo: number; roundMode: string };
  theme: Theme;
  payments: { qris: string | null; transfer: string | null };
  catalog: { topToday: string[]; categories: { id: string; name: string; icon: string; sortOrder: number; count: number }[]; products: (Omit<Product, 'stock' | 'lowStockAt' | 'sortOrder'>)[]; modifierGroups: { id: string; name: string; multi: boolean; sortOrder: number; options: { id: string; name: string; price: number }[] }[] };
  bills: Bill[];
  requests: Req[];
}

const route = useRoute();
const token = String(route.params.token);
const catalog = useCatalog();
const info = ref<Info | null>(null);
const error = ref('');
const tab = ref<'menu' | 'bill'>('menu');
const cat = ref('all');
const q = ref('');
const lines = ref<CartLine[]>([]);
const optFor = ref<Product | null>(null);
const showCart = ref(false);
const guestName = ref(localStorage.getItem('fnb.guestName') ?? '');
const note = ref('');
const busy = ref(false);
const msg = ref<{ ok: boolean; text: string } | null>(null);
const payFor = ref<Bill | null>(null);
const payMethod = ref<'QRIS' | 'TRANSFER'>('QRIS');
const file = ref<File | null>(null);
const preview = ref('');
let socket: Socket | null = null;
let poll: ReturnType<typeof setInterval> | null = null;

function flash(ok: boolean, text: string) {
  msg.value = { ok, text };
  setTimeout(() => (msg.value = null), 5000);
}
async function load() {
  try {
    const r = await api<Info>(`/guest/${token}`, { auth: false });
    info.value = r;
    applyTheme(r.theme);
    document.title = `${r.outlet.name} · Meja ${r.table.name}`;
    catalog.data = {
      topToday: r.catalog.topToday,
      categories: r.catalog.categories,
      products: r.catalog.products.map((p) => ({ ...p, stock: null, lowStockAt: null, sortOrder: 0 })),
      modifierGroups: r.catalog.modifierGroups.map((g) => ({ ...g, usedBy: 0 })),
    };
    catalog.loaded = true;
  } catch (e) {
    error.value = (e as Error).message;
  }
}
async function refreshState() {
  if (!info.value) return;
  try {
    const r = await api<{ bills: Bill[]; requests: Req[] }>(`/guest/${token}/state`, { auth: false });
    info.value.bills = r.bills;
    info.value.requests = r.requests;
  } catch {
    /* abaikan */
  }
}
onMounted(async () => {
  await load();
  if (!info.value) return;
  socket = io({ path: '/api/socket.io', auth: { table: token }, transports: ['websocket', 'polling'], reconnectionDelayMax: 10_000 });
  socket.on('changed', (m: { topic: string }) => (m.topic === 'catalog' ? load() : refreshState()));
  poll = setInterval(refreshState, 20_000);
});
onBeforeUnmount(() => {
  socket?.disconnect();
  if (poll) clearInterval(poll);
});

const products = computed(() => catalog.data.products);
const cats = computed(() => [
  ...(products.value.some((p) => p.isSignature) ? [{ id: 'sig', name: 'Rekomendasi' }] : []),
  { id: 'all', name: 'Semua' },
  ...catalog.data.categories.map((c) => ({ id: c.id, name: c.name })),
]);
const sections = computed(() => {
  const term = q.value.trim().toLowerCase();
  let list = products.value;
  if (term) list = list.filter((p) => p.name.toLowerCase().includes(term));
  else if (cat.value === 'sig') list = list.filter((p) => p.isSignature);
  else if (cat.value !== 'all') list = list.filter((p) => p.categoryId === cat.value);
  return catalog.data.categories.map((c) => ({ id: c.id, name: c.name, items: list.filter((p) => p.categoryId === c.id) })).filter((s) => s.items.length);
});
const hasOpts = (p: Product) => p.groupIds.some((id) => catalog.groupById.get(id)?.options.length);
const qtyOf = (id: string) => lines.value.filter((l) => l.productId === id).reduce((a, l) => a + l.qty, 0);
function tap(p: Product) {
  if (p.soldOut) return;
  if (hasOpts(p)) optFor.value = p;
  else add({ key: p.id, productId: p.id, name: p.name, qty: 1, unit: p.price, desc: '', note: '', options: [] });
}
function add(l: CartLine) {
  const i = lines.value.findIndex((x) => x.key === l.key);
  if (i >= 0) lines.value[i] = { ...lines.value[i], qty: Math.min(50, lines.value[i].qty + l.qty) };
  else lines.value.push(l);
  optFor.value = null;
}
function setQty(l: CartLine, n: number) {
  lines.value = lines.value.map((x) => (x.key === l.key ? { ...x, qty: Math.min(50, n) } : x)).filter((x) => x.qty > 0);
  if (!lines.value.length) showCart.value = false;
}
const count = computed(() => lines.value.reduce((a, l) => a + l.qty, 0));
const est = computed(() => (info.value ? calcTotals(lines.value, info.value.rules) : null));

async function send() {
  busy.value = true;
  try {
    localStorage.setItem('fnb.guestName', guestName.value.trim());
    const r = await api<{ bills: Bill[]; requests: Req[] }>(`/guest/${token}/order`, {
      auth: false,
      body: { items: lines.value.map((l) => ({ productId: l.productId, qty: l.qty, note: l.note || undefined, options: l.options })), guestName: guestName.value.trim() || undefined, note: note.value.trim() || undefined },
    });
    info.value!.bills = r.bills;
    info.value!.requests = r.requests;
    lines.value = [];
    note.value = '';
    showCart.value = false;
    tab.value = 'bill';
    flash(true, info.value!.settings.mode === 'auto' ? 'Pesanan terkirim ke dapur!' : 'Pesanan terkirim. Menunggu konfirmasi kasir.');
  } catch (e) {
    flash(false, (e as Error).message);
  } finally {
    busy.value = false;
  }
}
async function call(kind: 'waiter' | 'bill' | 'cash') {
  try {
    const r = await api<{ bills: Bill[]; requests: Req[] }>(`/guest/${token}/call`, { auth: false, body: { kind } });
    info.value!.bills = r.bills;
    info.value!.requests = r.requests;
    flash(true, kind === 'bill' ? 'Bill diminta, pelayan segera datang.' : kind === 'cash' ? 'Pelayan akan datang mengambil pembayaran.' : 'Pelayan dipanggil, mohon tunggu.');
  } catch (e) {
    flash(false, (e as Error).message);
  }
}
function pickFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0] ?? null;
  file.value = f;
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = f ? URL.createObjectURL(f) : '';
}
async function sendProof() {
  const b = payFor.value!;
  if (!file.value) return flash(false, 'Pilih foto bukti bayar dulu');
  busy.value = true;
  try {
    const form = new FormData();
    form.append('file', file.value);
    form.append('orderId', b.id);
    form.append('method', payMethod.value);
    form.append('amount', String(b.total));
    const r = await api<{ bills: Bill[]; requests: Req[] }>(`/guest/${token}/proof`, { auth: false, form });
    info.value!.bills = r.bills;
    info.value!.requests = r.requests;
    payFor.value = null;
    file.value = null;
    preview.value = '';
    flash(true, 'Bukti terkirim. Kasir sedang mengecek pembayaranmu.');
  } catch (e) {
    flash(false, (e as Error).message);
  } finally {
    busy.value = false;
  }
}
const openBills = computed(() => (info.value?.bills ?? []).filter((b) => b.status === 'OPEN'));
const pendingProof = (b: Bill) => info.value?.requests.some((r) => r.type === 'PAYMENT' && r.status === 'NEW' && r.total != null) && b.status === 'OPEN';
const reqText = (r: Req) =>
  r.type === 'ORDER'
    ? r.status === 'NEW' ? 'Pesanan menunggu konfirmasi kasir' : r.status === 'DONE' ? 'Pesanan diterima, sedang dibuat' : `Pesanan ditolak: ${r.reason ?? ''}`
    : r.type === 'CALL'
      ? r.status === 'NEW' ? `${r.note ?? 'Panggil pelayan'}: menunggu` : r.status === 'DONE' ? `${r.note ?? 'Panggilan'}: sudah didatangi` : `${r.note ?? 'Panggilan'}: ${r.reason ?? ''}`
      : r.status === 'NEW' ? 'Bukti bayar sedang dicek kasir' : r.status === 'DONE' ? 'Pembayaran diterima. Terima kasih!' : `Bukti bayar ditolak: ${r.reason ?? ''}`;
const billStatus = (b: Bill) => (b.status === 'PAID' ? 'Lunas' : b.served ? 'Sudah diantar' : b.kitchenDone ? 'Siap diantar' : 'Sedang dibuat');
</script>

<template>
  <main class="g">
    <div v-if="error" class="g-center"><Icon name="qr" :size="40" /><h1>QR meja</h1><p>{{ error }}</p></div>
    <template v-else-if="info">
      <header class="g-head">
        <img v-if="info.outlet.logoUrl" :src="info.outlet.logoUrl" alt="" style="width: 40px; height: 40px; object-fit: contain; border-radius: 10px" />
        <div style="flex: 1; min-width: 0">
          <div style="font-weight: 800; font-size: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ info.outlet.name }}</div>
          <div style="font-size: 13px; color: var(--muted)">Meja {{ info.table.name }}<template v-if="info.table.area"> · {{ info.table.area }}</template></div>
        </div>
        <button v-if="info.settings.allowCall" class="btn" style="min-height: 40px" @click="call('waiter')"><Icon name="bell" :size="16" />Panggil</button>
      </header>
      <nav class="g-tabs" role="tablist">
        <button role="tab" :aria-selected="tab === 'menu'" :class="{ on: tab === 'menu' }" @click="tab = 'menu'">Menu</button>
        <button role="tab" :aria-selected="tab === 'bill'" :class="{ on: tab === 'bill' }" @click="tab = 'bill'">Pesanan & bayar <span v-if="openBills.length" class="num g-dot">{{ openBills.length }}</span></button>
      </nav>
      <div v-if="msg" role="status" class="g-msg" :class="{ bad: !msg.ok }">{{ msg.text }}</div>

      <section v-if="tab === 'menu'" class="g-body">
        <p v-if="info.settings.welcome" style="margin: 0; font-size: 14px; color: var(--muted)">{{ info.settings.welcome }}</p>
        <label class="g-search"><Icon name="search" :size="18" /><span class="sr-only">Cari menu</span><input v-model="q" placeholder="Cari menu…" /></label>
        <div class="g-chips">
          <button v-for="c in cats" :key="c.id" :class="{ on: cat === c.id && !q }" @click="cat = c.id; q = ''">{{ c.name }}</button>
        </div>
        <section v-for="sec in sections" :key="sec.id" style="display: flex; flex-direction: column; gap: 10px">
          <h2 class="g-sec">{{ sec.name }}</h2>
          <div class="g-grid">
            <button v-for="p in sec.items" :key="p.id" class="g-card" :disabled="p.soldOut" :class="{ picked: qtyOf(p.id) }" @click="tap(p as Product)">
              <img v-if="p.imageUrl" :src="p.imageUrl" alt="" loading="lazy" />
              <span v-else class="g-ph">{{ initials(p.name) }}</span>
              <span class="g-pname">{{ p.name }}</span>
              <span class="num g-price">{{ p.soldOut ? 'Habis' : rp(p.price) }}</span>
              <span v-if="qtyOf(p.id)" class="num g-qty">{{ qtyOf(p.id) }}</span>
            </button>
          </div>
        </section>
        <p v-if="!sections.length" style="text-align: center; color: var(--muted)">Menu tidak ditemukan.</p>
      </section>

      <section v-else class="g-body">
        <div v-for="r in info.requests.slice(0, 4)" :key="r.id" class="g-req" :class="'s-' + r.status">
          <span>{{ reqText(r) }}</span><span class="num" style="font-size: 12px; color: var(--muted)">{{ clock(r.createdAt) }}</span>
        </div>
        <article v-for="b in info.bills" :key="b.id" class="card" style="padding: 14px; display: flex; flex-direction: column; gap: 8px">
          <div style="display: flex; justify-content: space-between; align-items: center"><b class="num">Pesanan {{ b.no }}</b><span class="chip" :style="{ background: b.status === 'PAID' ? 'var(--success)' : 'var(--surface-2)', color: b.status === 'PAID' ? '#fff' : 'var(--text)' }">{{ billStatus(b) }}</span></div>
          <div v-for="(it, i) in b.items" :key="i" class="num" style="display: flex; justify-content: space-between; gap: 8px; font-size: 14px">
            <span>{{ it.qty }}× {{ it.name }}<span v-if="it.modifiers.length" style="display: block; font-size: 12px; color: var(--muted)">{{ it.modifiers.join(' · ') }}</span></span><span>{{ rp(it.total) }}</span>
          </div>
          <div class="num" style="border-top: 1px dashed var(--border); padding-top: 6px; display: flex; flex-direction: column; gap: 2px; font-size: 13px; color: var(--muted)">
            <div v-if="b.discount" style="display: flex; justify-content: space-between"><span>Diskon</span><span>− {{ rp(b.discount) }}</span></div>
            <div v-if="b.service" style="display: flex; justify-content: space-between"><span>Service</span><span>{{ rp(b.service) }}</span></div>
            <div v-if="b.tax" style="display: flex; justify-content: space-between"><span>Pajak</span><span>{{ rp(b.tax) }}</span></div>
            <div v-if="b.rounding" style="display: flex; justify-content: space-between"><span>Pembulatan</span><span>{{ rp(b.rounding) }}</span></div>
          </div>
          <div class="num" style="display: flex; justify-content: space-between; font-weight: 800; font-size: 18px"><span>Total</span><span>{{ rp(b.total) }}</span></div>
          <div v-if="b.status === 'OPEN'" style="display: flex; gap: 6px; flex-wrap: wrap">
            <button v-if="info.settings.allowProof && (info.payments.qris || info.payments.transfer) && !pendingProof(b)" class="btn btn-primary" style="flex: 1" @click="payFor = b; payMethod = info.payments.qris ? 'QRIS' : 'TRANSFER'"><Icon name="qr" :size="16" />Bayar QRIS / transfer</button>
            <button v-if="info.settings.allowCall" class="btn" style="flex: 1" @click="call('bill')"><Icon name="orders" :size="16" />Minta bill / bayar di kasir</button>
          </div>
        </article>
        <p v-if="!info.bills.length && !info.requests.length" style="text-align: center; color: var(--muted); padding: 24px 0">Belum ada pesanan dari meja ini. Pilih menu di tab Menu.</p>
        <div v-if="info.settings.allowCall" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
          <button class="btn" @click="call('waiter')"><Icon name="bell" :size="16" />Panggil pelayan</button>
          <button class="btn" @click="call('cash')"><Icon name="cash" :size="16" />Bayar tunai di meja</button>
        </div>
      </section>

      <div v-if="count && tab === 'menu'" class="g-bar">
        <button class="num" @click="showCart = true"><span>{{ count }} item · Lihat pesanan</span><span>{{ rp(est?.total ?? 0) }}</span></button>
      </div>

      <Sheet v-if="showCart" title="Pesanan kamu" :subtitle="'Meja ' + info.table.name" :width="480" @close="showCart = false">
        <div style="display: flex; flex-direction: column; gap: 10px">
          <div v-for="l in lines" :key="l.key" style="display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--border)">
            <span style="flex: 1; min-width: 0"><b style="font-size: 14px">{{ l.name }}</b><span v-if="l.desc" style="display: block; font-size: 12px; color: var(--accent-text)">{{ l.desc }}</span><span v-if="l.note" style="display: block; font-size: 12px; color: var(--muted); font-style: italic">{{ l.note }}</span></span>
            <span style="display: flex; align-items: center; gap: 4px; border: 1px solid var(--border); border-radius: 10px; padding: 2px">
              <button :aria-label="'Kurangi ' + l.name" class="g-q" @click="setQty(l, l.qty - 1)">−</button><span class="num" style="min-width: 22px; text-align: center; font-weight: 700">{{ l.qty }}</span><button :aria-label="'Tambah ' + l.name" class="g-q" @click="setQty(l, l.qty + 1)">+</button>
            </span>
            <b class="num" style="width: 80px; text-align: right; font-size: 14px">{{ rp(l.unit * l.qty) }}</b>
          </div>
          <div v-if="est" class="num" style="display: flex; flex-direction: column; gap: 2px; font-size: 13px; color: var(--muted)">
            <div v-if="est.service" style="display: flex; justify-content: space-between"><span>Service</span><span>{{ rp(est.service) }}</span></div>
            <div v-if="est.tax" style="display: flex; justify-content: space-between"><span>Pajak</span><span>{{ rp(est.tax) }}</span></div>
            <div style="display: flex; justify-content: space-between; font-weight: 800; font-size: 18px; color: var(--text)"><span>Perkiraan total</span><span>{{ rp(est.total) }}</span></div>
          </div>
          <label class="field">Nama kamu (opsional)<input v-model="guestName" class="input" maxlength="60" placeholder="Supaya pelayan mudah memanggil" /></label>
          <label class="field">Catatan untuk dapur (opsional)<input v-model="note" class="input" maxlength="255" placeholder="Mis. sendok tambah 2" /></label>
          <p style="margin: 0; font-size: 12px; color: var(--muted)">{{ info.settings.mode === 'auto' ? 'Pesanan langsung masuk dapur.' : 'Kasir akan mengonfirmasi pesananmu sebentar lagi.' }} Bayar setelah makan, atau kirim bukti bayar dari tab "Pesanan & bayar".</p>
        </div>
        <template #footer>
          <button class="btn btn-primary press" style="width: 100%; min-height: 54px; font-size: 16px" :disabled="busy || !lines.length" @click="send">{{ busy ? 'Mengirim…' : 'Kirim pesanan' }}</button>
        </template>
      </Sheet>

      <Sheet v-if="payFor" :title="'Bayar pesanan ' + payFor.no" :subtitle="'Total ' + rp(payFor.total)" :width="480" @close="payFor = null">
        <div style="display: flex; flex-direction: column; gap: 12px">
          <div v-if="info.payments.qris && info.payments.transfer" role="radiogroup" style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px">
            <button role="radio" :aria-checked="payMethod === 'QRIS'" class="btn" :class="{ 'btn-primary': payMethod === 'QRIS' }" @click="payMethod = 'QRIS'">QRIS</button>
            <button role="radio" :aria-checked="payMethod === 'TRANSFER'" class="btn" :class="{ 'btn-primary': payMethod === 'TRANSFER' }" @click="payMethod = 'TRANSFER'">Transfer</button>
          </div>
          <div v-if="payMethod === 'QRIS' && info.payments.qris" style="display: flex; flex-direction: column; align-items: center; gap: 6px">
            <img :src="info.payments.qris" alt="QRIS outlet" style="width: 240px; max-width: 100%; aspect-ratio: 1; object-fit: contain; background: #fff; border-radius: 12px; padding: 6px" />
            <span class="num" style="font-size: 14px; text-align: center">Simpan/screenshot QR ini lalu pindai dari aplikasi bank/e-wallet. Bayar <b>{{ rp(payFor.total) }}</b>.</span>
          </div>
          <div v-if="payMethod === 'TRANSFER'" style="padding: 12px; border-radius: 12px; background: var(--surface-2); white-space: pre-line; font-size: 15px">{{ info.payments.transfer }}<br /><b class="num">Nominal {{ rp(payFor.total) }}</b></div>
          <label class="btn" style="cursor: pointer; min-height: 52px"><Icon name="camera" :size="18" />{{ file ? 'Ganti foto bukti' : 'Foto / pilih bukti bayar' }}<input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" @change="pickFile" /></label>
          <img v-if="preview" :src="preview" alt="Pratinjau bukti" style="max-height: 240px; object-fit: contain; border-radius: 12px; background: var(--surface-2)" />
          <p style="margin: 0; font-size: 12px; color: var(--muted)">Kasir mengecek dana masuk sebelum tagihan ditandai lunas. Foto maks. 2 MB.</p>
        </div>
        <template #footer>
          <button class="btn btn-primary press" style="width: 100%; min-height: 54px" :disabled="busy || !file" @click="sendProof">{{ busy ? 'Mengirim…' : 'Kirim bukti bayar' }}</button>
        </template>
      </Sheet>
      <OptionDialog v-if="optFor" :product="optFor" @close="optFor = null" @add="add" />
    </template>
    <div v-else class="g-center"><p>Memuat menu…</p></div>
  </main>
</template>

<style scoped>
.g { min-height: 100dvh; background: var(--bg); color: var(--text); padding-bottom: 96px; }
.g-head { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: var(--surface); border-bottom: 1px solid var(--border); }
.g-tabs { display: grid; grid-template-columns: 1fr 1fr; background: var(--surface); border-bottom: 1px solid var(--border); position: sticky; top: 61px; z-index: 19; }
.g-tabs button { min-height: 46px; border: 0; background: transparent; font-weight: 700; color: var(--muted); border-bottom: 3px solid transparent; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
.g-tabs button.on { color: var(--accent-text); border-bottom-color: var(--accent); }
.g-dot { min-width: 20px; height: 20px; border-radius: 999px; background: var(--accent); color: var(--on-accent); font-size: 11px; display: grid; place-items: center; padding: 0 5px; }
.g-body { padding: 14px; display: flex; flex-direction: column; gap: 12px; max-width: 760px; margin: 0 auto; }
.g-msg { margin: 10px 14px 0; padding: 10px 14px; border-radius: 12px; background: color-mix(in srgb, var(--success) 14%, var(--surface)); font-weight: 600; font-size: 14px; }
.g-msg.bad { background: color-mix(in srgb, var(--danger) 14%, var(--surface)); }
.g-search { display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface); color: var(--muted); }
.g-search input { flex: 1; border: 0; outline: 0; background: transparent; font-size: 15px; color: var(--text); min-width: 0; }
.g-chips { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; }
.g-chips button { flex: none; min-height: 38px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface); font-weight: 600; font-size: 13px; }
.g-chips button.on { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
.g-sec { margin: 6px 0 0; font-size: 16px; font-weight: 800; padding: 8px 12px; border-radius: 10px; background: color-mix(in srgb, var(--accent) 10%, var(--bg)); border-left: 4px solid var(--accent); }
.g-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.g-card { position: relative; display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 14px; border: 2px solid transparent; background: var(--surface); box-shadow: var(--shadow); text-align: left; }
.g-card.picked { border-color: var(--accent); }
.g-card:disabled { opacity: 0.5; }
.g-card img, .g-ph { width: 100%; aspect-ratio: 1; border-radius: 10px; object-fit: cover; background: var(--surface-2); }
.g-ph { display: grid; place-items: center; font-size: 24px; font-weight: 800; color: var(--accent-text); background: var(--accent-soft); }
.g-pname { font-weight: 600; font-size: 14px; line-height: 1.3; }
.g-price { font-weight: 700; color: var(--accent-text); font-size: 14px; }
.g-qty { position: absolute; top: 12px; right: 12px; min-width: 26px; height: 26px; border-radius: 999px; background: var(--accent); color: var(--on-accent); display: grid; place-items: center; font-weight: 800; font-size: 13px; }
.g-bar { position: fixed; left: 12px; right: 12px; bottom: 14px; z-index: 30; max-width: 736px; margin: 0 auto; }
.g-bar button { width: 100%; min-height: 58px; padding: 0 18px; border-radius: 16px; border: 0; background: var(--accent); color: var(--on-accent); display: flex; justify-content: space-between; align-items: center; font-weight: 800; font-size: 16px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2); }
.g-req { display: flex; justify-content: space-between; gap: 8px; padding: 10px 12px; border-radius: 12px; background: var(--surface); border-left: 4px solid var(--warn); font-size: 14px; font-weight: 600; }
.g-req.s-DONE { border-left-color: var(--success); }
.g-req.s-REJECTED { border-left-color: var(--danger); }
.g-q { width: 34px; height: 34px; border: 0; border-radius: 8px; background: transparent; font-size: 18px; font-weight: 600; }
.g-center { min-height: 80dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; padding: 24px; color: var(--muted); }
.g-center h1 { margin: 0; color: var(--text); }
</style>
