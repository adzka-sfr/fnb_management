<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import ShiftReportPrint from '../components/ShiftReportPrint.vue';
import { api } from '../lib/api';
import { clock, num, rp, shortDate } from '../lib/format';
import { useLive } from '../lib/realtime';
import type { ShiftReport } from '../lib/types';
import { useApproval } from '../stores/approval';
import { usePosConfig } from '../stores/posConfig';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

interface Row { id: string; openedAt: string; openedByName: string; closedAt: string | null; closedByName: string | null; openingCash: number; expectedCash: number | null; countedCash: number | null; difference: number | null }

const s = useSession();
const toast = useToast();
const approval = useApproval();
const pos = usePosConfig();
const cur = ref<ShiftReport | null>(null);
const canApprove = ref(false);
const loaded = ref(false);
const history = ref<Row[]>([]);
const busy = ref(false);
const isBoss = computed(() => s.me?.user.role === 'OWNER' || s.me?.user.role === 'MANAGER');

async function load() {
  try {
    const r = await api<{ shift: ShiftReport | null; canApprove: boolean }>('/shifts/current');
    cur.value = r.shift;
    canApprove.value = r.canApprove;
    history.value = await api<Row[]>('/shifts?take=20');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    loaded.value = true;
  }
}
onMounted(load);
useLive(['shift', 'orders'], load);

// ===== Buka kas =====
const opening = ref('');
const openNote = ref('');
async function openShift() {
  busy.value = true;
  try {
    cur.value = await api<ShiftReport>('/shifts/open', { body: { openingCash: Number(opening.value) || 0, note: openNote.value || undefined } });
    toast.ok('Kas dibuka. Selamat bekerja!');
    opening.value = '';
    openNote.value = '';
    pos.load();
    load();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = false;
  }
}

// ===== Kas masuk / keluar =====
const moveType = ref<'IN' | 'OUT' | null>(null);
const moveAmount = ref('');
const moveNote = ref('');
async function saveMove() {
  const type = moveType.value!;
  const amount = Number(moveAmount.value);
  if (!amount || moveNote.value.trim().length < 3) return;
  try {
    const r = await approval.run(`Kas keluar ${rp(amount)}: ${moveNote.value.trim()}`, (a) => api<ShiftReport>('/shifts/current/moves', { body: { type, amount, note: moveNote.value.trim(), approval: a } }));
    if (!r) return;
    cur.value = r;
    toast.ok(type === 'IN' ? 'Kas masuk dicatat' : 'Kas keluar dicatat');
    moveType.value = null;
    moveAmount.value = '';
    moveNote.value = '';
  } catch (e) {
    toast.err((e as Error).message);
  }
}

// ===== Tutup kas: hitung uang per pecahan =====
const DENOMS = [100000, 50000, 20000, 10000, 5000, 2000, 1000];
const showClose = ref(false);
const counts = ref<Record<number, string>>({});
const coins = ref('');
const closeNote = ref('');
const counted = computed(() => DENOMS.reduce((a, d) => a + d * (Number(counts.value[d]) || 0), 0) + (Number(coins.value) || 0));
const zReport = ref<ShiftReport | null>(null);
function startClose() {
  counts.value = {};
  coins.value = '';
  closeNote.value = '';
  showClose.value = true;
}
async function closeShift() {
  busy.value = true;
  try {
    const r = await api<ShiftReport>('/shifts/current/close', { body: { countedCash: counted.value, note: closeNote.value || undefined } });
    showClose.value = false;
    zReport.value = r;
    cur.value = null;
    pos.load();
    load();
    if (r.openOrders) toast.err(`Masih ada ${r.openOrders} tagihan belum dibayar. Tagihan itu ikut shift berikutnya saat dibayar.`);
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = false;
  }
}

// ===== Laporan =====
const viewing = ref<ShiftReport | null>(null);
async function openReport(id: string) {
  try {
    viewing.value = await api<ShiftReport>(`/shifts/${id}/report`);
  } catch (e) {
    toast.err((e as Error).message);
  }
}
const showX = ref(false);
const print = () => window.print();
const diffText = (d: number | null) => (d === null ? '-' : d === 0 ? 'Pas' : (d > 0 ? 'Lebih ' : 'Kurang ') + rp(Math.abs(d)));
const diffColor = (d: number | null) => (d === null || d === 0 ? 'var(--success)' : d > 0 ? 'var(--warn)' : 'var(--danger)');
</script>

