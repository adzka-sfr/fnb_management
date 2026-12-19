<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import FloorMap from './FloorMap.vue';
import Icon from './Icon.vue';
import { api } from '../lib/api';
import type { DiningTable, FloorObject, FloorObjectType } from '../lib/types';
import { useToast } from '../stores/toast';

/** Editor denah untuk pemilik: gambar ruangan (dinding, pintu, bar, ...), taruh meja, atur kursi. */
const props = defineProps<{ tables: DiningTable[]; objects: FloorObject[] }>();
const emit = defineEmits<{ saved: [] }>();
const toast = useToast();

const NO_AREA = '';
const areaList = computed(() => {
  const set = new Set<string>();
  for (const t of props.tables) set.add(t.area ?? NO_AREA);
  for (const o of props.objects) set.add(o.area ?? NO_AREA);
  for (const a of extraAreas.value) set.add(a);
  return [...set].sort((a, b) => (a === NO_AREA ? 1 : b === NO_AREA ? -1 : a.localeCompare(b)));
});
const extraAreas = ref<string[]>([]);
const area = ref<string>('');
const areaLabel = (a: string) => a || 'Tanpa area';

// salinan kerja: diubah bebas, dikirim saat Simpan
const work = ref<DiningTable[]>([]);
const objs = ref<FloorObject[]>([]);
const selected = ref<string | null>(null);
const dirty = ref(false);
const saving = ref(false);

function reset() {
  work.value = props.tables.filter((t) => (t.area ?? NO_AREA) === area.value).map((t) => ({ ...t }));
  objs.value = props.objects.filter((o) => (o.area ?? NO_AREA) === area.value).map((o) => ({ ...o }));
  selected.value = null;
  dirty.value = false;
}
onMounted(() => {
  area.value = areaList.value[0] ?? '';
  reset();
});
watch(area, reset);
watch(() => [props.tables, props.objects], () => !dirty.value && reset());

function switchArea(a: string) {
  if (a === area.value) return;
  if (dirty.value && !confirm('Perubahan denah area ini belum disimpan. Pindah area dan buang perubahan?')) return;
  area.value = a;
}
function newArea() {
  const name = prompt('Nama area baru, misalnya Lantai 2 atau Rooftop')?.trim();
  if (!name) return;
  if (!extraAreas.value.includes(name)) extraAreas.value.push(name);
  switchArea(name);
}

const placed = computed(() => work.value.filter((t) => t.x != null));
const unplaced = computed(() => work.value.filter((t) => t.x == null));
// meja dari area lain yang belum ada di denah mana pun: bisa ditarik ke area ini
const others = computed(() => props.tables.filter((t) => (t.area ?? NO_AREA) !== area.value && t.x == null));

function freeSpot(w: number, h: number) {
  // cari tempat kosong sederhana: baris demi baris di grid 140 x 130
  for (let y = 60; y < 760 - h; y += 130) {
    for (let x = 60; x < 1140 - w; x += 140) {
      const hit = [...placed.value.map((t) => ({ x: t.x!, y: t.y!, w: t.w ?? 120, h: t.h ?? 80 })), ...objs.value.filter((o) => o.type !== 'zone')].some(
        (b) => x < b.x + b.w + 30 && x + w + 30 > b.x && y < b.y + b.h + 30 && y + h + 30 > b.y,
      );
      if (!hit) return { x, y };
    }
  }
  return { x: 560, y: 360 };
}
function place(t: DiningTable) {
  let row = work.value.find((x) => x.id === t.id);
  if (!row) {
    row = { ...t, area: area.value || null };
    work.value.push(row);
  }
  const w = row.shape === 'round' ? 100 : 120;
  const h = row.shape === 'round' ? 100 : 80;
  const p = freeSpot(w, h);
  Object.assign(row, { x: p.x, y: p.y, w, h });
  selected.value = 't:' + row.id;
  dirty.value = true;
}
function placeAll() {
  for (const t of [...unplaced.value]) place(t);
}

