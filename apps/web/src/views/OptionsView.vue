<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import ProductPicker from '../components/ProductPicker.vue';
import { api } from '../lib/api';
import { num, rp } from '../lib/format';
import type { ModGroup, Product } from '../lib/types';
import { useCatalog } from '../stores/catalog';
import { useToast } from '../stores/toast';

const catalog = useCatalog();
const toast = useToast();
onMounted(() => catalog.load());
const groups = computed(() => catalog.data.modifierGroups);
const q = ref('');
const products = computed(() => {
  const s = q.value.trim().toLowerCase();
  return catalog.data.products.filter((p) => !s || p.name.toLowerCase().includes(s));
});

async function toggle(p: Product, gid: string) {
  const has = p.groupIds.includes(gid);
  const next = has ? p.groupIds.filter((x) => x !== gid) : [...p.groupIds, gid];
  p.groupIds = next; // tampil langsung
  try {
    await api(`/catalog/products/${p.id}/modifier-groups`, { method: 'PUT', body: { groupIds: next } });
    await catalog.load();
  } catch (e) {
    toast.err((e as Error).message);
    await catalog.load();
  }
}

// Pasang satu grup ke banyak menu sekaligus
const assignFor = ref<ModGroup | null>(null);
const assignBusy = ref(false);
async function saveAssign(ids: string[]) {
  const g = assignFor.value!;
  assignBusy.value = true;
  try {
    await api(`/catalog/modifier-groups/${g.id}/products`, { method: 'PUT', body: { productIds: ids } });
    toast.ok(`${g.name} dipasang di ${ids.length} menu`);
    assignFor.value = null;
    await catalog.load();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    assignBusy.value = false;
  }
}