<template>
  <div class="page" style="max-width: 1100px">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Kas & shift</h1>
        <p class="page-sub">Buka kas dengan modal awal, catat kas masuk/keluar, lalu tutup kas dengan menghitung uang di laci.</p>
      </div>
      <span v-if="cur" class="badge-soft num">Shift berjalan sejak {{ clock(cur.shift.openedAt) }}</span>
    </div>

    <p v-if="!loaded" style="color: var(--muted)">Memuat…</p>

    <!-- Belum ada shift -->
    <section v-else-if="!cur" class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 14px; max-width: 520px">
      <div style="display: flex; align-items: center; gap: 12px">
        <span style="width: 48px; height: 48px; border-radius: 14px; background: var(--accent-soft); color: var(--accent-text); display: grid; place-items: center"><Icon name="cash" :size="26" /></span>
        <div>
          <h2 style="margin: 0; font-size: 18px; font-weight: 800">Buka kas</h2>
          <p style="margin: 0; font-size: 14px; color: var(--muted)">Hitung uang modal (kembalian) di laci sebelum mulai berjualan.</p>
        </div>
      </div>
      <form style="display: flex; flex-direction: column; gap: 12px" @submit.prevent="openShift">
        <label class="field">Modal awal di laci (Rp)<input v-model="opening" class="input num" inputmode="numeric" type="number" min="0" placeholder="200000" style="font-size: 20px; font-weight: 800" /></label>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <button v-for="v in [0, 100000, 200000, 300000, 500000]" :key="v" type="button" class="press num" :aria-pressed="opening === String(v)" :style="{ minHeight: '40px', padding: '0 12px', borderRadius: '999px', border: '1.5px solid ' + (opening === String(v) ? 'var(--accent)' : 'var(--border)'), background: opening === String(v) ? 'var(--accent-soft)' : 'var(--surface)', fontWeight: 700, fontSize: '13px' }" @click="opening = String(v)">{{ v ? rp(v) : 'Tanpa modal' }}</button>
        </div>
        <label class="field">Catatan (opsional)<input v-model="openNote" class="input" maxlength="255" placeholder="Contoh: shift pagi" /></label>
        <button class="btn btn-primary press" style="min-height: 52px; border-radius: 14px" :disabled="busy || opening === ''" :style="{ opacity: opening === '' ? 0.5 : 1 }">{{ busy ? 'Membuka…' : 'Buka kas' }}</button>
      </form>
    </section>

    <!-- Shift berjalan -->
    <template v-else>
      <div class="tiles">
        <div class="card" style="padding: 16px">
          <div style="font-size: 13px; color: var(--muted); font-weight: 700">Penjualan shift ini</div>
          <div class="num" style="font-size: 26px; font-weight: 800">{{ rp(cur.sales.total) }}</div>
          <div class="num" style="font-size: 13px; color: var(--muted)">{{ cur.sales.orders }} transaksi · {{ cur.sales.items }} item</div>
        </div>
        <div class="card" style="padding: 16px">
          <div style="font-size: 13px; color: var(--muted); font-weight: 700">Tunai seharusnya di laci</div>
          <div class="num" style="font-size: 26px; font-weight: 800">{{ isBoss ? rp(cur.cash.expected) : '•••••' }}</div>
          <div class="num" style="font-size: 13px; color: var(--muted)">{{ isBoss ? 'Modal ' + rp(cur.cash.opening) + ' + tunai ' + rp(cur.cash.sales) : 'Disembunyikan supaya hitung kas tetap jujur' }}</div>
        </div>
        <div class="card" style="padding: 16px">
          <div style="font-size: 13px; color: var(--muted); font-weight: 700">Kas masuk / keluar</div>
          <div class="num" style="font-size: 20px; font-weight: 800"><span style="color: var(--success)">+{{ num(cur.cash.in) }}</span> / <span style="color: var(--danger)">−{{ num(cur.cash.out) }}</span></div>
          <div style="font-size: 13px; color: var(--muted)">Dibuka {{ cur.shift.openedByName }}, {{ shortDate(cur.shift.openedAt) }} {{ clock(cur.shift.openedAt) }}</div>
        </div>
      </div>

      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button class="btn press" @click="moveType = 'IN'"><Icon name="plus" :size="18" />Kas masuk</button>
        <button class="btn press" @click="moveType = 'OUT'"><Icon name="minus" :size="18" />Kas keluar</button>
        <button class="btn press" @click="showX = true"><Icon name="printer" :size="18" />Laporan X</button>
        <div style="flex: 1" />
        <button class="btn btn-primary press" @click="startClose"><Icon name="lock" :size="18" />Tutup kas</button>
      </div>

      <div class="sum-cols">
        <section class="card" style="overflow: hidden">
          <h2 style="margin: 0; padding: 16px 16px 10px; font-size: 16px; font-weight: 700">Per metode bayar</h2>
          <table class="t num" style="font-size: 14px">
            <thead><tr><th scope="col">Metode</th><th scope="col" style="text-align: right">Transaksi</th><th scope="col" style="text-align: right">Nominal</th></tr></thead>
            <tbody>
              <tr v-for="m in cur.byMethod" :key="m.method"><th scope="row">{{ m.label }}</th><td style="text-align: right">{{ m.count }}</td><td style="text-align: right; font-weight: 700">{{ rp(m.amount) }}</td></tr>
            </tbody>
          </table>
          <p v-if="!cur.byMethod.length" style="margin: 0; padding: 20px 16px; color: var(--muted); text-align: center">Belum ada pembayaran di shift ini.</p>
        </section>
        <section class="card" style="overflow: hidden">
          <h2 style="margin: 0; padding: 16px 16px 10px; font-size: 16px; font-weight: 700">Kas masuk & keluar</h2>
          <div v-for="m in cur.moves" :key="m.id" class="num" style="display: flex; gap: 10px; padding: 10px 16px; border-top: 1px solid var(--border); font-size: 14px">
            <span style="color: var(--muted)">{{ clock(m.createdAt) }}</span>
            <span style="flex: 1">{{ m.note }} <span style="color: var(--muted)">· {{ m.userName.split(' ')[0] }}</span></span>
            <b :style="{ color: m.type === 'IN' ? 'var(--success)' : 'var(--danger)' }">{{ m.type === 'IN' ? '+' : '−' }}{{ rp(m.amount) }}</b>
          </div>
          <p v-if="!cur.moves.length" style="margin: 0; padding: 20px 16px; color: var(--muted); text-align: center">Belum ada.</p>
        </section>
      </div>
    </template>

    <section v-if="history.length" class="card" style="overflow: hidden">
      <h2 style="margin: 0; padding: 16px 16px 10px; font-size: 16px; font-weight: 700">Riwayat shift</h2>
      <div style="overflow-x: auto">
        <table class="t num" style="min-width: 620px; font-size: 14px">
          <thead><tr><th scope="col">Dibuka</th><th scope="col">Ditutup</th><th scope="col" style="text-align: right">Modal</th><th scope="col" style="text-align: right">Seharusnya</th><th scope="col" style="text-align: right">Dihitung</th><th scope="col" style="text-align: right">Selisih</th></tr></thead>
          <tbody>
            <tr v-for="h in history" :key="h.id" style="cursor: pointer" @click="openReport(h.id)">
              <th scope="row" style="font-weight: 600"><button style="border: 0; background: transparent; padding: 0; font-weight: 600; color: var(--accent-text)" @click.stop="openReport(h.id)">{{ shortDate(h.openedAt) }} {{ clock(h.openedAt) }}</button><div style="font-size: 12px; color: var(--muted); font-weight: 500">{{ h.openedByName }}</div></th>
              <td>{{ h.closedAt ? clock(h.closedAt) + ' · ' + (h.closedByName ?? '') : 'Berjalan' }}</td>
              <td style="text-align: right">{{ rp(h.openingCash) }}</td>
              <td style="text-align: right">{{ h.expectedCash === null ? '-' : rp(h.expectedCash) }}</td>
              <td style="text-align: right">{{ h.countedCash === null ? '-' : rp(h.countedCash) }}</td>
              <td style="text-align: right; font-weight: 700" :style="{ color: diffColor(h.difference) }">{{ h.closedAt ? diffText(h.difference) : '-' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>

  <Sheet v-if="moveType" :title="moveType === 'IN' ? 'Kas masuk' : 'Kas keluar'" :subtitle="moveType === 'IN' ? 'Uang yang dimasukkan ke laci (mis. tambah receh)' : 'Uang yang diambil dari laci (mis. beli es batu)'" :width="420" @close="moveType = null">
    <form id="move-form" style="display: flex; flex-direction: column; gap: 12px" @submit.prevent="saveMove">
      <label class="field">Nominal (Rp)<input v-model="moveAmount" class="input num" inputmode="numeric" type="number" min="1" required autofocus style="font-size: 20px; font-weight: 800" /></label>
      <label class="field">Keterangan<input v-model="moveNote" class="input" required minlength="3" maxlength="255" :placeholder="moveType === 'IN' ? 'Tambah uang receh' : 'Beli es batu'" /></label>
      <p v-if="moveType === 'OUT' && !canApprove" style="margin: 0; font-size: 13px; color: var(--muted)">Kas keluar perlu PIN manajer.</p>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <button class="btn" @click="moveType = null">Batal</button>
        <button class="btn btn-primary" type="submit" form="move-form">Simpan</button>
      </div>
    </template>
  </Sheet>

  <Sheet v-if="showClose" title="Tutup kas" subtitle="Hitung semua uang di laci, per pecahan" :width="460" @close="showClose = false">
    <form id="close-form" style="display: flex; flex-direction: column; gap: 10px" @submit.prevent="closeShift">
      <div v-for="d in DENOMS" :key="d" style="display: grid; grid-template-columns: 1fr 110px 1fr; align-items: center; gap: 10px">
        <label :for="'den' + d" class="num" style="font-weight: 700">{{ rp(d) }}</label>
        <input :id="'den' + d" v-model="counts[d]" class="input num" inputmode="numeric" type="number" min="0" placeholder="0 lembar" style="text-align: center" />
        <span class="num" style="text-align: right; color: var(--muted)">{{ rp(d * (Number(counts[d]) || 0)) }}</span>
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; align-items: center; gap: 10px">
        <label for="coins" style="font-weight: 700">Koin (total Rp)</label>
        <input id="coins" v-model="coins" class="input num" inputmode="numeric" type="number" min="0" placeholder="0" />
      </div>
      <div class="num" style="padding: 12px 14px; border-radius: 12px; background: var(--accent-soft); display: flex; justify-content: space-between; font-weight: 800; font-size: 18px"><span>Total dihitung</span><span>{{ rp(counted) }}</span></div>
      <label class="field">Catatan (opsional)<input v-model="closeNote" class="input" maxlength="255" placeholder="Contoh: selisih karena salah kembalian" /></label>
      <p style="margin: 0; font-size: 13px; color: var(--muted)">Jumlah yang seharusnya ada di laci baru ditampilkan setelah kas ditutup, supaya hitungan tetap jujur.</p>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <button class="btn" @click="showClose = false">Batal</button>
        <button class="btn btn-primary" type="submit" form="close-form" :disabled="busy">{{ busy ? 'Menutup…' : 'Tutup kas & cetak laporan Z' }}</button>
      </div>
    </template>
  </Sheet>

  <Sheet v-if="zReport || viewing || (showX && cur)" :title="(zReport ?? viewing ?? cur)!.kind === 'Z' ? 'Laporan Z' : 'Laporan X'" :subtitle="zReport ? 'Kas ditutup. Selisih: ' + diffText(zReport.cash.difference) : undefined" :width="440" @close="zReport = null; viewing = null; showX = false">
    <ShiftReportPrint :r="(zReport ?? viewing ?? cur)!" :blind="!isBoss && !zReport && !viewing" />
    <template #footer>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
        <button class="btn hov press" style="min-height: 52px; border-radius: 14px" @click="print"><Icon name="printer" :size="18" />Cetak</button>
        <button class="btn btn-primary press" style="min-height: 52px; border-radius: 14px" @click="zReport = null; viewing = null; showX = false">Selesai</button>
      </div>
    </template>
  </Sheet>
</template>
