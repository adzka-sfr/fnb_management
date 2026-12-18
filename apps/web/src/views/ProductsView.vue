<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import Toggle from '../components/Toggle.vue';
import { api } from '../lib/api';
import { initials, num, rp } from '../lib/format';
import { CATEGORY_ICONS } from '../lib/icons';
import type { Category, Product } from '../lib/types';
import { useCatalog } from '../stores/catalog';
import { useToast } from '../stores/toast';

const catalog = useCatalog();
const toast = useToast();
onMounted(() => catalog.load());

const selCat = ref<string>('all');
const q = ref('');
const cats = computed(() => catalog.data.categories);
const list = computed(() => {
  const query = q.value.trim().toLowerCase();
  return catalog.data.products.filter((p) => (query ? p.name.toLowerCase().includes(query) : selCat.value === 'all' || p.categoryId === selCat.value));
});
const catName = (id: string) => cats.value.find((c) => c.id === id)?.name ?? '';

async function run(fn: () => Promise<unknown>, okMsg?: string) {
  try {
    await fn();
    if (okMsg) toast.ok(okMsg);
    await catalog.load();
    return true;
  } catch (e) {
    toast.err((e as Error).message);
    return false;
  }
}

// ===== Kategori =====
const catForm = ref<{ id?: string; name: string; icon: string } | null>(null);
function newCat() {
  catForm.value = { name: '', icon: 'cup' };
}
function editCat(c: Category) {
  catForm.value = { id: c.id, name: c.name, icon: c.icon };
}
async function saveCat() {
  const f = catForm.value!;
  const ok = await run(() => (f.id ? api(`/catalog/categories/${f.id}`, { method: 'PATCH', body: { name: f.name, icon: f.icon } }) : api('/catalog/categories', { body: { name: f.name, icon: f.icon } })), 'Kategori disimpan');
  if (ok) catForm.value = null;
}
async function deleteCat() {
  const f = catForm.value!;
  if (!f.id || !confirm(`Hapus kategori ${f.name}?`)) return;
  const ok = await run(() => api(`/catalog/categories/${f.id}`, { method: 'DELETE' }), 'Kategori dihapus');
  if (ok) {
    catForm.value = null;
    selCat.value = 'all';
  }
}
async function moveCat(i: number, dir: number) {
  const ids = cats.value.map((c) => c.id);
  const j = i + dir;
  if (j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await run(() => api('/catalog/categories/order', { method: 'PUT', body: { ids } }));
}

// ===== Produk =====
interface PForm { id?: string; name: string; categoryId: string; priceTxt: string; isFavorite: boolean; soldOut: boolean; imageUrl: string | null }
const pForm = ref<PForm | null>(null);
const file = ref<File | null>(null);
const preview = ref<string | null>(null);
const saving = ref(false);
function newProduct() {
  pForm.value = { name: '', categoryId: selCat.value !== 'all' ? selCat.value : cats.value[0]?.id ?? '', priceTxt: '', isFavorite: false, soldOut: false, imageUrl: null };
  file.value = null;
  preview.value = null;
}
function editProduct(p: Product) {
  pForm.value = { id: p.id, name: p.name, categoryId: p.categoryId, priceTxt: num(p.price), isFavorite: p.isFavorite, soldOut: p.soldOut, imageUrl: p.imageUrl };
  file.value = null;
  preview.value = p.imageUrl;
}
function onFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  if (f.size > 2 * 1024 * 1024) return toast.err('Ukuran foto maksimal 2 MB');
  file.value = f;
  preview.value = URL.createObjectURL(f);
}
function onPrice(e: Event) {
  const v = (e.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 9);
  pForm.value!.priceTxt = v ? num(parseInt(v, 10)) : '';
}
async function saveProduct() {
  const f = pForm.value!;
  const price = parseInt(f.priceTxt.replace(/\D/g, '') || '0', 10);
  if (!f.categoryId) return toast.err('Buat kategori dulu');
  saving.value = true;
  const ok = await run(async () => {
    const body = { name: f.name, categoryId: f.categoryId, price, isFavorite: f.isFavorite, soldOut: f.soldOut };
    const saved = f.id ? await api<Product>(`/catalog/products/${f.id}`, { method: 'PATCH', body }) : await api<Product>('/catalog/products', { body });
    if (file.value) {
      const form = new FormData();
      form.append('file', file.value);
      await api(`/catalog/products/${saved.id}/image`, { form });
    } else if (f.id && f.imageUrl && !preview.value) {
      await api(`/catalog/products/${saved.id}/image`, { method: 'DELETE' });
    }
  }, 'Menu disimpan');
  saving.value = false;
  if (ok) pForm.value = null;
}
async function deleteProduct() {
  const f = pForm.value!;
  if (!f.id || !confirm(`Hapus menu ${f.name}? Riwayat transaksi tetap tersimpan.`)) return;
  if (await run(() => api(`/catalog/products/${f.id}`, { method: 'DELETE' }), 'Menu dihapus')) pForm.value = null;
}
async function quick(p: Product, patch: Partial<Product>) {
  await run(() => api(`/catalog/products/${p.id}`, { method: 'PATCH', body: patch }), patch.soldOut !== undefined ? (patch.soldOut ? `${p.name} ditandai habis` : `${p.name} tersedia lagi`) : undefined);
}
</script>

