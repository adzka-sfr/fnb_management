<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Toggle from '../components/Toggle.vue';
import { api } from '../lib/api';
import { initials } from '../lib/format';
import { LOW_STOCK, stockColor, stockState, stockText } from '../lib/stock';
import { useLive } from '../lib/realtime';
import type { Product } from '../lib/types';
import { useCatalog } from '../stores/catalog';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

const catalog = useCatalog();
const s = useSession();
const toast = useToast();
onMounted(() => catalog.load());
// stok berubah di perangkat lain (terjual/dibatalkan/diubah pemilik): muat ulang langsung
useLive(['stock', 'catalog'], () => catalog.load(true));
const canEdit = computed(() => s.isOwner);

const q = ref('');
const filter = ref<'all' | 'tracked' | 'low' | 'out'>('all');
const FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'tracked', label: 'Dilacak' },
  { id: 'low', label: 'Menipis' },
  { id: 'out', label: 'Habis' },
] as const;
const counts = computed(() => {
  const c = { all: 0, tracked: 0, low: 0, out: 0 };
  for (const p of catalog.data.products) {
    const st = stockState(p);
    c.all++;
    if (p.stock !== null) c.tracked++;
    if (st === 'low') c.low++;
    if (st === 'out') c.out++;
  }
  return c;
});
const groups = computed(() => {
  const query = q.value.trim().toLowerCase();
  const match = (p: Product) => {
    if (query && !p.name.toLowerCase().includes(query)) return false;
    const st = stockState(p);
    if (filter.value === 'tracked') return p.stock !== null;
    if (filter.value === 'low') return st === 'low';
    if (filter.value === 'out') return st === 'out';
    return true;
  };
  return catalog.data.categories
    .map((c) => ({ cat: c, items: catalog.data.products.filter((p) => p.categoryId === c.id && match(p)) }))
    .filter((g) => g.items.length);
});

const drafts = ref<Record<string, string>>({});
async function setStock(p: Product, body: { stock?: number | null; delta?: number; lowStockAt?: number | null }) {
  try {
    const r = await api<{ items: { id: string; stock: number | null; lowStockAt: number | null }[] }>('/catalog/stock', { method: 'PATCH', body: { items: [{ id: p.id, ...body }] } });
    const row = r.items.find((x) => x.id === p.id);
    if (row) {
      p.stock = row.stock;
      p.lowStockAt = row.lowStockAt;
    }
    delete drafts.value[p.id];
  } catch (e) {
    toast.err((e as Error).message);
  }
}
function commit(p: Product) {
  const raw = drafts.value[p.id];
  if (raw === undefined) return;
  const n = parseInt(raw.replace(/\D/g, '') || '0', 10);
  if (n !== p.stock) setStock(p, { stock: n });
  else delete drafts.value[p.id];
}
// batas menipis per menu: kosong = bawaan
const lowDrafts = ref<Record<string, string>>({});
function commitLow(p: Product) {
  const raw = lowDrafts.value[p.id];
  if (raw === undefined) return;
  delete lowDrafts.value[p.id];
  const v = raw.trim() === '' ? null : parseInt(raw.replace(/\D/g, '') || '0', 10);
  if (v !== p.lowStockAt) setStock(p, { lowStockAt: v });
}
function track(p: Product, on: boolean) {
  setStock(p, { stock: on ? 0 : null });
}
</script>

