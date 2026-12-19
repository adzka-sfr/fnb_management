<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import Toggle from '../components/Toggle.vue';
import ImageCropper from '../components/ImageCropper.vue';
import ProductPicker from '../components/ProductPicker.vue';
import { api } from '../lib/api';
import { initials, num, rp } from '../lib/format';
import { LOW_STOCK, stockColor, stockState, stockText } from '../lib/stock';
import { CATEGORY_ICONS } from '../lib/icons';
import type { Category, Product } from '../lib/types';
import { useCatalog } from '../stores/catalog';
import { useToast } from '../stores/toast';

const catalog = useCatalog();
const toast = useToast();
onMounted(() => catalog.load());

const selCat = ref<string>('all');
const q = ref('');
const noPhoto = ref(false);
const noPhotoCount = computed(() => catalog.data.products.filter((p) => !p.imageUrl).length);
const cats = computed(() => catalog.data.categories);
const list = computed(() => {
  const query = q.value.trim().toLowerCase();
  return catalog.data.products.filter((p) => (query ? p.name.toLowerCase().includes(query) : selCat.value === 'all' || p.categoryId === selCat.value) && (!noPhoto.value || !p.imageUrl));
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
interface PForm { id?: string; name: string; categoryId: string; priceTxt: string; isSignature: boolean; soldOut: boolean; imageUrl: string | null; track: boolean; stockTxt: string; lowTxt: string }
const pForm = ref<PForm | null>(null);
const file = ref<File | null>(null);
const preview = ref<string | null>(null);
const saving = ref(false);
function newProduct() {
  pForm.value = { name: '', categoryId: selCat.value !== 'all' ? selCat.value : cats.value[0]?.id ?? '', priceTxt: '', isSignature: false, soldOut: false, imageUrl: null, track: false, stockTxt: '', lowTxt: '' };
  file.value = null;
  preview.value = null;
}
function editProduct(p: Product) {
  pForm.value = { id: p.id, name: p.name, categoryId: p.categoryId, priceTxt: num(p.price), isSignature: p.isSignature, soldOut: p.soldOut, imageUrl: p.imageUrl, track: p.stock !== null, stockTxt: p.stock !== null ? String(p.stock) : '', lowTxt: p.lowStockAt != null ? String(p.lowStockAt) : '' };
  file.value = null;
  preview.value = p.imageUrl;
}
// Foto dipilih lalu dipotong persegi dulu supaya semua foto di kasir seragam.
const cropFile = ref<File | null>(null);
// Unggah cepat: klik foto/kotak foto di daftar, pilih foto, potong, langsung tersimpan tanpa membuka formulir.
const quickPhoto = ref<Product | null>(null);
const quickInput = ref<HTMLInputElement | null>(null);
function pickPhoto(p: Product) {
  quickPhoto.value = p;
  quickInput.value?.click();
}
function onFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (!f) return;
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return toast.err('Foto harus JPG, PNG, atau WEBP');
  if (f.size > 10 * 1024 * 1024) return toast.err('Ukuran foto maksimal 10 MB');
  cropFile.value = f;
}
async function onCropped(f: File, url: string) {
  cropFile.value = null;
  const p = quickPhoto.value;
  if (p) {
    quickPhoto.value = null;
    const form = new FormData();
    form.append('file', f);
    await run(() => api(`/catalog/products/${p.id}/image`, { form }), `Foto ${p.name} disimpan`);
    return;
  }
  file.value = f;
  preview.value = url;
}
function closeCrop() {
  cropFile.value = null;
  quickPhoto.value = null;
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
    const stock = f.track ? parseInt(f.stockTxt.replace(/\D/g, '') || '0', 10) : null;
    const lowStockAt = f.track && f.lowTxt.trim() ? parseInt(f.lowTxt.replace(/\D/g, '') || '0', 10) : null;
    const body = { name: f.name, categoryId: f.categoryId, price, isSignature: f.isSignature, soldOut: f.soldOut, stock, lowStockAt };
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
// ===== Pilih banyak menu sekaligus =====
const sel = ref(new Set<string>());
const allSel = computed(() => list.value.length > 0 && list.value.every((p) => sel.value.has(p.id)));
function toggleSel(id: string) {
  const s = new Set(sel.value);
  s.has(id) ? s.delete(id) : s.add(id);
  sel.value = s;
}
function toggleAll() {
  const s = new Set(sel.value);
  const on = !allSel.value;
  for (const p of list.value) on ? s.add(p.id) : s.delete(p.id);
  sel.value = s;
}
const moveTo = ref('');
async function bulk(patch: { isSignature?: boolean; soldOut?: boolean; categoryId?: string }, ids = [...sel.value]) {
  if (!ids.length) return;
  const msg = patch.categoryId
    ? `${ids.length} menu dipindah ke ${catName(patch.categoryId)}`
    : patch.isSignature !== undefined
      ? `${ids.length} menu ${patch.isSignature ? 'dijadikan' : 'dihapus dari'} Signature`
      : `${ids.length} menu ditandai ${patch.soldOut ? 'habis' : 'tersedia'}`;
  if (await run(() => api('/catalog/products/bulk', { method: 'PATCH', body: { ids, ...patch } }), msg)) {
    sel.value = new Set();
    moveTo.value = '';
  }
}

// Seret menu ke kategori di panel kiri untuk memindahkannya (laptop). Kalau menu yang diseret sedang dipilih, semua yang dipilih ikut pindah.
const dragIds = ref<string[]>([]);
const dropCat = ref('');
function onDragStart(p: Product, e: DragEvent) {
  dragIds.value = sel.value.has(p.id) ? [...sel.value] : [p.id];
  e.dataTransfer?.setData('text/plain', dragIds.value.join(','));
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}
function onDrop(catId: string) {
  const ids = dragIds.value.filter((id) => catalog.productById.get(id)?.categoryId !== catId);
  dropCat.value = '';
  dragIds.value = [];
  if (ids.length) bulk({ categoryId: catId }, ids);
}

// ===== Atur Signature sekaligus =====
const showSig = ref(false);
const sigBusy = ref(false);
async function saveSignature(ids: string[]) {
  const want = new Set(ids);
  const add = ids.filter((id) => !catalog.productById.get(id)?.isSignature);
  const remove = catalog.data.products.filter((p) => p.isSignature && !want.has(p.id)).map((p) => p.id);
  sigBusy.value = true;
  const ok = await run(async () => {
    if (add.length) await api('/catalog/products/bulk', { method: 'PATCH', body: { ids: add, isSignature: true } });
    if (remove.length) await api('/catalog/products/bulk', { method: 'PATCH', body: { ids: remove, isSignature: false } });
  }, `Signature diperbarui: ${ids.length} menu`);
  sigBusy.value = false;
  if (ok) showSig.value = false;
}
const sigCount = computed(() => catalog.data.products.filter((p) => p.isSignature).length);

async function quick(p: Product, patch: Partial<Product>) {
  await run(() => api(`/catalog/products/${p.id}`, { method: 'PATCH', body: patch }), patch.soldOut !== undefined ? (patch.soldOut ? `${p.name} ditandai habis` : `${p.name} tersedia lagi`) : undefined);
}
</script>

<template>
  <div class="page">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Daftar menu</h1>
        <p class="page-sub">Kelola kategori, menu, harga, dan foto. Centang beberapa menu untuk memindahkan kategori atau mengatur Signature sekaligus, atau seret menu ke kategori di kiri.</p>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button class="btn" @click="showSig = true"><Icon name="star" :size="18" />Atur Signature <span class="num" style="color: var(--muted)">{{ sigCount }}</span></button>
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
          <button
            class="pm-cat"
            style="flex: 1"
            :style="{ background: dropCat === c.id ? 'var(--accent)' : selCat === c.id ? 'var(--accent-soft)' : 'transparent', color: dropCat === c.id ? 'var(--on-accent)' : selCat === c.id ? 'var(--accent-text)' : 'var(--text)', outline: dragIds.length ? '1.5px dashed var(--border)' : 'none' }"
            @click="selCat = c.id; q = ''"
            @dragover.prevent="dropCat = c.id"
            @dragleave="dropCat === c.id && (dropCat = '')"
            @drop.prevent="onDrop(c.id)"
          >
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
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; color: var(--muted)">
          <button class="btn" :aria-pressed="noPhoto" :style="noPhoto ? { background: 'var(--accent-soft)', color: 'var(--accent-text)', borderColor: 'var(--accent)' } : {}" @click="noPhoto = !noPhoto">
            <Icon name="image" :size="16" />Tanpa foto <span class="num">{{ noPhotoCount }}</span>
          </button>
          <span>Klik foto menu untuk mengganti fotonya langsung.</span>
        </div>
        <input ref="quickInput" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" tabindex="-1" aria-hidden="true" @change="onFile" />
        <div class="card" style="overflow: hidden">
          <label v-if="list.length" style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border); background: var(--surface-2); font-size: 13px; font-weight: 600; color: var(--muted); cursor: pointer">
            <input type="checkbox" :checked="allSel" style="width: 20px; height: 20px; accent-color: var(--accent)" @change="toggleAll" />
            {{ sel.size ? sel.size + ' menu dipilih' : 'Pilih semua di daftar ini' }}
          </label>
          <div
            v-for="p in list"
            :key="p.id"
            draggable="true"
            style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border)"
            :style="{ background: sel.has(p.id) ? 'var(--accent-soft)' : 'transparent', opacity: dragIds.includes(p.id) ? 0.5 : 1 }"
            @dragstart="onDragStart(p, $event)"
            @dragend="dragIds = []; dropCat = ''"
          >
            <span class="hide-mobile" title="Seret ke kategori" style="color: var(--muted); cursor: grab; display: inline-flex"><Icon name="grip" :size="18" :stroke="3" /></span>
            <input type="checkbox" :checked="sel.has(p.id)" :aria-label="'Pilih ' + p.name" style="width: 20px; height: 20px; accent-color: var(--accent); flex: none" @change="toggleSel(p.id)" />
            <button class="pm-photo" :aria-label="(p.imageUrl ? 'Ganti foto ' : 'Unggah foto ') + p.name" :title="p.imageUrl ? 'Ganti foto' : 'Unggah foto'" @click="pickPhoto(p)">
              <img v-if="p.imageUrl" :src="p.imageUrl" alt="" />
              <span v-else class="pm-photo-empty"><Icon name="camera" :size="18" />{{ initials(p.name) }}</span>
              <span class="pm-photo-hover"><Icon name="camera" :size="18" /></span>
            </button>
            <button style="flex: 1; min-width: 0; text-align: left; border: 0; background: transparent; padding: 0" @click="editProduct(p)">
              <div style="font-weight: 600">{{ p.name }} <span v-if="p.isSignature" class="chip" style="background: var(--accent-soft); color: var(--accent-text); margin-left: 4px">★ Signature</span></div>
              <div class="num" style="font-size: 13px; color: var(--muted)">{{ rp(p.price) }} · {{ catName(p.categoryId) }}{{ p.groupIds.length ? ' · ' + p.groupIds.length + ' grup opsi' : '' }}<span v-if="p.stock !== null" :style="{ color: stockColor[stockState(p)], fontWeight: 600 }"> · {{ stockText(p) }}</span></div>
            </button>
            <span style="display: flex; flex-direction: column; align-items: center; font-size: 11px; font-weight: 600; color: var(--muted)">
              <Toggle :model-value="!p.soldOut" :label="'Tersedia: ' + p.name" @update:model-value="(v) => quick(p, { soldOut: !v })" />{{ p.soldOut ? 'Habis' : 'Tersedia' }}
            </span>
            <button class="icon-btn" :aria-label="'Ubah ' + p.name" @click="editProduct(p)"><Icon name="edit" :size="18" /></button>
          </div>
          <p v-if="!list.length" style="margin: 0; padding: 32px 16px; text-align: center; color: var(--muted)">{{ catalog.loading ? 'Memuat…' : noPhoto ? 'Semua menu di sini sudah punya foto.' : 'Belum ada menu di sini.' }}</p>
        </div>
      </section>
    </div>
  </div>

  <div v-if="sel.size" class="bulkbar" role="region" aria-label="Aksi untuk menu terpilih">
    <b class="num" style="white-space: nowrap">{{ sel.size }} dipilih</b>
    <select v-model="moveTo" class="input" style="min-height: 42px; width: auto; max-width: 200px" aria-label="Pindah ke kategori" @change="moveTo && bulk({ categoryId: moveTo })">
      <option value="" disabled>Pindah ke kategori…</option>
      <option v-for="c in cats" :key="c.id" :value="c.id">{{ c.name }}</option>
    </select>
    <button class="btn" @click="bulk({ isSignature: true })"><Icon name="star" :size="16" />Jadikan Signature</button>
    <button class="btn" @click="bulk({ isSignature: false })">Hapus Signature</button>
    <button class="btn" @click="bulk({ soldOut: true })">Tandai habis</button>
    <button class="btn" @click="bulk({ soldOut: false })">Tersedia</button>
    <button class="btn" aria-label="Batal pilih" @click="sel = new Set()"><Icon name="close" :size="16" /></button>
  </div>

  <ProductPicker v-if="showSig" title="Atur menu Signature" subtitle="Centang menu yang tampil di pintasan Signature kasir" :selected="catalog.data.products.filter((p) => p.isSignature).map((p) => p.id)" save-label="Simpan Signature" :busy="sigBusy" @close="showSig = false" @save="saveSignature" />
  <ImageCropper v-if="cropFile" :file="cropFile" @close="closeCrop" @done="onCropped" />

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
        <img v-if="preview" :src="preview" alt="Foto menu" style="width: 96px; height: 96px; aspect-ratio: 1 / 1; border-radius: 14px; object-fit: cover" />
        <span v-else style="width: 96px; height: 96px; border-radius: 14px; background: var(--surface-2); color: var(--muted); display: grid; place-items: center"><Icon name="image" :size="28" /></span>
        <div style="display: flex; flex-direction: column; gap: 8px">
          <label class="btn" style="cursor: pointer">{{ preview ? 'Ganti foto' : 'Pilih foto' }}<input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" @change="onFile" /></label>
          <button v-if="preview" type="button" class="btn btn-danger" @click="preview = null; file = null">Hapus foto</button>
          <span style="font-size: 12px; color: var(--muted)">JPG, PNG, atau WEBP. Foto dipotong persegi supaya seragam di kasir.</span>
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
        <span><b>Signature</b><br /><span style="font-size: 13px; color: var(--muted)">Tampil di pintasan Signature kasir</span></span>
        <Toggle v-model="pForm.isSignature" label="Signature" />
      </div>
      <div style="display: flex; align-items: center; justify-content: space-between">
        <span><b>Stok habis</b><br /><span style="font-size: 13px; color: var(--muted)">Menu tidak bisa dijual di kasir</span></span>
        <Toggle v-model="pForm.soldOut" label="Stok habis" />
      </div>
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
        <span><b>Lacak stok</b><br /><span style="font-size: 13px; color: var(--muted)">Stok berkurang otomatis saat terjual</span></span>
        <input v-if="pForm.track" v-model="pForm.stockTxt" class="input num" inputmode="numeric" aria-label="Jumlah stok" placeholder="0" style="width: 96px; text-align: center" />
        <Toggle v-model="pForm.track" label="Lacak stok" />
      </div>
      <label v-if="pForm.track" style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
        <span><b>Batas menipis</b><br /><span style="font-size: 13px; color: var(--muted)">Peringatan muncul bila stok sama atau di bawah angka ini. Kosong = {{ LOW_STOCK }}</span></span>
        <input v-model="pForm.lowTxt" class="input num" inputmode="numeric" aria-label="Batas stok menipis" :placeholder="String(LOW_STOCK)" style="width: 96px; text-align: center" />
      </label>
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
.pm-photo { position: relative; width: 52px; height: 52px; flex: none; padding: 0; border: 0; border-radius: 10px; overflow: hidden; background: var(--accent-soft); cursor: pointer; }
.pm-photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
.pm-photo-empty { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; color: var(--accent-text); font-weight: 800; font-size: 11px; border: 1.5px dashed var(--accent); border-radius: 10px; }
.pm-photo-hover { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(0, 0, 0, 0.45); color: #fff; opacity: 0; transition: opacity 0.15s; }
.pm-photo:hover .pm-photo-hover, .pm-photo:focus-visible .pm-photo-hover { opacity: 1; }
.pm-mini { width: 32px; height: 36px; border: 0; border-radius: 8px; background: transparent; color: var(--muted); display: grid; place-items: center; flex: none; }
.pm-mini:hover:not(:disabled) { background: var(--surface-2); }
.pm-mini:disabled { opacity: 0.3; }
.bulkbar { position: fixed; left: 50%; transform: translateX(-50%); bottom: 20px; z-index: 50; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: center; max-width: calc(100vw - 24px); padding: 10px 12px; border-radius: 16px; background: var(--surface); border: 1px solid var(--border); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2); }
.bulkbar .btn { min-height: 42px; padding: 0 12px; font-size: 14px; }
@media (max-width: 860px) { .pm-cols { grid-template-columns: 1fr; } .bulkbar { bottom: 84px; } }
</style>