<template>
  <div class="page">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Daftar menu</h1>
        <p class="page-sub">Kelola kategori, menu, harga, foto, dan tandai menu yang sedang habis.</p>
      </div>
      <div style="display: flex; gap: 8px">
        <button class="btn" @click="newCat"><Icon name="plus" :size="18" />Kategori</button>
        <button class="btn btn-primary" @click="newProduct"><Icon name="plus" :size="18" />Menu</button>
      </div>
    </div>

    <div class="pm-cols">
      <section class="card" style="padding: 8px; display: flex; flex-direction: column; gap: 2px">
        <button class="pm-cat" :style="{ background: selCat === 'all' ? 'var(--accent-soft)' : 'transparent', color: selCat === 'all' ? 'var(--accent-text)' : 'var(--text)' }" @click="selCat = 'all'; q = ''">
          <Icon name="all" :size="18" /><span style="flex: 1">Semua menu</span><span class="num" style="font-size: 12px; color: var(--muted)">{{ catalog.data.products.length }}</span>
        </button>
        <div v-for="(c, i) in cats" :key="c.id" style="display: flex; align-items: center; gap: 2px">
          <button class="pm-cat" style="flex: 1" :style="{ background: selCat === c.id ? 'var(--accent-soft)' : 'transparent', color: selCat === c.id ? 'var(--accent-text)' : 'var(--text)' }" @click="selCat = c.id; q = ''">
            <Icon :name="c.icon" :size="18" /><span style="flex: 1; min-width: 0">{{ c.name }}</span><span class="num" style="font-size: 12px; color: var(--muted)">{{ c.count }}</span>
          </button>
          <button class="pm-mini" :aria-label="'Naikkan ' + c.name" :disabled="i === 0" @click="moveCat(i, -1)"><Icon name="up" :size="16" /></button>
          <button class="pm-mini" :aria-label="'Turunkan ' + c.name" :disabled="i === cats.length - 1" @click="moveCat(i, 1)"><Icon name="down" :size="16" /></button>
          <button class="pm-mini" :aria-label="'Ubah ' + c.name" @click="editCat(c)"><Icon name="edit" :size="16" /></button>
        </div>
      </section>

      <section style="display: flex; flex-direction: column; gap: 12px; min-width: 0">
        <label style="display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface)">
          <span style="color: var(--muted); display: inline-flex"><Icon name="search" :size="18" /></span>
          <span class="sr-only">Cari menu</span>
          <input v-model="q" placeholder="Cari menu…" style="flex: 1; border: 0; outline: 0; background: transparent; font-size: 15px; min-width: 0" />
        </label>
        <div class="card" style="overflow: hidden">
          <div v-for="p in list" :key="p.id" style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border)">
            <img v-if="p.imageUrl" :src="p.imageUrl" alt="" style="width: 52px; height: 52px; border-radius: 10px; object-fit: cover; flex: none" />
            <span v-else style="width: 52px; height: 52px; border-radius: 10px; background: var(--accent-soft); color: var(--accent-text); display: grid; place-items: center; font-weight: 800; flex: none">{{ initials(p.name) }}</span>
            <button style="flex: 1; min-width: 0; text-align: left; border: 0; background: transparent; padding: 0" @click="editProduct(p)">
              <div style="font-weight: 600">{{ p.name }} <span v-if="p.isFavorite" title="Favorit" style="color: var(--warn)">★</span></div>
              <div class="num" style="font-size: 13px; color: var(--muted)">{{ rp(p.price) }} · {{ catName(p.categoryId) }}{{ p.groupIds.length ? ' · ' + p.groupIds.length + ' grup opsi' : '' }}</div>
            </button>
            <span style="display: flex; flex-direction: column; align-items: center; font-size: 11px; font-weight: 600; color: var(--muted)">
              <Toggle :model-value="!p.soldOut" :label="'Tersedia: ' + p.name" @update:model-value="(v) => quick(p, { soldOut: !v })" />{{ p.soldOut ? 'Habis' : 'Tersedia' }}
            </span>
            <button class="icon-btn" :aria-label="'Ubah ' + p.name" @click="editProduct(p)"><Icon name="edit" :size="18" /></button>
          </div>
          <p v-if="!list.length" style="margin: 0; padding: 32px 16px; text-align: center; color: var(--muted)">{{ catalog.loading ? 'Memuat…' : 'Belum ada menu di sini.' }}</p>
        </div>
      </section>
    </div>
  </div>

  <Sheet v-if="catForm" :title="catForm.id ? 'Ubah kategori' : 'Kategori baru'" :width="440" @close="catForm = null">
    <form id="cat-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="saveCat">
      <label class="field">Nama kategori<input v-model="catForm.name" class="input" required maxlength="80" /></label>
      <div class="field">
        Ikon
        <div style="display: flex; flex-wrap: wrap; gap: 8px">
          <button v-for="ic in CATEGORY_ICONS" :key="ic" type="button" :aria-pressed="catForm.icon === ic" :aria-label="'Ikon ' + ic" :style="{ width: '46px', height: '46px', borderRadius: '12px', border: '2px solid ' + (catForm.icon === ic ? 'var(--accent)' : 'var(--border)'), background: catForm.icon === ic ? 'var(--accent-soft)' : 'var(--surface)', display: 'grid', placeItems: 'center' }" @click="catForm.icon = ic"><Icon :name="ic" /></button>
        </div>
      </div>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px">
        <button v-if="catForm.id" class="btn btn-danger" @click="deleteCat">Hapus</button>
        <div style="flex: 1" />
        <button class="btn" @click="catForm = null">Batal</button>
        <button class="btn btn-primary" type="submit" form="cat-form">Simpan</button>
      </div>
    </template>
  </Sheet>

  <Sheet v-if="pForm" :title="pForm.id ? 'Ubah menu' : 'Menu baru'" :width="480" @close="pForm = null">
    <form id="p-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="saveProduct">
      <div style="display: flex; gap: 14px; align-items: center">
        <img v-if="preview" :src="preview" alt="Foto menu" style="width: 96px; height: 96px; border-radius: 14px; object-fit: cover" />
        <span v-else style="width: 96px; height: 96px; border-radius: 14px; background: var(--surface-2); color: var(--muted); display: grid; place-items: center"><Icon name="image" :size="28" /></span>
        <div style="display: flex; flex-direction: column; gap: 8px">
          <label class="btn" style="cursor: pointer">{{ preview ? 'Ganti foto' : 'Pilih foto' }}<input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" @change="onFile" /></label>
          <button v-if="preview" type="button" class="btn btn-danger" @click="preview = null; file = null">Hapus foto</button>
          <span style="font-size: 12px; color: var(--muted)">JPG, PNG, atau WEBP, maks. 2 MB</span>
        </div>
      </div>
      <label class="field">Nama menu<input v-model="pForm.name" class="input" required maxlength="120" /></label>
      <label class="field">
        Kategori
        <select v-model="pForm.categoryId" class="input" required>
          <option v-for="c in cats" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
      </label>
      <label class="field">Harga (Rp)<input :value="pForm.priceTxt" class="input num" inputmode="numeric" required placeholder="0" @input="onPrice" /></label>
      <div style="display: flex; align-items: center; justify-content: space-between; border-top: 1px solid var(--border); padding-top: 8px">
        <span><b>Favorit</b><br /><span style="font-size: 13px; color: var(--muted)">Tampil di pintasan Favorit kasir</span></span>
        <Toggle v-model="pForm.isFavorite" label="Favorit" />
      </div>
      <div style="display: flex; align-items: center; justify-content: space-between">
        <span><b>Stok habis</b><br /><span style="font-size: 13px; color: var(--muted)">Menu tidak bisa dijual di kasir</span></span>
        <Toggle v-model="pForm.soldOut" label="Stok habis" />
      </div>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px">
        <button v-if="pForm.id" class="btn btn-danger" @click="deleteProduct">Hapus</button>
        <div style="flex: 1" />
        <button class="btn" @click="pForm = null">Batal</button>
        <button class="btn btn-primary" type="submit" form="p-form" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button>
      </div>
    </template>
  </Sheet>
</template>

<style scoped>
.pm-cols { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 16px; align-items: start; }
.pm-cat { min-height: 44px; border: 0; border-radius: 10px; display: flex; align-items: center; gap: 10px; padding: 0 10px; text-align: left; font-weight: 600; font-size: 14px; min-width: 0; }
.pm-cat:hover { background: var(--surface-2) !important; }
.pm-mini { width: 32px; height: 36px; border: 0; border-radius: 8px; background: transparent; color: var(--muted); display: grid; place-items: center; flex: none; }
.pm-mini:hover:not(:disabled) { background: var(--surface-2); }
.pm-mini:disabled { opacity: 0.3; }
@media (max-width: 860px) { .pm-cols { grid-template-columns: 1fr; } }
</style>
