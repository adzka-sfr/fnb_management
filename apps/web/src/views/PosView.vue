<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import OptionDialog from '../components/OptionDialog.vue';
import PayDialog from '../components/PayDialog.vue';
import ReceiptDialog from '../components/ReceiptDialog.vue';
import Sheet from '../components/Sheet.vue';
import { api } from '../lib/api';
import { initials, rp, uuidv7 } from '../lib/format';
import type { DiningTable, Order, Product } from '../lib/types';
import { useCatalog } from '../stores/catalog';
import { useCart, type CartLine } from '../stores/cart';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';
import { useNotif } from '../stores/notif';
import { stockColor, stockState, stockText } from '../lib/stock';
import FloorMap from '../components/FloorMap.vue';
import { useLive } from '../lib/realtime';
import type { FloorObject } from '../lib/types';

const catalog = useCatalog();
const cart = useCart();
const session = useSession();
const toast = useToast();
const notif = useNotif();

const cat = ref('all');
const q = ref('');
const optFor = ref<Product | null>(null);
const showPay = ref(false);
const paying = ref(false);
const receipt = ref<Order | null>(null);
const cartOpen = ref(false);
const showCatSheet = ref(false);
let mutationId = uuidv7(); // kunci idempoten: klik ganda tidak membuat transaksi ganda

// Daftar meja dari pemilik. Kalau kosong, kasir mengetik nomor meja sendiri.
const tables = ref<DiningTable[]>([]);
const floor = ref<FloorObject[]>([]);
const showTables = ref(false);
const tableView = ref<'grid' | 'map'>((localStorage.getItem('fnb.posTableView') as 'grid' | 'map') || 'grid');
function setTableView(v: 'grid' | 'map') {
  tableView.value = v;
  localStorage.setItem('fnb.posTableView', v);
}
async function loadTables() {
  try {
    const [t, f] = await Promise.all([api<DiningTable[]>('/tables'), api<FloorObject[]>('/tables/floor').catch(() => [] as FloorObject[])]);
    tables.value = t.filter((x) => x.active);
    floor.value = f;
  } catch {
    tables.value = [];
  }
}
const hasMap = computed(() => tables.value.some((t) => t.x != null));
const mapAreas = computed(() => {
  const names = new Set<string>();
  for (const t of tables.value) if (t.x != null) names.add(t.area ?? '');
  return [...names].map((name) => ({ name, tables: tables.value.filter((t) => (t.area ?? '') === name && t.x != null), objects: floor.value.filter((o) => (o.area ?? '') === name) }));
});
const tableHint = (t: DiningTable) => (t.openOrders ? 'Belum bayar' : t.occupied ? 'Terisi, lunas' : t.seats ? t.seats + ' kursi' : 'Kosong');
async function releaseTable(t: DiningTable) {
  try {
    await api(`/tables/${t.id}/release`, { body: {} });
    toast.ok(`Meja ${t.name} dikosongkan`);
    loadTables();
  } catch (e) {
    toast.err((e as Error).message);
  }
}
// kabar dari perangkat lain: stok/menu berubah, meja terisi/dikosongkan
useLive(['catalog', 'stock'], () => catalog.load(true));
useLive(['tables'], loadTables);
const tableAreas = computed(() => {
  const map = new Map<string, DiningTable[]>();
  for (const t of tables.value) map.set(t.area || 'Meja', [...(map.get(t.area || 'Meja') ?? []), t]);
  return [...map.entries()].map(([name, items]) => ({ name, items }));
});
function pickTable(t: DiningTable) {
  cart.tableNo = t.name;
  showTables.value = false;
}
function openTables() {
  loadTables();
  showTables.value = true;
}
onMounted(() => {
  catalog.load();
  loadTables();
});