const TOOLS: { type: FloorObjectType; label: string; icon: string; w: number; h: number }[] = [
  { type: 'wall', label: 'Dinding', icon: 'wall', w: 300, h: 14 },
  { type: 'door', label: 'Pintu', icon: 'door', w: 70, h: 14 },
  { type: 'window', label: 'Jendela', icon: 'window', w: 160, h: 12 },
  { type: 'zone', label: 'Zona', icon: 'zone', w: 360, h: 240 },
  { type: 'bar', label: 'Bar / Kasir', icon: 'bar', w: 220, h: 60 },
  { type: 'toilet', label: 'Toilet', icon: 'toilet', w: 100, h: 100 },
  { type: 'stairs', label: 'Tangga', icon: 'stairs', w: 80, h: 140 },
  { type: 'plant', label: 'Tanaman', icon: 'plant', w: 50, h: 50 },
  { type: 'label', label: 'Tulisan', icon: 'text', w: 200, h: 50 },
];
function addObject(tool: (typeof TOOLS)[number]) {
  const p = freeSpot(Math.min(tool.w, 300), Math.min(tool.h, 200));
  objs.value.push({ area: area.value, type: tool.type, x: p.x, y: p.y, w: tool.w, h: tool.h, rotation: 0, label: tool.type === 'label' ? 'Tulisan' : tool.type === 'zone' ? 'Zona' : null });
  selected.value = 'o:' + (objs.value.length - 1);
  dirty.value = true;
}

const selTable = computed(() => (selected.value?.startsWith('t:') ? work.value.find((t) => 't:' + t.id === selected.value) ?? null : null));
const selObj = computed(() => (selected.value?.startsWith('o:') ? objs.value[Number(selected.value.slice(2))] ?? null : null));
const sel = computed(() => selTable.value ?? selObj.value);

function rotate(deg: number) {
  const s = sel.value;
  if (!s) return;
  s.rotation = (((s.rotation ?? 0) + deg) % 360 + 360) % 360;
  dirty.value = true;
}
function seats(d: number) {
  const t = selTable.value;
  if (!t) return;
  t.seats = Math.max(0, Math.min(24, (t.seats ?? 0) + d));
  dirty.value = true;
}
function shape(s: 'rect' | 'round') {
  const t = selTable.value;
  if (!t) return;
  t.shape = s;
  if (s === 'round') t.h = t.w = Math.max(t.w ?? 100, t.h ?? 100);
  dirty.value = true;
}
function size(dw: number, dh: number) {
  const s = sel.value;
  if (!s) return;
  const w = Math.max(20, (s.w ?? 120) + dw);
  const h = Math.max(10, (s.h ?? 80) + dh);
  s.x = (s.x ?? 0) - (w - (s.w ?? 120)) / 2;
  s.y = (s.y ?? 0) - (h - (s.h ?? 80)) / 2;
  s.w = w;
  s.h = h;
  dirty.value = true;
}
function removeSel() {
  if (selTable.value) {
    selTable.value.x = selTable.value.y = null;
  } else if (selObj.value) {
    objs.value.splice(Number(selected.value!.slice(2)), 1);
  }
  selected.value = null;
  dirty.value = true;
}
function duplicate() {
  const o = selObj.value;
  if (!o) return;
  objs.value.push({ ...o, x: o.x + 30, y: o.y + 30 });
  selected.value = 'o:' + (objs.value.length - 1);
  dirty.value = true;
}

// geser dengan tombol panah, hapus dengan Delete
function onKey(e: KeyboardEvent) {
  const s = sel.value;
  if (!s || (e.target as HTMLElement)?.tagName === 'INPUT') return;
  const step = e.shiftKey ? 50 : 10;
  const k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (k) {
    e.preventDefault();
    s.x = (s.x ?? 0) + k[0];
    s.y = (s.y ?? 0) + k[1];
    dirty.value = true;
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    removeSel();
  } else if (e.key === 'r' || e.key === 'R') rotate(e.shiftKey ? -15 : 15);
}
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));