<template>
  <div class="page" style="max-width: 1000px">
    <div>
      <h1 class="page-title">Stok menu</h1>
      <p class="page-sub">{{ canEdit ? 'Isi jumlah stok menu yang siap dijual. Stok berkurang otomatis saat terjual dan kembali saat pesanan dibatalkan.' : 'Jumlah stok menu yang siap dijual. Hanya pemilik yang bisa mengubahnya.' }}</p>
    </div>
    <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center">
      <label style="flex: 1; min-width: 220px; display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface)">
        <span style="color: var(--muted); display: inline-flex"><Icon name="search" :size="18" /></span>
        <span class="sr-only">Cari menu</span>
        <input v-model="q" placeholder="Cari menu…" style="flex: 1; border: 0; outline: 0; background: transparent; font-size: 15px; min-width: 0" />
      </label>
      <div role="radiogroup" aria-label="Saring stok" style="display: flex; gap: 6px; flex-wrap: wrap">
        <button v-for="f in FILTERS" :key="f.id" role="radio" :aria-checked="filter === f.id" class="press" :style="{ minHeight: '44px', padding: '0 14px', borderRadius: '999px', border: '1px solid ' + (filter === f.id ? 'var(--accent)' : 'var(--border)'), background: filter === f.id ? 'var(--accent)' : 'var(--surface)', color: filter === f.id ? 'var(--on-accent)' : 'var(--text)', fontWeight: 600, fontSize: '14px' }" @click="filter = f.id">
          {{ f.label }} <span class="num" style="opacity: 0.8">{{ counts[f.id] }}</span>
        </button>
      </div>
    </div>

    <section v-for="g in groups" :key="g.cat.id" class="card" style="overflow: hidden">
      <h2 style="margin: 0; padding: 12px 16px; font-size: 13px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; background: var(--surface-2); display: flex; align-items: center; gap: 8px"><Icon :name="g.cat.icon" :size="16" />{{ g.cat.name }}</h2>
      <div v-for="p in g.items" :key="p.id" style="display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-top: 1px solid var(--border); flex-wrap: wrap">
        <img v-if="p.imageUrl" :src="p.imageUrl" alt="" style="width: 44px; height: 44px; border-radius: 10px; object-fit: cover; flex: none" />
        <span v-else style="width: 44px; height: 44px; border-radius: 10px; background: var(--accent-soft); color: var(--accent-text); display: grid; place-items: center; font-weight: 800; font-size: 13px; flex: none">{{ initials(p.name) }}</span>
        <div style="flex: 1; min-width: 160px">
          <div style="font-weight: 600">{{ p.name }}</div>
          <div style="font-size: 13px; font-weight: 600" :style="{ color: stockColor[stockState(p)] }">{{ p.soldOut ? 'Ditandai habis di Daftar menu' : stockText(p) }}</div>
        </div>
        <template v-if="canEdit">
          <div v-if="p.stock !== null" style="display: flex; align-items: center; gap: 4px; border: 1px solid var(--border); border-radius: 12px; padding: 2px">
            <button :aria-label="'Kurangi stok ' + p.name" style="width: 40px; height: 40px; border: 0; border-radius: 10px; background: transparent; font-size: 20px; font-weight: 600" @click="setStock(p, { delta: -1 })">−</button>
            <input
              :value="drafts[p.id] ?? String(p.stock)"
              :aria-label="'Jumlah stok ' + p.name"
              inputmode="numeric"
              class="num"
              style="width: 64px; height: 40px; border: 0; background: var(--surface-2); border-radius: 8px; text-align: center; font-weight: 700; font-size: 16px"
              @input="drafts[p.id] = ($event.target as HTMLInputElement).value"
              @keydown.enter="commit(p)"
              @blur="commit(p)"
            />
            <button :aria-label="'Tambah stok ' + p.name" style="width: 40px; height: 40px; border: 0; border-radius: 10px; background: transparent; font-size: 20px; font-weight: 600" @click="setStock(p, { delta: 1 })">+</button>
          </div>
          <label v-if="p.stock !== null" style="display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 11px; font-weight: 600; color: var(--muted)">
            <input
              :value="lowDrafts[p.id] ?? (p.lowStockAt ?? '')"
              :placeholder="String(LOW_STOCK)"
              :aria-label="'Batas menipis ' + p.name + ', kosong = bawaan ' + LOW_STOCK"
              inputmode="numeric"
              class="num"
              style="width: 56px; height: 40px; border: 1px solid var(--border); background: var(--surface); border-radius: 10px; text-align: center; font-weight: 700; font-size: 15px"
              @input="lowDrafts[p.id] = ($event.target as HTMLInputElement).value"
              @keydown.enter="commitLow(p)"
              @blur="commitLow(p)"
            />Batas menipis
          </label>
          <span style="display: flex; flex-direction: column; align-items: center; font-size: 11px; font-weight: 600; color: var(--muted)">
            <Toggle :model-value="p.stock !== null" :label="'Lacak stok ' + p.name" @update:model-value="(v) => track(p, v)" />Lacak
          </span>
        </template>
        <span v-else class="num" style="min-width: 56px; text-align: right; font-size: 20px; font-weight: 800" :style="{ color: stockColor[stockState(p)] }">{{ p.stock ?? '–' }}</span>
      </div>
    </section>
    <p v-if="catalog.loaded && !groups.length" style="margin: 0; padding: 32px; text-align: center; color: var(--muted)">Tidak ada menu yang cocok.</p>
    <p style="margin: 0; font-size: 13px; color: var(--muted)">Menu yang stoknya tidak dilacak selalu bisa dijual (kecuali ditandai habis). Stok dianggap menipis bila sama atau di bawah "Batas menipis" menu itu (kosong = bawaan {{ LOW_STOCK }}).</p>
  </div>
</template>
