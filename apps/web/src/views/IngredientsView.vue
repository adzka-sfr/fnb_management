<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import { api } from '../lib/api';
import { clock, shortDate } from '../lib/format';
import { useLive } from '../lib/realtime';
import { useNotif } from '../stores/notif';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

/**
 * Bahan baku (gas, beras, es batu, ...). Semua yang punya akses boleh mencatat barang masuk,
 * pemakaian, terbuang, dan hitung ulang. Pemilik menambah/mengubah/menghapus bahan.
 * Pengurangan otomatis lewat resep menu menyusul di tahap stok lanjut.
 */
interface Ingredient { id: string; name: string; unit: string; stock: number; lowStockAt: number | null; note: string | null; status: 'OK' | 'LOW' | 'OUT'; updatedAt: string }
interface Move { id: string; type: MoveType; qty: number; stockAfter: number; note: string | null; userName: string; createdAt: string }
type MoveType = 'IN' | 'OUT' | 'WASTE' | 'ADJUST';

const s = useSession();
const toast = useToast();
const notif = useNotif();
const list = ref<Ingredient[]>([]);
const loaded = ref(false);
const q = ref('');
const filter = ref<'all' | 'low'>('all');
const canEdit = computed(() => s.isOwner);

async function load() {
  try {
    list.value = await api<Ingredient[]>('/ingredients');
    loaded.value = true;
  } catch (e) {
    toast.err((e as Error).message);
  }
}
onMounted(load);
useLive(['ingredients'], load);

const shown = computed(() => {
  const query = q.value.trim().toLowerCase();
  return list.value.filter((i) => (!query || i.name.toLowerCase().includes(query)) && (filter.value === 'all' || i.status !== 'OK'));
});
const lowCount = computed(() => list.value.filter((i) => i.status !== 'OK').length);
const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 3 });
const statusColor = { OK: 'var(--success)', LOW: 'var(--warn)', OUT: 'var(--danger)' } as const;
const statusText = { OK: 'Aman', LOW: 'Menipis', OUT: 'Habis' } as const;
const UNITS = ['kg', 'gram', 'liter', 'ml', 'pcs', 'pack', 'tabung', 'karung', 'botol', 'dus'];