async function save() {
  saving.value = true;
  try {
    await api('/tables/layout', {
      method: 'PUT',
      body: {
        area: area.value,
        tables: work.value.map((t) => ({
          id: t.id,
          x: t.x == null ? null : Math.round(t.x),
          y: t.y == null ? null : Math.round(t.y),
          w: t.w == null ? null : Math.round(t.w),
          h: t.h == null ? null : Math.round(t.h),
          shape: t.shape,
          rotation: Math.round(t.rotation ?? 0),
          seats: t.seats,
        })),
        objects: objs.value.map((o) => ({ type: o.type, x: Math.round(o.x), y: Math.round(o.y), w: Math.round(o.w), h: Math.round(o.h), rotation: Math.round(o.rotation), label: o.label })),
      },
    });
    dirty.value = false;
    toast.ok(`Denah ${areaLabel(area.value)} disimpan`);
    emit('saved');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}
const objName = (t: string) => TOOLS.find((x) => x.type === t)?.label ?? t;
</script>

<template>
  <div style="display: flex; flex-direction: column; gap: 12px">
    <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center">
      <div role="tablist" aria-label="Area denah" style="display: flex; gap: 6px; flex-wrap: wrap">
        <button v-for="a in areaList" :key="a" role="tab" :aria-selected="a === area" class="press" :style="{ minHeight: '44px', padding: '0 16px', borderRadius: '999px', border: '1px solid ' + (a === area ? 'var(--accent)' : 'var(--border)'), background: a === area ? 'var(--accent)' : 'var(--surface)', color: a === area ? 'var(--on-accent)' : 'var(--text)', fontWeight: 700, fontSize: '14px' }" @click="switchArea(a)">{{ areaLabel(a) }}</button>
        <button class="btn" style="min-height: 44px" @click="newArea"><Icon name="plus" :size="16" />Area</button>
      </div>
      <div style="flex: 1" />
      <span v-if="dirty" style="font-size: 13px; font-weight: 600; color: var(--warn)">Belum disimpan</span>
      <button class="btn" :disabled="!dirty || saving" @click="reset">Batalkan</button>
      <button class="btn btn-primary" :disabled="!dirty || saving" @click="save">{{ saving ? 'Menyimpan…' : 'Simpan denah' }}</button>
    </div>

    <div class="fe-cols">
      <div style="display: flex; flex-direction: column; gap: 10px; min-width: 0">
        <div class="card" style="padding: 8px; display: flex; gap: 6px; flex-wrap: wrap" role="toolbar" aria-label="Tambah benda ke denah">
          <button v-for="t in TOOLS" :key="t.type" class="btn fe-tool" @click="addObject(t)"><Icon :name="t.icon" :size="16" />{{ t.label }}</button>
        </div>
        <div class="card" style="padding: 8px">
          <FloorMap v-model:selected="selected" :tables="placed" :objects="objs" editable @changed="dirty = true" />
        </div>
        <p style="margin: 0; font-size: 13px; color: var(--muted)">Geser meja/benda dengan jari atau mouse. Tarik kotak kecil di pojok untuk ubah ukuran. Di laptop: tombol panah untuk geser (Shift = lebih jauh), R untuk putar, Delete untuk lepas/hapus.</p>
      </div>

      <aside style="display: flex; flex-direction: column; gap: 10px">
        <section v-if="sel" class="card" style="padding: 14px; display: flex; flex-direction: column; gap: 12px">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
            <h3 style="margin: 0; font-size: 16px; font-weight: 800">{{ selTable ? 'Meja ' + selTable.name : objName(selObj!.type) }}</h3>
            <button class="icon-btn" aria-label="Tutup pilihan" @click="selected = null"><Icon name="close" :size="18" /></button>
          </div>
          <template v-if="selTable">
            <div class="field">
              Bentuk
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px">
                <button class="btn" :aria-pressed="selTable.shape === 'rect'" :style="{ borderColor: selTable.shape === 'rect' ? 'var(--accent)' : undefined }" @click="shape('rect')">Kotak</button>
                <button class="btn" :aria-pressed="selTable.shape === 'round'" :style="{ borderColor: selTable.shape === 'round' ? 'var(--accent)' : undefined }" @click="shape('round')">Bundar</button>
              </div>
            </div>
            <div class="field">
              Kursi
              <div style="display: flex; align-items: center; gap: 8px">
                <button class="btn fe-sq" aria-label="Kurangi kursi" @click="seats(-1)"><Icon name="minus" :size="18" /></button>
                <span class="num" style="min-width: 40px; text-align: center; font-size: 22px; font-weight: 800">{{ selTable.seats ?? 0 }}</span>
                <button class="btn fe-sq" aria-label="Tambah kursi" @click="seats(1)"><Icon name="plus" :size="18" /></button>
              </div>
            </div>
          </template>
          <label v-if="selObj && selObj.type !== 'wall'" class="field">Tulisan<input v-model="selObj.label" class="input" maxlength="60" :placeholder="objName(selObj.type)" @input="dirty = true" /></label>
          <div class="field">
            Ukuran
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px">
              <button class="btn" @click="size(-20, 0)">Sempit</button>
              <button class="btn" @click="size(20, 0)">Lebar</button>
              <button class="btn" @click="size(0, -20)">Pendek</button>
              <button class="btn" @click="size(0, 20)">Panjang</button>
            </div>
          </div>
          <div class="field">
            Putar <span class="num" style="font-weight: 400; color: var(--muted)">({{ sel.rotation ?? 0 }}°)</span>
            <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px">
              <button class="btn" @click="rotate(-15)">−15°</button>
              <button class="btn" @click="rotate(15)">+15°</button>
              <button class="btn" @click="rotate(90)"><Icon name="rotate" :size="16" />90°</button>
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px">
            <button v-if="selObj" class="btn" @click="duplicate"><Icon name="copy" :size="16" />Gandakan</button>
            <button class="btn btn-danger" :style="{ gridColumn: selObj ? undefined : '1 / -1' }" @click="removeSel">{{ selTable ? 'Lepas dari denah' : 'Hapus' }}</button>
          </div>
        </section>

        <section class="card" style="padding: 14px; display: flex; flex-direction: column; gap: 10px">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
            <h3 style="margin: 0; font-size: 15px; font-weight: 800">Belum di denah <span class="num" style="color: var(--muted)">{{ unplaced.length }}</span></h3>
            <button v-if="unplaced.length > 1" class="btn" style="min-height: 36px; font-size: 13px" @click="placeAll">Taruh semua</button>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 6px">
            <button v-for="t in unplaced" :key="t.id" class="btn num" style="min-height: 40px; min-width: 52px" :aria-label="'Taruh meja ' + t.name + ' di denah'" @click="place(t)">{{ t.name }}</button>
          </div>
          <p v-if="!unplaced.length" style="margin: 0; font-size: 13px; color: var(--muted)">Semua meja area ini sudah ada di denah.</p>
          <details v-if="others.length">
            <summary style="cursor: pointer; font-size: 13px; font-weight: 600; color: var(--accent-text); min-height: 32px">Ambil meja dari area lain ({{ others.length }})</summary>
            <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px">
              <button v-for="t in others" :key="t.id" class="btn num" style="min-height: 40px" :title="'Area ' + areaLabel(t.area ?? '')" @click="place(t)">{{ t.name }} <span style="font-size: 11px; color: var(--muted)">{{ areaLabel(t.area ?? '') }}</span></button>
            </div>
            <p style="margin: 6px 0 0; font-size: 12px; color: var(--muted)">Meja yang diambil pindah ke area {{ areaLabel(area) }} setelah disimpan.</p>
          </details>
        </section>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.fe-cols { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 12px; align-items: start; }
.fe-tool { min-height: 40px; padding: 0 10px; font-size: 13px; }
.fe-sq { width: 44px; min-height: 44px; padding: 0; }
@media (max-width: 980px) { .fe-cols { grid-template-columns: 1fr; } }
</style>