const products = computed(() => catalog.data.products);
const catDefs = computed(() => {
  const sig = products.value.filter((p) => p.isSignature);
  const top = (catalog.data.topToday ?? []).map((id) => catalog.productById.get(id)).filter((p): p is Product => !!p);
  const shortcuts = [
    ...(sig.length ? [{ id: 'sig', label: 'Signature', icon: 'star', items: sig }] : []),
    ...(top.length ? [{ id: 'top', label: 'Terlaris hari ini', icon: 'flame', items: top }] : []),
    { id: 'all', label: 'Semua menu', icon: 'all', items: products.value },
  ];
  const cats = catalog.data.categories.map((c) => ({ id: c.id, label: c.name, icon: c.icon, items: products.value.filter((p) => p.categoryId === c.id) }));
  return { shortcuts, cats, all: [...shortcuts, ...cats] };
});
const curCat = computed(() => catDefs.value.all.find((c) => c.id === cat.value) ?? catDefs.value.all.find((c) => c.id === 'all')!);
const query = computed(() => q.value.trim().toLowerCase());
const shown = computed(() => (query.value ? products.value.filter((p) => p.name.toLowerCase().includes(query.value)) : curCat.value.items));
const isCur = (id: string) => !query.value && cat.value === id;
// Pintasan (Signature, Terlaris, Semua) dan hasil pencarian dikelompokkan per jenis menu dengan label di atasnya.
const sections = computed(() => {
  const grouped = !!query.value || ['sig', 'top', 'all'].includes(curCat.value.id);
  if (!grouped) return [{ id: curCat.value.id, label: '', icon: '', items: shown.value }];
  return catalog.data.categories
    .map((c) => ({ id: c.id, label: c.name, icon: c.icon, items: shown.value.filter((p) => p.categoryId === c.id) }))
    .filter((g) => g.items.length);
});
const isOut = (p: Product) => stockState(p) === 'out';
/** Sisa yang masih bisa dimasukkan ke keranjang (null = tidak dibatasi). */
const remaining = (p: Product) => (p.stock === null ? null : p.stock - cart.qtyOf(p.id));
function pickCat(id: string) {
  cat.value = id;
  q.value = '';
  showCatSheet.value = false;
}

function tap(p: Product) {
  if (isOut(p)) return;
  if (remaining(p) !== null && remaining(p)! <= 0) return toast.err(`Stok ${p.name} tinggal ${p.stock}, semuanya sudah di pesanan`);
  const hasOpts = p.groupIds.some((id) => catalog.groupById.get(id)?.options.length);
  if (hasOpts) optFor.value = p;
  else cart.add({ key: p.id, productId: p.id, name: p.name, qty: 1, unit: p.price, desc: '', note: '', options: [] });
}
function addFromDialog(line: CartLine) {
  const p = catalog.productById.get(line.productId);
  if (p && p.stock !== null && cart.qtyOf(p.id) + line.qty > p.stock) return toast.err(`Stok ${p.name} tinggal ${p.stock}`);
  cart.add(line);
  optFor.value = null;
}
function changeQty(l: CartLine, qty: number) {
  const p = catalog.productById.get(l.productId);
  if (p && p.stock !== null && qty > l.qty && cart.qtyOf(p.id) + (qty - l.qty) > p.stock) return toast.err(`Stok ${p.name} tinggal ${p.stock}`);
  cart.setQty(l.key, qty);
}
const hasOpts = (p: Product) => p.groupIds.some((id) => catalog.groupById.get(id)?.options.length);

function openPay() {
  if (cart.orderType === 'DINE_IN' && !cart.tableNo.trim()) {
    toast.err(tables.value.length ? 'Pilih meja dulu untuk pesanan dine-in' : 'Isi nomor meja dulu untuk pesanan dine-in');
    cartOpen.value = true;
    if (tables.value.length) showTables.value = true;
    return;
  }
  showPay.value = true;
}

async function submit(received?: number) {
  paying.value = true;
  try {
    const order = await api<Order>('/orders', {
      body: {
        mutationId,
        type: cart.orderType,
        tableNo: cart.orderType === 'DINE_IN' ? cart.tableNo.trim() : undefined,
        items: cart.lines.map((l) => ({ productId: l.productId, qty: l.qty, note: l.note || undefined, options: l.options })),
        payment: received !== undefined ? { received } : undefined,
      },
    });
    mutationId = uuidv7();
    showPay.value = false;
    cartOpen.value = false;
    cart.clear();
    receipt.value = order;
    catalog.load(); // perbarui "Terlaris hari ini" dan stok
    notif.refresh(); // pesanan "bayar nanti" langsung muncul di lonceng
    loadTables(); // status meja terisi
  } catch (e) {
    toast.err((e as Error).message);
    if (/habis|stok|tidak tersedia|tidak valid/i.test((e as Error).message)) catalog.load();
    if (/meja/i.test((e as Error).message)) loadTables();
  } finally {
    paying.value = false;
  }
}