// ===== Tambah / ubah bahan (pemilik) =====
interface Form { id?: string; name: string; unit: string; stock: string; low: string; note: string }
const form = ref<Form | null>(null);
const saving = ref(false);
const toNum = (v: string) => Number(String(v).replace(',', '.'));
function add() {
  form.value = { name: '', unit: 'kg', stock: '', low: '', note: '' };
}
function edit(i: Ingredient) {
  form.value = { id: i.id, name: i.name, unit: i.unit, stock: String(i.stock), low: i.lowStockAt == null ? '' : String(i.lowStockAt), note: i.note ?? '' };
}
async function save() {
  const f = form.value!;
  saving.value = true;
  try {
    const low = f.low.trim() === '' ? null : toNum(f.low);
    if (f.id) await api(`/ingredients/${f.id}`, { method: 'PATCH', body: { name: f.name, unit: f.unit, lowStockAt: low, note: f.note } });
    else await api('/ingredients', { body: { name: f.name, unit: f.unit, stock: f.stock.trim() ? toNum(f.stock) : 0, lowStockAt: low, note: f.note } });
    toast.ok(`${f.name} disimpan`);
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
  if (!f.id || !confirm(`Hapus bahan ${f.name}? Riwayatnya ikut tersembunyi.`)) return;
  try {
    await api(`/ingredients/${f.id}`, { method: 'DELETE' });
    form.value = null;
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  }
}

// ===== Catat pergerakan =====
const MOVES: { type: MoveType; label: string; hint: string; icon: string }[] = [
  { type: 'IN', label: 'Masuk', hint: 'Belanja / barang datang', icon: 'plus' },
  { type: 'OUT', label: 'Pakai', hint: 'Dipakai untuk produksi', icon: 'minus' },
  { type: 'WASTE', label: 'Terbuang', hint: 'Rusak, basi, tumpah', icon: 'trash' },
  { type: 'ADJUST', label: 'Hitung ulang', hint: 'Isi jumlah hasil hitung fisik', icon: 'refresh' },
];
const moveForm = ref<{ item: Ingredient; type: MoveType; qty: string; note: string } | null>(null);
const history = ref<Move[]>([]);
const moving = ref(false);
async function openMove(i: Ingredient, type: MoveType = 'IN') {
  moveForm.value = { item: i, type, qty: '', note: '' };
  history.value = [];
  try {
    history.value = await api<Move[]>(`/ingredients/${i.id}/moves`);
  } catch {
    /* riwayat opsional */
  }
}
const preview = computed(() => {
  const m = moveForm.value;
  if (!m || m.qty.trim() === '') return null;
  const n = toNum(m.qty);
  if (!Number.isFinite(n) || n < 0) return null;
  const cur = m.item.stock;
  return m.type === 'IN' ? cur + n : m.type === 'ADJUST' ? n : cur - n;
});
async function saveMove() {
  const m = moveForm.value!;
  moving.value = true;
  try {
    await api(`/ingredients/${m.item.id}/moves`, { body: { type: m.type, qty: toNum(m.qty), note: m.note || undefined } });
    toast.ok(`${m.item.name}: ${MOVES.find((x) => x.type === m.type)!.label.toLowerCase()} dicatat`);
    moveForm.value = null;
    await load();
    notif.refresh();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    moving.value = false;
  }
}
const moveLabel = (t: MoveType) => MOVES.find((x) => x.type === t)!.label;
const signed = (m: Move) => (m.type === 'IN' ? '+' + fmt(m.qty) : m.type === 'ADJUST' ? (m.qty >= 0 ? '+' : '') + fmt(m.qty) : '−' + fmt(m.qty));
</script>

<template>
  <div class="page" style="max-width: 1000px">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Bahan baku</h1>
        <p class="page-sub">Stok bahan seperti gas, beras, es batu. Catat setiap barang masuk, dipakai, atau terbuang supaya tahu kapan harus belanja.</p>
      </div>
      <button v-if="canEdit" class="btn btn-primary" @click="add"><Icon name="plus" :size="18" />Bahan</button>
    </div>

    <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center">
      <label style="flex: 1; min-width: 220px; display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface)">
        <span style="color: var(--muted); display: inline-flex"><Icon name="search" :size="18" /></span>
        <span class="sr-only">Cari bahan</span>
        <input v-model="q" placeholder="Cari bahan…" style="flex: 1; border: 0; outline: 0; background: transparent; font-size: 15px; min-width: 0" />
      </label>
      <div role="radiogroup" aria-label="Saring bahan" style="display: flex; gap: 6px">
        <button v-for="f in [{ id: 'all', label: 'Semua', n: list.length }, { id: 'low', label: 'Menipis / habis', n: lowCount }] as const" :key="f.id" role="radio" :aria-checked="filter === f.id" class="press" :style="{ minHeight: '44px', padding: '0 14px', borderRadius: '999px', border: '1px solid ' + (filter === f.id ? 'var(--accent)' : 'var(--border)'), background: filter === f.id ? 'var(--accent)' : 'var(--surface)', color: filter === f.id ? 'var(--on-accent)' : 'var(--text)', fontWeight: 600, fontSize: '14px' }" @click="filter = f.id">
          {{ f.label }} <span class="num" style="opacity: 0.8">{{ f.n }}</span>
        </button>
      </div>
    </div>

    <section class="card" style="overflow: hidden">
      <div v-for="i in shown" :key="i.id" style="display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--border); flex-wrap: wrap">
        <span :style="{ width: '44px', height: '44px', borderRadius: '12px', display: 'grid', placeItems: 'center', flex: 'none', background: 'color-mix(in srgb, ' + statusColor[i.status] + ' 14%, var(--surface))', color: statusColor[i.status] }"><Icon name="box" /></span>
        <button style="flex: 1; min-width: 160px; border: 0; background: transparent; padding: 0; text-align: left" :style="{ cursor: canEdit ? 'pointer' : 'default' }" :aria-label="canEdit ? 'Ubah ' + i.name : i.name" @click="canEdit && edit(i)">
          <div style="font-weight: 700">{{ i.name }}</div>
          <div style="font-size: 13px">
            <span :style="{ color: statusColor[i.status], fontWeight: 700 }">{{ statusText[i.status] }}</span>
            <span class="num" style="color: var(--muted)"><template v-if="i.lowStockAt != null"> · batas {{ fmt(i.lowStockAt) }} {{ i.unit }}</template> · diperbarui {{ shortDate(i.updatedAt) }} {{ clock(i.updatedAt) }}</span>
          </div>
        </button>
        <div class="num" style="text-align: right; min-width: 90px">
          <span style="font-size: 22px; font-weight: 800" :style="{ color: statusColor[i.status] }">{{ fmt(i.stock) }}</span>
          <span style="font-size: 13px; color: var(--muted)"> {{ i.unit }}</span>
        </div>
        <div style="display: flex; gap: 6px">
          <button class="btn" style="min-height: 44px" :aria-label="'Catat barang masuk ' + i.name" @click="openMove(i, 'IN')"><Icon name="plus" :size="16" />Masuk</button>
          <button class="btn" style="min-height: 44px" :aria-label="'Catat pemakaian ' + i.name" @click="openMove(i, 'OUT')"><Icon name="minus" :size="16" />Pakai</button>
          <button class="btn" style="min-height: 44px" :aria-label="'Riwayat dan catatan lain ' + i.name" @click="openMove(i, 'ADJUST')">Riwayat</button>
        </div>
      </div>
      <p v-if="loaded && !shown.length" style="margin: 0; padding: 32px 16px; text-align: center; color: var(--muted)">{{ list.length ? 'Tidak ada bahan yang cocok.' : canEdit ? 'Belum ada bahan. Tambahkan bahan pertama, misalnya Gas LPG atau Beras.' : 'Belum ada bahan. Minta pemilik menambahkan.' }}</p>
    </section>
    <p style="margin: 0; font-size: 13px; color: var(--muted)">Bahan menipis dan habis juga muncul di lonceng notifikasi. Pengurangan otomatis lewat resep menu menyusul di tahap stok lanjut.</p>
  </div>

  <Sheet v-if="form" :title="form.id ? 'Ubah bahan' : 'Bahan baru'" :width="440" @close="form = null">
    <form id="i-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="save">
      <label class="field">Nama bahan<input v-model="form.name" class="input" required maxlength="80" placeholder="Contoh: Gas LPG 3 kg" /></label>
      <label class="field">
        Satuan
        <input v-model="form.unit" class="input" required maxlength="20" list="unit-list" style="max-width: 200px" />
      </label>
      <label v-if="!form.id" class="field">Stok sekarang<input v-model="form.stock" class="input num" inputmode="decimal" placeholder="0" style="max-width: 200px" /></label>
      <label class="field">
        Batas menipis (opsional)
        <input v-model="form.low" class="input num" inputmode="decimal" placeholder="Contoh: 2" style="max-width: 200px" />
        <span style="font-weight: 400; font-size: 13px; color: var(--muted)">Muncul peringatan bila stok sama atau di bawah angka ini.</span>
      </label>
      <label class="field">Catatan (opsional)<input v-model="form.note" class="input" maxlength="255" placeholder="Contoh: beli di Toko Makmur" /></label>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px">
        <button v-if="form.id" class="btn btn-danger" @click="remove">Hapus</button>
        <div style="flex: 1" />
        <button class="btn" @click="form = null">Batal</button>
        <button class="btn btn-primary" type="submit" form="i-form" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button>
      </div>
    </template>
  </Sheet>

  <Sheet v-if="moveForm" :title="moveForm.item.name" :subtitle="'Stok sekarang ' + fmt(moveForm.item.stock) + ' ' + moveForm.item.unit" :width="480" @close="moveForm = null">
    <form id="m-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="saveMove">
      <div role="radiogroup" aria-label="Jenis catatan" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
        <button v-for="m in MOVES" :key="m.type" type="button" role="radio" :aria-checked="moveForm.type === m.type" class="press" :style="{ minHeight: '56px', padding: '6px 12px', borderRadius: '12px', border: '2px solid ' + (moveForm.type === m.type ? 'var(--accent)' : 'var(--border)'), background: moveForm.type === m.type ? 'var(--accent-soft)' : 'var(--surface)', textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'center' }" @click="moveForm.type = m.type">
          <span style="font-weight: 700; display: inline-flex; align-items: center; gap: 6px"><Icon :name="m.icon" :size="16" />{{ m.label }}</span>
          <span style="font-size: 12px; color: var(--muted)">{{ m.hint }}</span>
        </button>
      </div>
      <label class="field">
        {{ moveForm.type === 'ADJUST' ? 'Jumlah hasil hitung fisik' : 'Jumlah' }} ({{ moveForm.item.unit }})
        <input v-model="moveForm.qty" class="input num" inputmode="decimal" required placeholder="0" style="font-size: 20px; font-weight: 700; max-width: 200px" />
        <span v-if="preview !== null" class="num" :style="{ fontWeight: 600, fontSize: '13px', color: preview < 0 ? 'var(--danger)' : 'var(--muted)' }">{{ preview < 0 ? 'Melebihi stok yang ada' : `Stok menjadi ${fmt(preview)} ${moveForm.item.unit}` }}</span>
      </label>
      <label class="field">Catatan (opsional)<input v-model="moveForm.note" class="input" maxlength="255" :placeholder="moveForm.type === 'IN' ? 'Contoh: belanja pasar, Rp 150.000' : moveForm.type === 'WASTE' ? 'Contoh: es mencair' : ''" /></label>

      <section v-if="history.length" style="display: flex; flex-direction: column; gap: 4px">
        <h3 style="margin: 6px 0 0; font-size: 14px; font-weight: 700">Riwayat terakhir</h3>
        <div v-for="h in history.slice(0, 15)" :key="h.id" style="display: flex; gap: 10px; align-items: baseline; padding: 6px 0; border-top: 1px solid var(--border); font-size: 13px">
          <span class="num" style="color: var(--muted); min-width: 92px">{{ shortDate(h.createdAt) }} {{ clock(h.createdAt) }}</span>
          <span style="flex: 1; min-width: 0"><b>{{ moveLabel(h.type) }}</b> · {{ h.userName.split(' ')[0] }}<template v-if="h.note"> · {{ h.note }}</template></span>
          <span class="num" :style="{ fontWeight: 700, color: h.type === 'IN' || (h.type === 'ADJUST' && h.qty >= 0) ? 'var(--success)' : 'var(--danger)' }">{{ signed(h) }}</span>
          <span class="num" style="color: var(--muted); min-width: 56px; text-align: right">= {{ fmt(h.stockAfter) }}</span>
        </div>
      </section>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <button class="btn" @click="moveForm = null">Batal</button>
        <button class="btn btn-primary" type="submit" form="m-form" :disabled="moving || preview === null || preview < 0">{{ moving ? 'Menyimpan…' : 'Simpan catatan' }}</button>
      </div>
    </template>
  </Sheet>
  <datalist id="unit-list"><option v-for="u in UNITS" :key="u" :value="u" /></datalist>
</template>