interface GForm { id?: string; name: string; multi: boolean; options: { name: string; priceTxt: string }[] }
const form = ref<GForm | null>(null);
function newGroup() {
  form.value = { name: '', multi: false, options: [{ name: '', priceTxt: '' }, { name: '', priceTxt: '' }] };
}
function editGroup(g: ModGroup) {
  form.value = { id: g.id, name: g.name, multi: g.multi, options: g.options.map((o) => ({ name: o.name, priceTxt: o.price ? num(o.price) : '' })) };
}
function onPrice(i: number, e: Event) {
  const v = (e.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 8);
  form.value!.options[i].priceTxt = v ? num(parseInt(v, 10)) : '';
}
async function save() {
  const f = form.value!;
  const options = f.options.filter((o) => o.name.trim()).map((o) => ({ name: o.name.trim(), price: parseInt(o.priceTxt.replace(/\D/g, '') || '0', 10) }));
  if (!options.length) return toast.err('Isi minimal satu pilihan');
  try {
    const body = { name: f.name, multi: f.multi, options };
    if (f.id) await api(`/catalog/modifier-groups/${f.id}`, { method: 'PUT', body });
    else await api('/catalog/modifier-groups', { body });
    toast.ok('Grup opsi disimpan');
    form.value = null;
    await catalog.load();
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function remove() {
  const f = form.value!;
  if (!f.id || !confirm(`Hapus grup ${f.name}? Grup ini juga dilepas dari semua menu.`)) return;
  try {
    await api(`/catalog/modifier-groups/${f.id}`, { method: 'DELETE' });
    toast.ok('Grup opsi dihapus');
    form.value = null;
    await catalog.load();
  } catch (e) {
    toast.err((e as Error).message);
  }
}
</script>

<template>
  <div class="page" style="max-width: 1200px">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Opsi menu</h1>
        <p class="page-sub">Buat grup pilihan seperti gula, es, dan ukuran, lalu pasang ke menu yang membutuhkannya.</p>
      </div>
      <button class="btn btn-primary" @click="newGroup"><Icon name="plus" :size="18" />Grup opsi</button>
    </div>
    <div class="sum-cols" style="grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr)">
      <section style="display: flex; flex-direction: column; gap: 10px">
        <h2 style="margin: 0; font-size: 16px; font-weight: 700">Grup opsi</h2>
        <div v-for="g in groups" :key="g.id" class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; text-align: left">
          <div style="display: flex; justify-content: space-between; gap: 8px; align-items: baseline; width: 100%"><span style="font-weight: 700">{{ g.name }}</span><span style="font-size: 12px; color: var(--muted)">Dipakai {{ g.usedBy }} menu</span></div>
          <div style="font-size: 12px; font-weight: 600; color: var(--accent-text)">{{ g.multi ? 'Opsional, boleh lebih dari satu' : 'Wajib pilih satu' }}</div>
          <div style="display: flex; flex-wrap: wrap; gap: 6px">
            <span v-for="o in g.options" :key="o.id" class="num" style="padding: 4px 10px; border-radius: 8px; background: var(--surface-2); font-size: 13px">{{ o.name }} <span style="color: var(--muted)">{{ o.price ? '+' + rp(o.price) : 'Gratis' }}</span></span>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 4px">
            <button class="btn btn-primary" style="min-height: 40px" @click="assignFor = g"><Icon name="checks" :size="16" />Pilih menu</button>
            <button class="btn" style="min-height: 40px" @click="editGroup(g)"><Icon name="edit" :size="16" />Ubah</button>
          </div>
        </div>
        <p v-if="!groups.length" style="color: var(--muted)">Belum ada grup opsi.</p>
      </section>
      <section class="card" style="overflow: hidden">
        <div style="padding: 16px 16px 10px; display: flex; flex-direction: column; gap: 10px">
          <div>
            <h2 style="margin: 0; font-size: 16px; font-weight: 700">Per menu</h2>
            <p style="margin: 4px 0 0; font-size: 13px; color: var(--muted)">Ketuk nama grup untuk memasang atau melepasnya dari satu menu. Untuk banyak menu sekaligus, pakai tombol "Pilih menu" di grupnya.</p>
          </div>
          <input v-model="q" class="input" placeholder="Cari menu…" aria-label="Cari menu" />
        </div>
        <div v-for="p in products" :key="p.id" style="padding: 10px 16px; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 8px">
          <div style="display: flex; justify-content: space-between; gap: 8px"><span style="font-weight: 600; font-size: 14px">{{ p.name }}</span><span style="font-size: 12px; color: var(--muted)">{{ p.groupIds.length ? p.groupIds.length + ' grup' : 'Tanpa opsi' }}</span></div>
          <div style="display: flex; flex-wrap: wrap; gap: 6px">
            <button v-for="g in groups" :key="g.id" :aria-pressed="p.groupIds.includes(g.id)" :style="{ minHeight: '34px', padding: '0 12px', borderRadius: '999px', border: '1.5px solid ' + (p.groupIds.includes(g.id) ? 'var(--accent)' : 'var(--border)'), background: p.groupIds.includes(g.id) ? 'var(--accent-soft)' : 'var(--surface)', color: p.groupIds.includes(g.id) ? 'var(--accent-text)' : 'var(--muted)', fontSize: '12px', fontWeight: 600 }" @click="toggle(p, g.id)">{{ g.name }}</button>
          </div>
        </div>
      </section>
    </div>
  </div>

  <ProductPicker v-if="assignFor" :title="'Pasang ' + assignFor.name" subtitle="Centang menu yang memakai grup opsi ini" :selected="catalog.data.products.filter((p) => p.groupIds.includes(assignFor!.id)).map((p) => p.id)" save-label="Simpan" :busy="assignBusy" @close="assignFor = null" @save="saveAssign" />

  <Sheet v-if="form" :title="form.id ? 'Ubah grup opsi' : 'Grup opsi baru'" :width="500" @close="form = null">
    <form id="g-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="save">
      <label class="field">Nama grup<input v-model="form.name" class="input" required maxlength="60" placeholder="Contoh: Level gula" /></label>
      <div role="radiogroup" aria-label="Aturan pilihan" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
        <button v-for="m in [false, true]" :key="String(m)" type="button" role="radio" :aria-checked="form.multi === m" :style="{ minHeight: '56px', padding: '8px 12px', borderRadius: '12px', border: '2px solid ' + (form.multi === m ? 'var(--accent)' : 'var(--border)'), background: form.multi === m ? 'var(--accent-soft)' : 'var(--surface)', textAlign: 'left', fontWeight: 600, fontSize: '14px' }" @click="form.multi = m">
          {{ m ? 'Opsional' : 'Wajib pilih satu' }}<br /><span style="font-weight: 500; font-size: 12px; color: var(--muted)">{{ m ? 'Boleh pilih lebih dari satu' : 'Pilihan pertama jadi bawaan' }}</span>
        </button>
      </div>
      <div class="field">
        Pilihan
        <div v-for="(o, i) in form.options" :key="i" style="display: flex; gap: 8px; align-items: center">
          <input v-model="o.name" class="input" style="flex: 1.4" maxlength="60" :aria-label="'Nama pilihan ' + (i + 1)" placeholder="Nama pilihan" />
          <input :value="o.priceTxt" class="input num" style="flex: 1" inputmode="numeric" :aria-label="'Harga tambahan pilihan ' + (i + 1)" placeholder="+Rp 0" @input="onPrice(i, $event)" />
          <button type="button" class="icon-btn" :aria-label="'Hapus pilihan ' + (i + 1)" @click="form.options.splice(i, 1)"><Icon name="close" :size="18" /></button>
        </div>
        <button type="button" class="btn" style="align-self: flex-start" @click="form.options.push({ name: '', priceTxt: '' })"><Icon name="plus" :size="18" />Tambah pilihan</button>
      </div>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px">
        <button v-if="form.id" class="btn btn-danger" @click="remove">Hapus</button>
        <div style="flex: 1" />
        <button class="btn" @click="form = null">Batal</button>
        <button class="btn btn-primary" type="submit" form="g-form">Simpan</button>
      </div>
    </template>
  </Sheet>
</template>