const nextLabel = computed(() => `${cart.itemCount} item`);
</script>

<template>
  <div class="pos">
    <div class="pos-left">
      <nav class="catpanel" aria-label="Kategori menu">
        <div class="cat-head">Pintasan</div>
        <button v-for="c in catDefs.shortcuts" :key="c.id" class="catbtn" :aria-current="isCur(c.id)" :style="{ background: isCur(c.id) ? 'var(--accent-soft)' : 'transparent', color: isCur(c.id) ? 'var(--accent-text)' : 'var(--text)' }" @click="pickCat(c.id)">
          <span class="cat-tile" :style="{ background: isCur(c.id) ? 'var(--accent)' : 'var(--surface-2)', color: isCur(c.id) ? 'var(--on-accent)' : 'var(--muted)' }"><Icon :name="c.icon" :size="17" /></span>
          <span style="flex: 1; min-width: 0; line-height: 1.25">{{ c.label }}</span>
          <span class="num" style="font-size: 12px; font-weight: 600; color: var(--muted)">{{ c.items.length }}</span>
        </button>
        <div class="cat-head">Kategori</div>
        <button v-for="c in catDefs.cats" :key="c.id" class="catbtn" :aria-current="isCur(c.id)" :style="{ background: isCur(c.id) ? 'var(--accent-soft)' : 'transparent', color: isCur(c.id) ? 'var(--accent-text)' : 'var(--text)' }" @click="pickCat(c.id)">
          <span class="cat-tile" :style="{ background: isCur(c.id) ? 'var(--accent)' : 'var(--surface-2)', color: isCur(c.id) ? 'var(--on-accent)' : 'var(--muted)' }"><Icon :name="c.icon" :size="17" /></span>
          <span style="flex: 1; min-width: 0; line-height: 1.25">{{ c.label }}</span>
          <span class="num" style="font-size: 12px; font-weight: 600; color: var(--muted)">{{ c.items.length }}</span>
        </button>
      </nav>

      <section style="display: flex; flex-direction: column; gap: 12px; min-width: 0">
        <div class="menu-toolbar">
          <label style="display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 6px 0 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface)">
            <span style="color: var(--muted); display: inline-flex"><Icon name="search" :size="18" /></span>
            <span class="sr-only">Cari menu</span>
            <input v-model="q" placeholder="Cari menu di semua kategori…" style="flex: 1; border: 0; outline: 0; background: transparent; font-size: 15px; min-width: 0" />
            <button v-if="q" aria-label="Hapus pencarian" style="width: 40px; height: 40px; border: 0; border-radius: 10px; background: var(--surface-2); display: grid; place-items: center; flex: none" @click="q = ''"><Icon name="close" :size="16" /></button>
          </label>
          <div class="catchips">
            <button class="press" style="flex: none; min-height: 40px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--text); background: var(--surface); display: inline-flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13px" @click="showCatSheet = true"><Icon name="more" :size="16" />Kategori</button>
            <button v-for="c in catDefs.all" :key="c.id" class="press" :aria-current="isCur(c.id)" :style="{ flex: 'none', minHeight: '40px', padding: '0 14px', borderRadius: '999px', border: '1px solid ' + (isCur(c.id) ? 'var(--accent)' : 'var(--border)'), background: isCur(c.id) ? 'var(--accent)' : 'var(--surface)', color: isCur(c.id) ? 'var(--on-accent)' : 'var(--text)', fontWeight: 600, fontSize: '13px', whiteSpace: 'nowrap' }" @click="pickCat(c.id)">{{ c.label }}</button>
          </div>
        </div>
        <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px">
          <h2 style="margin: 0; font-size: 18px; font-weight: 700">{{ query ? 'Hasil pencarian' : curCat.label }}</h2>
          <span class="num" style="font-size: 13px; color: var(--muted)">{{ shown.length }} menu</span>
        </div>
        <p v-if="catalog.error" role="alert" style="color: var(--danger); font-weight: 600">{{ catalog.error }} <button class="btn" @click="catalog.load()">Coba lagi</button></p>
        <section v-for="sec in sections" :key="sec.id" style="display: flex; flex-direction: column; gap: 10px">
          <h3 v-if="sec.label" class="sec-label"><span class="sec-icon"><Icon :name="sec.icon" :size="17" /></span>{{ sec.label }}<span class="num sec-count">{{ sec.items.length }} menu</span></h3>
          <div class="menu-grid">
            <button
              v-for="p in sec.items"
              :key="p.id"
              class="hov press"
              :disabled="isOut(p)"
              :aria-label="(hasOpts(p) ? 'Pilih opsi ' : 'Tambah ') + p.name + ', ' + rp(p.price) + ', ' + stockText(p)"
              :style="{ position: 'relative', display: 'flex', flexDirection: 'column', textAlign: 'left', padding: '8px', gap: '8px', borderRadius: '16px', border: '2px solid ' + (cart.qtyOf(p.id) ? 'var(--accent)' : 'transparent'), background: 'var(--surface)', boxShadow: 'var(--shadow)', opacity: isOut(p) ? 0.5 : 1 }"
              @click="tap(p)"
            >
              <img v-if="p.imageUrl" :src="p.imageUrl" alt="" loading="lazy" style="width: 100%; aspect-ratio: 1 / 1; border-radius: 10px; object-fit: cover; background: var(--surface-2)" />
              <span v-else style="width: 100%; aspect-ratio: 1 / 1; border-radius: 10px; background: var(--accent-soft); color: var(--accent-text); display: grid; place-items: center; font-size: 26px; font-weight: 800; letter-spacing: -0.02em">{{ initials(p.name) }}</span>
              <span style="display: flex; flex-direction: column; gap: 2px; padding: 0 2px">
                <span style="font-weight: 600; font-size: 15px; line-height: 1.3">{{ p.name }}</span>
                <span class="num" style="font-weight: 700; color: var(--accent-text)">{{ rp(p.price) }}</span>
                <span class="num" style="font-size: 12px; font-weight: 600" :style="{ color: stockColor[stockState(p)] }">{{ p.stock !== null || isOut(p) ? stockText(p) : hasOpts(p) ? 'Bisa diatur' : 'Tersedia' }}</span>
              </span>
              <span v-if="cart.qtyOf(p.id)" class="num" style="position: absolute; top: 14px; right: 14px; min-width: 28px; height: 28px; padding: 0 8px; border-radius: 999px; background: var(--accent); color: var(--on-accent); font-weight: 700; font-size: 13px; display: grid; place-items: center; box-shadow: 0 1px 4px rgba(0,0,0,.25)">{{ cart.qtyOf(p.id) }}</span>
            </button>
          </div>
        </section>
        <p v-if="catalog.loaded && !shown.length" style="margin: 0; padding: 40px 0; text-align: center; color: var(--muted)">{{ query ? 'Menu tidak ditemukan. Coba kata lain.' : 'Belum ada menu di sini.' }}</p>
      </section>
    </div>

    <aside class="cart" :class="{ 'is-open': cartOpen }" aria-label="Pesanan">
      <div style="padding: 16px 18px 12px; display: flex; flex-direction: column; gap: 12px; border-bottom: 1px solid var(--border)">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">
          <div>
            <h2 style="margin: 0; font-size: 18px; font-weight: 700">Pesanan baru</h2>
            <div class="num" style="font-size: 13px; color: var(--muted)">Kasir {{ session.me?.user.name.split(' ')[0] }}</div>
          </div>
          <button class="only-mobile icon-btn" aria-label="Tutup pesanan" style="align-items: center; justify-content: center" @click="cartOpen = false"><Icon name="close" /></button>
        </div>
        <div role="radiogroup" aria-label="Jenis pesanan" style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; background: var(--surface-2); border-radius: 12px">
          <button v-for="t in (['DINE_IN', 'TAKE_AWAY'] as const)" :key="t" role="radio" :aria-checked="cart.orderType === t" :style="{ minHeight: '40px', borderRadius: '9px', border: 0, fontWeight: 600, background: cart.orderType === t ? 'var(--surface)' : 'transparent', color: cart.orderType === t ? 'var(--text)' : 'var(--muted)', boxShadow: cart.orderType === t ? '0 1px 3px rgba(0,0,0,.12)' : 'none' }" @click="cart.orderType = t">{{ t === 'DINE_IN' ? 'Dine-in' : 'Take away' }}</button>
        </div>
        <div v-if="cart.orderType === 'DINE_IN' && tables.length" style="display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 14px; color: var(--muted)">
          Meja
          <button class="press num" :style="{ minWidth: '120px', minHeight: '44px', padding: '0 14px', borderRadius: '10px', border: '1.5px solid ' + (cart.tableNo ? 'var(--accent)' : 'var(--border)'), background: cart.tableNo ? 'var(--accent-soft)' : 'var(--surface)', color: cart.tableNo ? 'var(--accent-text)' : 'var(--text)', fontWeight: 700, fontSize: '15px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }" @click="openTables">
            <Icon name="tables" :size="16" />{{ cart.tableNo ? 'Meja ' + cart.tableNo : 'Pilih meja' }}
          </button>
        </div>
        <label v-else-if="cart.orderType === 'DINE_IN'" style="display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 14px; color: var(--muted)">
          Nomor meja
          <input v-model="cart.tableNo" inputmode="numeric" maxlength="10" class="num" style="width: 88px; min-height: 40px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface); text-align: center; font-weight: 700; font-size: 16px" />
        </label>
      </div>
      <div style="flex: 1; overflow-y: auto; padding: 8px 18px; min-height: 150px">
        <div v-if="!cart.lines.length" style="padding: 36px 8px; text-align: center; color: var(--muted); display: flex; flex-direction: column; align-items: center; gap: 10px">
          <Icon name="bag" :size="36" :stroke="1.6" />
          <div style="font-size: 14px">Belum ada item. Ketuk menu untuk menambahkan.</div>
        </div>
        <div v-for="l in cart.lines" :key="l.key" style="display: flex; align-items: center; gap: 10px; padding: 12px 0; border-bottom: 1px solid var(--border)">
          <div style="flex: 1; min-width: 0">
            <div style="font-weight: 600; font-size: 14px; line-height: 1.3">{{ l.name }}</div>
            <div v-if="l.desc" style="font-size: 12px; color: var(--accent-text); font-weight: 600; line-height: 1.35">{{ l.desc }}</div>
            <div v-if="l.note" style="font-size: 12px; color: var(--muted); font-style: italic; line-height: 1.35">Catatan: {{ l.note }}</div>
            <div class="num" style="font-size: 13px; color: var(--muted)">{{ rp(l.unit) }}</div>
          </div>
          <div style="display: flex; align-items: center; gap: 4px; border: 1px solid var(--border); border-radius: 10px; padding: 2px">
            <button :aria-label="'Kurangi ' + l.name" style="width: 36px; height: 36px; border: 0; border-radius: 8px; background: transparent; font-size: 18px; font-weight: 600" @click="changeQty(l, l.qty - 1)">−</button>
            <span class="num" style="min-width: 22px; text-align: center; font-weight: 700">{{ l.qty }}</span>
            <button :aria-label="'Tambah ' + l.name" style="width: 36px; height: 36px; border: 0; border-radius: 8px; background: transparent; font-size: 18px; font-weight: 600" @click="changeQty(l, l.qty + 1)">+</button>
          </div>
          <div class="num" style="width: 84px; text-align: right; font-weight: 700; font-size: 14px">{{ rp(l.unit * l.qty) }}</div>
        </div>
      </div>
      <div style="padding: 14px 18px 18px; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 6px; background: var(--surface)">
        <div class="num" style="display: flex; justify-content: space-between; font-size: 14px; color: var(--muted)"><span>Subtotal ({{ cart.itemCount }} item)</span><span>{{ rp(cart.totals.subtotal) }}</span></div>
        <div v-if="cart.taxRate" class="num" style="display: flex; justify-content: space-between; font-size: 14px; color: var(--muted)"><span>Pajak resto {{ cart.taxRate }}%</span><span>{{ rp(cart.totals.tax) }}</span></div>
        <div class="num" style="display: flex; justify-content: space-between; align-items: baseline; margin-top: 4px"><span style="font-weight: 600">Total</span><span style="font-size: 24px; font-weight: 800; letter-spacing: -0.01em">{{ rp(cart.totals.total) }}</span></div>
        <div style="display: flex; gap: 8px; margin-top: 8px">
          <button :disabled="!cart.lines.length" aria-label="Kosongkan pesanan" class="press" :style="{ width: '52px', minHeight: '52px', borderRadius: '14px', border: '1px solid var(--border)', background: 'var(--surface)', display: 'grid', placeItems: 'center', opacity: cart.lines.length ? 1 : 0.45 }" @click="cart.clear()"><Icon name="trash" /></button>
          <button :disabled="!cart.lines.length" class="press num" :style="{ flex: 1, minHeight: '52px', borderRadius: '14px', border: 0, background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 700, fontSize: '16px', opacity: cart.lines.length ? 1 : 0.45 }" @click="openPay">Bayar {{ rp(cart.totals.total) }}</button>
        </div>
      </div>
    </aside>
  </div>

  <div v-if="cart.lines.length && !cartOpen" class="cartbar" style="position: fixed; left: 12px; right: 12px; bottom: 84px; z-index: 30">
    <button class="press num" style="width: 100%; min-height: 60px; padding: 0 18px; border-radius: 16px; border: 0; background: var(--accent); color: var(--on-accent); display: flex; align-items: center; justify-content: space-between; font-weight: 700; font-size: 16px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2)" @click="cartOpen = true">
      <span>Lihat pesanan · {{ nextLabel }}</span><span>{{ rp(cart.totals.total) }}</span>
    </button>
  </div>

  <Sheet v-if="showCatSheet" title="Semua kategori" :width="520" :z="58" @close="showCatSheet = false">
    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
      <button v-for="c in catDefs.all" :key="c.id" class="press" :aria-current="isCur(c.id)" :style="{ minHeight: '56px', borderRadius: '14px', border: '1.5px solid ' + (isCur(c.id) ? 'var(--accent)' : 'var(--border)'), background: isCur(c.id) ? 'var(--accent-soft)' : 'var(--surface)', color: isCur(c.id) ? 'var(--accent-text)' : 'var(--text)', display: 'flex', alignItems: 'center', gap: '10px', padding: '0 12px', textAlign: 'left', fontWeight: 600, fontSize: '14px' }" @click="pickCat(c.id)">
        <span class="cat-tile" :style="{ background: isCur(c.id) ? 'var(--accent)' : 'var(--surface-2)', color: isCur(c.id) ? 'var(--on-accent)' : 'var(--muted)' }"><Icon :name="c.icon" :size="17" /></span>
        <span style="flex: 1; min-width: 0">{{ c.label }}</span><span class="num" style="font-size: 12px; color: var(--muted)">{{ c.items.length }}</span>
      </button>
    </div>
  </Sheet>
  <Sheet v-if="showTables" title="Pilih meja" subtitle="Kuning = belum bayar · Biru = terisi tapi sudah lunas" :width="tableView === 'map' && hasMap ? 900 : 560" :z="62" @close="showTables = false">
    <div style="display: flex; flex-direction: column; gap: 14px">
      <div v-if="hasMap" role="tablist" aria-label="Tampilan meja" style="display: flex; gap: 4px; padding: 4px; border-radius: 12px; background: var(--surface-2); align-self: flex-start">
        <button role="tab" :aria-selected="tableView === 'grid'" class="press tv" :class="{ on: tableView === 'grid' }" @click="setTableView('grid')"><Icon name="all" :size="16" />Daftar</button>
        <button role="tab" :aria-selected="tableView === 'map'" class="press tv" :class="{ on: tableView === 'map' }" @click="setTableView('map')"><Icon name="map" :size="16" />Denah</button>
      </div>
      <template v-if="tableView === 'map' && hasMap">
        <section v-for="a in mapAreas" :key="a.name" style="display: flex; flex-direction: column; gap: 6px">
          <h3 style="margin: 0; font-size: 13px; font-weight: 800; color: var(--muted)">{{ a.name || 'Tanpa area' }}</h3>
          <FloorMap :tables="a.tables" :objects="a.objects" :picked="cart.tableNo" @pick="pickTable" />
        </section>
      </template>
      <template v-else>
        <section v-for="a in tableAreas" :key="a.name" style="display: flex; flex-direction: column; gap: 8px">
          <h3 style="margin: 0; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted)">{{ a.name }}</h3>
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 8px">
            <div v-for="t in a.items" :key="t.id" style="display: flex; flex-direction: column; gap: 4px">
              <button
                class="press num"
                :aria-pressed="cart.tableNo === t.name"
                :aria-label="'Meja ' + t.name + ', ' + tableHint(t)"
                :style="{ minHeight: '68px', borderRadius: '14px', border: '2px solid ' + (cart.tableNo === t.name ? 'var(--accent)' : t.openOrders ? 'var(--warn)' : t.occupied ? '#2563eb' : 'var(--border)'), background: cart.tableNo === t.name ? 'var(--accent)' : t.openOrders ? 'color-mix(in srgb, var(--warn) 14%, var(--surface))' : t.occupied ? 'color-mix(in srgb, #2563eb 12%, var(--surface))' : 'var(--surface)', color: cart.tableNo === t.name ? 'var(--on-accent)' : 'var(--text)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px' }"
                @click="pickTable(t)"
              >
                <span style="font-size: 20px; font-weight: 800">{{ t.name }}</span>
                <span style="font-size: 11px; font-weight: 600; opacity: 0.85">{{ tableHint(t) }}</span>
              </button>
              <button v-if="t.occupied && !t.openOrders" class="press" style="min-height: 32px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-2); font-size: 12px; font-weight: 700" :aria-label="'Kosongkan meja ' + t.name" @click="releaseTable(t)">Kosongkan</button>
            </div>
          </div>
        </section>
      </template>
      <p style="margin: 0; font-size: 13px; color: var(--muted)">Meja yang sudah lunas tetap terisi sampai ditekan "Kosongkan" (pelanggan sudah pergi). Bisa juga dari menu Meja.</p>
    </div>
  </Sheet>
  <OptionDialog v-if="optFor" :product="optFor" @close="optFor = null" @add="addFromDialog" />
  <PayDialog v-if="showPay" :total="cart.totals.total" :busy="paying" allow-save @close="showPay = false" @pay="submit" @save="submit()" />
  <ReceiptDialog v-if="receipt" :order="receipt" @close="receipt = null" @primary="receipt = null" />
</template>

<style scoped>
.cat-head { font-size: 11px; font-weight: 700; color: var(--muted); padding: 10px 10px 4px; text-transform: uppercase; letter-spacing: 0.05em; }
.sec-label { margin: 10px 0 0; display: flex; align-items: center; gap: 10px; font-size: 17px; font-weight: 800; letter-spacing: -0.01em; color: var(--text); padding: 10px 14px; border-radius: 12px; background: color-mix(in srgb, var(--accent) 10%, var(--bg)); border-left: 5px solid var(--accent); }
.sec-label .sec-icon { width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center; background: var(--accent); color: var(--on-accent); flex: none; }
.sec-label .sec-count { margin-left: auto; font-size: 13px; font-weight: 700; color: var(--muted); }
.tv { min-height: 40px; padding: 0 14px; border-radius: 9px; border: 0; background: transparent; color: var(--muted); font-weight: 700; font-size: 14px; display: inline-flex; align-items: center; gap: 6px; }
.tv.on { background: var(--surface); color: var(--text); box-shadow: var(--shadow); }
.cat-tile { width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center; flex: none; }
</style>
