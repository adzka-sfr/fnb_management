<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import Toggle from '../components/Toggle.vue';
import { api } from '../lib/api';
import { rp } from '../lib/format';
import type { DiningTable } from '../lib/types';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

const s = useSession();
const toast = useToast();
const tables = ref<DiningTable[]>([]);
const loaded = ref(false);
const canEdit = computed(() => s.isOwner);

async function load() {
  try {
    tables.value = await api<DiningTable[]>('/tables');
    loaded.value = true;
  } catch (e) {
    toast.err((e as Error).message);
  }
}
onMounted(load);

const areas = computed(() => {
  const map = new Map<string, DiningTable[]>();
  for (const t of tables.value) {
    const k = t.area || 'Tanpa area';
    map.set(k, [...(map.get(k) ?? []), t]);
  }
  return [...map.entries()].map(([name, items]) => ({ name, items }));
});
const areaNames = computed(() => [...new Set(tables.value.map((t) => t.area).filter((a): a is string => !!a))]);
const activeCount = computed(() => tables.value.filter((t) => t.active).length);
const busyCount = computed(() => tables.value.filter((t) => t.openOrders).length);

// ===== Tambah / ubah satu meja =====
interface Form { id?: string; name: string; area: string; seats: string; active: boolean }
const form = ref<Form | null>(null);
const saving = ref(false);
function add() {
  form.value = { name: '', area: areaNames.value[0] ?? '', seats: '', active: true };
}
function edit(t: DiningTable) {
  if (!canEdit.value) return;
  form.value = { id: t.id, name: t.name, area: t.area ?? '', seats: t.seats ? String(t.seats) : '', active: t.active };
}
async function save() {
  const f = form.value!;
  const seats = f.seats ? parseInt(f.seats, 10) : null;
  saving.value = true;
  try {
    const body = { name: f.name.trim(), area: f.area.trim(), seats };
    if (f.id) await api(`/tables/${f.id}`, { method: 'PATCH', body: { ...body, active: f.active } });
    else await api('/tables', { body });
    toast.ok(`Meja ${body.name} disimpan`);
    form.value = null;
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}
async function remove() {
  const f = form.value!;
  if (!f.id || !confirm(`Hapus meja ${f.name}? Riwayat pesanan tetap menyimpan nomor mejanya.`)) return;
  try {
    await api(`/tables/${f.id}`, { method: 'DELETE' });
    toast.ok(`Meja ${f.name} dihapus`);
    form.value = null;
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function toggleActive(t: DiningTable, v: boolean) {
  try {
    await api(`/tables/${t.id}`, { method: 'PATCH', body: { active: v } });
    t.active = v;
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function move(t: DiningTable, dir: number) {
  const ids = tables.value.map((x) => x.id);
  const i = ids.indexOf(t.id);
  const j = i + dir;
  if (j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  try {
    await api('/tables/order', { method: 'PUT', body: { ids } });
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  }
}

// ===== Buat banyak meja sekaligus =====
const range = ref<{ prefix: string; from: string; to: string; area: string; seats: string } | null>(null);
function addRange() {
  const nums = tables.value.map((t) => parseInt(t.name, 10)).filter((n) => !Number.isNaN(n));
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  range.value = { prefix: '', from: String(next), to: String(next + 9), area: areaNames.value[0] ?? '', seats: '' };
}
const rangePreview = computed(() => {
  const r = range.value;
  if (!r) return '';
  const a = parseInt(r.from, 10);
  const b = parseInt(r.to, 10);
  if (!a || !b || b < a) return 'Isi nomor awal dan akhir';
  return `Akan dibuat ${b - a + 1} meja: ${r.prefix}${a}${b > a ? ` sampai ${r.prefix}${b}` : ''}`;
});
async function saveRange() {
  const r = range.value!;
  saving.value = true;
  try {
    const res = await api<{ created: number; skipped: number }>('/tables/range', {
      body: { prefix: r.prefix.trim(), from: parseInt(r.from, 10), to: parseInt(r.to, 10), area: r.area.trim(), seats: r.seats ? parseInt(r.seats, 10) : null },
    });
    toast.ok(`${res.created} meja dibuat${res.skipped ? `, ${res.skipped} sudah ada dan dilewati` : ''}`);
    range.value = null;
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page" style="max-width: 1100px">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Meja</h1>
        <p class="page-sub">{{ canEdit ? 'Buat daftar nomor meja outlet. Kasir memilih meja dari daftar ini untuk pesanan dine-in.' : 'Daftar meja outlet dan meja yang sedang terisi.' }}</p>
      </div>
      <div v-if="canEdit" style="display: flex; gap: 8px; flex-wrap: wrap">
        <button class="btn" @click="addRange"><Icon name="plus" :size="18" />Banyak meja</button>
        <button class="btn btn-primary" @click="add"><Icon name="plus" :size="18" />Meja</button>
      </div>
    </div>
    <div v-if="tables.length" style="display: flex; gap: 8px; flex-wrap: wrap">
      <span class="badge-soft num">{{ activeCount }} meja aktif</span>
      <span class="chip num" style="background: var(--surface-2); color: var(--warn); padding: 5px 12px">{{ busyCount }} terisi (belum dibayar)</span>
    </div>

    <section v-for="a in areas" :key="a.name" style="display: flex; flex-direction: column; gap: 10px">
      <h2 style="margin: 4px 0 0; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--accent-text)">{{ a.name }} <span class="num" style="color: var(--muted)">{{ a.items.length }}</span></h2>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px">
        <div v-for="t in a.items" :key="t.id" class="card" style="padding: 12px; display: flex; flex-direction: column; gap: 6px" :style="{ opacity: t.active ? 1 : 0.55, borderColor: t.openOrders ? 'var(--warn)' : 'var(--border)' }">
          <button style="border: 0; background: transparent; padding: 0; text-align: left; display: flex; flex-direction: column; gap: 2px" :style="{ cursor: canEdit ? 'pointer' : 'default' }" :aria-label="'Ubah meja ' + t.name" @click="edit(t)">
            <span style="font-size: 12px; color: var(--muted); font-weight: 600">Meja</span>
            <span class="num" style="font-size: 26px; font-weight: 800; line-height: 1.1">{{ t.name }}</span>
            <span style="font-size: 12px; color: var(--muted)">{{ t.seats ? t.seats + ' kursi' : '' }}{{ !t.active ? (t.seats ? ' · ' : '') + 'Nonaktif' : '' }}</span>
            <span v-if="t.openOrders" class="num" style="font-size: 12px; font-weight: 700; color: var(--warn)">Terisi · {{ rp(t.openTotal) }}</span>
          </button>
          <div v-if="canEdit" style="display: flex; align-items: center; justify-content: space-between">
            <span style="display: flex">
              <button class="pm-mini" :aria-label="'Geser meja ' + t.name + ' ke depan'" @click="move(t, -1)"><Icon name="up" :size="16" /></button>
              <button class="pm-mini" :aria-label="'Geser meja ' + t.name + ' ke belakang'" @click="move(t, 1)"><Icon name="down" :size="16" /></button>
            </span>
            <Toggle :model-value="t.active" :label="'Meja ' + t.name + ' aktif'" @update:model-value="(v) => toggleActive(t, v)" />
          </div>
        </div>
      </div>
    </section>
    <div v-if="loaded && !tables.length" class="card" style="padding: 32px 16px; text-align: center; display: flex; flex-direction: column; gap: 12px; align-items: center">
      <span style="color: var(--muted)">Belum ada meja. Selama daftar meja kosong, kasir mengetik nomor meja sendiri.</span>
      <button v-if="canEdit" class="btn btn-primary" @click="addRange"><Icon name="plus" :size="18" />Buat meja 1 sampai 10</button>
    </div>
  </div>

  <Sheet v-if="form" :title="form.id ? 'Ubah meja' : 'Meja baru'" :width="420" @close="form = null">
    <form id="t-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="save">
      <label class="field">Nomor / nama meja<input v-model="form.name" class="input num" required maxlength="10" placeholder="Contoh: 12 atau VIP1" /></label>
      <label class="field">Area (opsional)<input v-model="form.area" class="input" maxlength="40" list="area-list" placeholder="Contoh: Indoor, Teras, Lantai 2" /></label>
      <label class="field">Jumlah kursi (opsional)<input v-model="form.seats" class="input num" inputmode="numeric" maxlength="2" style="max-width: 140px" /></label>
      <div v-if="form.id" style="display: flex; align-items: center; justify-content: space-between">
        <span><b>Aktif</b><br /><span style="font-size: 13px; color: var(--muted)">Meja nonaktif tidak bisa dipilih kasir</span></span>
        <Toggle v-model="form.active" label="Aktif" />
      </div>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px">
        <button v-if="form.id" class="btn btn-danger" @click="remove">Hapus</button>
        <div style="flex: 1" />
        <button class="btn" @click="form = null">Batal</button>
        <button class="btn btn-primary" type="submit" form="t-form" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button>
      </div>
    </template>
  </Sheet>

  <Sheet v-if="range" title="Buat banyak meja" :width="440" @close="range = null">
    <form id="r-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="saveRange">
      <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px">
        <label class="field">Awalan<input v-model="range.prefix" class="input" maxlength="6" placeholder="(kosong)" /></label>
        <label class="field">Dari<input v-model="range.from" class="input num" inputmode="numeric" required maxlength="3" /></label>
        <label class="field">Sampai<input v-model="range.to" class="input num" inputmode="numeric" required maxlength="3" /></label>
      </div>
      <label class="field">Area (opsional)<input v-model="range.area" class="input" maxlength="40" list="area-list" placeholder="Contoh: Teras" /></label>
      <label class="field">Jumlah kursi (opsional)<input v-model="range.seats" class="input num" inputmode="numeric" maxlength="2" style="max-width: 140px" /></label>
      <p style="margin: 0; font-size: 13px; color: var(--muted)">{{ rangePreview }}. Nomor yang sudah ada dilewati.</p>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <button class="btn" @click="range = null">Batal</button>
        <button class="btn btn-primary" type="submit" form="r-form" :disabled="saving">{{ saving ? 'Membuat…' : 'Buat meja' }}</button>
      </div>
    </template>
  </Sheet>
  <datalist id="area-list"><option v-for="a in areaNames" :key="a" :value="a" /></datalist>
</template>

<style scoped>
.pm-mini { width: 32px; height: 36px; border: 0; border-radius: 8px; background: transparent; color: var(--muted); display: grid; place-items: center; }
.pm-mini:hover { background: var(--surface-2); }
</style>
