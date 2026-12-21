<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api';
import { num, pad, rp, shortDate, todayISO } from '../lib/format';
import { useToast } from '../stores/toast';

interface Report {
  from: string;
  to: string;
  summary: { orders: number; items: number; subtotal: number; discount: number; service: number; tax: number; rounding: number; total: number; average: number; cancelled: number; cancelledTotal: number; voids: number };
  byDay: { date: string; count: number; total: number }[];
  byHour: { hour: number; count: number; total: number }[];
  byMethod: { method: string; label: string; count: number; amount: number }[];
  byType: Record<'DINE_IN' | 'TAKE_AWAY', { count: number; total: number }>;
  topProducts: { name: string; qty: number; total: number }[];
  byCashier: { name: string; count: number; total: number }[];
  overpay?: { count: number; tips: number; change: number; byMethod: { method: string; label: string; count: number; tips: number; change: number }[] };
}

const toast = useToast();
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shift = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return iso(d);
};
const PRESETS = [
  { id: 'today', label: 'Hari ini', range: () => [todayISO(), todayISO()] },
  { id: 'yesterday', label: 'Kemarin', range: () => [shift(-1), shift(-1)] },
  { id: '7d', label: '7 hari', range: () => [shift(-6), todayISO()] },
  { id: 'month', label: 'Bulan ini', range: () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), todayISO()]; } },
  { id: '30d', label: '30 hari', range: () => [shift(-29), todayISO()] },
] as const;
const preset = ref<string>('today');
const from = ref(todayISO());
const to = ref(todayISO());
const data = ref<Report | null>(null);
const loading = ref(false);

function pick(id: string) {
  const p = PRESETS.find((x) => x.id === id)!;
  preset.value = id;
  [from.value, to.value] = p.range();
}
async function load() {
  loading.value = true;
  try {
    data.value = await api<Report>(`/reports/sales?from=${from.value}&to=${to.value}`);
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    loading.value = false;
  }
}
onMounted(load);
watch([from, to], load);

const s = computed(() => data.value?.summary);
const multiDay = computed(() => (data.value?.byDay.length ?? 0) > 1);
const maxDay = computed(() => Math.max(1, ...(data.value?.byDay ?? []).map((d) => d.total)));
const hours = computed(() => {
  const h = data.value?.byHour ?? [];
  const used = h.filter((x) => x.count);
  if (!used.length) return h.slice(7, 23);
  const lo = Math.min(...used.map((x) => x.hour));
  const hi = Math.max(...used.map((x) => x.hour));
  return h.slice(Math.max(0, lo - 1), Math.min(24, hi + 2));
});
const maxHour = computed(() => Math.max(1, ...hours.value.map((h) => h.total)));
const busiest = computed(() => [...(data.value?.byHour ?? [])].sort((a, b) => b.total - a.total)[0]);
const methodTotal = computed(() => (data.value?.byMethod ?? []).reduce((a, m) => a + m.amount, 0) || 1);
const maxTop = computed(() => Math.max(1, ...(data.value?.topProducts ?? []).map((p) => p.qty)));
const dayLabel = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });

function exportCsv() {
  const d = data.value;
  if (!d) return;
  const rows: (string | number)[][] = [
    ['Laporan penjualan', `${d.from} s.d. ${d.to}`],
    [],
    ['Ringkasan'],
    ['Transaksi', d.summary.orders], ['Item terjual', d.summary.items], ['Subtotal', d.summary.subtotal], ['Diskon', d.summary.discount],
    ['Service', d.summary.service], ['Pajak', d.summary.tax], ['Pembulatan', d.summary.rounding], ['Total', d.summary.total],
    ['Rata-rata per transaksi', d.summary.average], ['Dibatalkan', d.summary.cancelled], ['Void item', d.summary.voids],
    [],
    ['Tanggal', 'Transaksi', 'Total'], ...d.byDay.map((x) => [x.date, x.count, x.total]),
    [],
    ['Jam', 'Transaksi', 'Total'], ...d.byHour.filter((x) => x.count).map((x) => [`${pad(x.hour)}.00`, x.count, x.total]),
    [],
    ['Metode bayar', 'Transaksi', 'Nominal'], ...d.byMethod.map((x) => [x.label, x.count, x.amount]),
    [],
    ['Menu', 'Terjual', 'Penjualan'], ...d.topProducts.map((x) => [x.name, x.qty, x.total]),
    [],
    ['Kasir', 'Transaksi', 'Total'], ...d.byCashier.map((x) => [x.name, x.count, x.total]),
  ];
  const csv = rows.map((r) => r.map((c) => (typeof c === 'string' && /[",;\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `laporan-${d.from}_${d.to}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
</script>

<template>
  <div class="page">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Laporan penjualan</h1>
        <p class="page-sub">Hanya transaksi lunas. {{ data ? (data.from === data.to ? shortDate(data.from + 'T00:00:00') : shortDate(data.from + 'T00:00:00') + ' sampai ' + shortDate(data.to + 'T00:00:00')) : '' }}</p>
      </div>
      <button class="btn press" :disabled="!data" @click="exportCsv"><Icon name="download" :size="18" />Unduh CSV</button>
    </div>

    <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
      <div role="radiogroup" aria-label="Rentang tanggal" style="display: flex; gap: 6px; flex-wrap: wrap">
        <button v-for="p in PRESETS" :key="p.id" role="radio" :aria-checked="preset === p.id" class="press" :style="{ minHeight: '40px', padding: '0 14px', borderRadius: '999px', border: '1px solid ' + (preset === p.id ? 'var(--accent)' : 'var(--border)'), background: preset === p.id ? 'var(--accent)' : 'var(--surface)', color: preset === p.id ? 'var(--on-accent)' : 'var(--text)', fontWeight: 600, fontSize: '13px' }" @click="pick(p.id)">{{ p.label }}</button>
      </div>
      <label class="field" style="flex-direction: row; align-items: center; gap: 6px; font-size: 13px">Dari<input v-model="from" type="date" class="input" style="width: auto; min-height: 40px" :max="to" @change="preset = ''" /></label>
      <label class="field" style="flex-direction: row; align-items: center; gap: 6px; font-size: 13px">Sampai<input v-model="to" type="date" class="input" style="width: auto; min-height: 40px" :min="from" :max="todayISO()" @change="preset = ''" /></label>
      <span v-if="loading" style="font-size: 13px; color: var(--muted)">Memuat…</span>
    </div>

    <template v-if="data && s">
      <div class="tiles">
        <div class="card" style="padding: 16px">
          <div style="font-size: 13px; color: var(--muted); font-weight: 700">Penjualan bersih</div>
          <div class="num" style="font-size: 26px; font-weight: 800">{{ rp(s.total) }}</div>
          <div class="num" style="font-size: 13px; color: var(--muted)">{{ s.orders }} transaksi · rata-rata {{ rp(s.average) }}</div>
        </div>
        <div class="card" style="padding: 16px">
          <div style="font-size: 13px; color: var(--muted); font-weight: 700">Item terjual</div>
          <div class="num" style="font-size: 26px; font-weight: 800">{{ num(s.items) }}</div>
          <div class="num" style="font-size: 13px; color: var(--muted)">Dine-in {{ data.byType.DINE_IN.count }} · Take away {{ data.byType.TAKE_AWAY.count }}</div>
        </div>
        <div class="card" style="padding: 16px">
          <div style="font-size: 13px; color: var(--muted); font-weight: 700">Pajak & service</div>
          <div class="num" style="font-size: 20px; font-weight: 800">{{ rp(s.tax) }} <span style="font-size: 13px; color: var(--muted); font-weight: 600">pajak</span></div>
          <div class="num" style="font-size: 13px; color: var(--muted)">Service {{ rp(s.service) }} · Diskon {{ rp(s.discount) }}</div>
        </div>
        <div class="card" style="padding: 16px">
          <div style="font-size: 13px; color: var(--muted); font-weight: 700">Batal & void</div>
          <div class="num" style="font-size: 20px; font-weight: 800">{{ s.cancelled }} batal · {{ s.voids }} void</div>
          <div class="num" style="font-size: 13px; color: var(--muted)">Nilai batal {{ rp(s.cancelledTotal) }}</div>
        </div>
      </div>

      <section v-if="multiDay" class="card" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
        <h2 style="margin: 0; font-size: 16px; font-weight: 700">Per hari</h2>
        <div class="bars" role="list" aria-label="Penjualan per hari">
          <div v-for="d in data.byDay" :key="d.date" role="listitem" class="bar-col" :title="dayLabel(d.date) + ': ' + rp(d.total) + ', ' + d.count + ' transaksi'" :aria-label="dayLabel(d.date) + ' ' + rp(d.total)">
            <div class="bar" :style="{ height: Math.max(2, (d.total / maxDay) * 100) + '%' }" />
            <span class="bar-x num">{{ dayLabel(d.date) }}</span>
          </div>
        </div>
      </section>

      <div class="sum-cols">
        <section class="card" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
          <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap">
            <h2 style="margin: 0; font-size: 16px; font-weight: 700">Per jam</h2>
            <span v-if="busiest?.count" class="num" style="font-size: 13px; color: var(--muted)">Paling ramai {{ pad(busiest.hour) }}.00–{{ pad(busiest.hour + 1) }}.00</span>
          </div>
          <div class="bars" role="list" aria-label="Penjualan per jam">
            <div v-for="h in hours" :key="h.hour" role="listitem" class="bar-col" :title="pad(h.hour) + '.00: ' + rp(h.total) + ', ' + h.count + ' transaksi'" :aria-label="'Jam ' + pad(h.hour) + ' ' + rp(h.total)">
              <div class="bar" :style="{ height: Math.max(h.total ? 3 : 0, (h.total / maxHour) * 100) + '%', opacity: busiest && h.hour === busiest.hour ? 1 : 0.7 }" />
              <span class="bar-x num">{{ pad(h.hour) }}</span>
            </div>
          </div>
        </section>
        <section class="card" style="padding: 16px; display: flex; flex-direction: column; gap: 12px">
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Metode bayar</h2>
          <div v-for="m in data.byMethod" :key="m.method" style="display: flex; flex-direction: column; gap: 4px">
            <div class="num" style="display: flex; justify-content: space-between; font-size: 14px"><span style="font-weight: 600">{{ m.label }} <span style="color: var(--muted); font-weight: 500">· {{ m.count }}×</span></span><b>{{ rp(m.amount) }}</b></div>
            <div style="height: 8px; border-radius: 999px; background: var(--surface-2)"><div :style="{ height: '8px', borderRadius: '999px', background: 'var(--accent)', width: Math.max(2, (m.amount / methodTotal) * 100) + '%' }" /></div>
          </div>
          <p v-if="!data.byMethod.length" style="margin: 0; color: var(--muted); font-size: 14px">Belum ada data.</p>
          <div v-if="data.overpay?.count" style="border-top: 1px dashed var(--border); padding-top: 10px; display: flex; flex-direction: column; gap: 4px">
            <div style="font-weight: 700; font-size: 14px">Kelebihan bayar non-tunai · {{ data.overpay.count }}×</div>
            <div class="num" style="display: flex; justify-content: space-between; font-size: 14px"><span>Jadi tip</span><b>{{ rp(data.overpay.tips) }}</b></div>
            <div class="num" style="display: flex; justify-content: space-between; font-size: 14px"><span>Dikembalikan tunai dari laci</span><b>{{ rp(data.overpay.change) }}</b></div>
            <div v-for="o in data.overpay.byMethod" :key="o.method" class="num" style="font-size: 12px; color: var(--muted)">{{ o.label }}: {{ o.count }}× · tip {{ rp(o.tips) }} · kembali {{ rp(o.change) }}</div>
          </div>
        </section>
      </div>

      <div class="sum-cols">
        <section class="card" style="overflow: hidden">
          <h2 style="margin: 0; padding: 16px 16px 10px; font-size: 16px; font-weight: 700">Menu terlaris</h2>
          <div style="overflow-x: auto">
            <table class="t num" style="font-size: 14px; min-width: 420px">
              <thead><tr><th scope="col">#</th><th scope="col">Menu</th><th scope="col" style="width: 30%">Terjual</th><th scope="col" style="text-align: right">Penjualan</th></tr></thead>
              <tbody>
                <tr v-for="(p, i) in data.topProducts" :key="p.name">
                  <td style="color: var(--muted)">{{ i + 1 }}</td>
                  <th scope="row" style="font-weight: 600">{{ p.name }}</th>
                  <td><div style="display: flex; align-items: center; gap: 8px"><div style="flex: 1; height: 6px; border-radius: 999px; background: var(--surface-2)"><div :style="{ height: '6px', borderRadius: '999px', background: 'var(--accent)', width: (p.qty / maxTop) * 100 + '%' }" /></div>{{ p.qty }}</div></td>
                  <td style="text-align: right; font-weight: 700">{{ rp(p.total) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="!data.topProducts.length" style="margin: 0; padding: 20px 16px; color: var(--muted); text-align: center">Belum ada data.</p>
        </section>
        <section class="card" style="overflow: hidden">
          <h2 style="margin: 0; padding: 16px 16px 10px; font-size: 16px; font-weight: 700">Per kasir</h2>
          <table class="t num" style="font-size: 14px">
            <thead><tr><th scope="col">Kasir</th><th scope="col" style="text-align: right">Transaksi</th><th scope="col" style="text-align: right">Total</th></tr></thead>
            <tbody>
              <tr v-for="c in data.byCashier" :key="c.name"><th scope="row" style="font-weight: 600">{{ c.name }}</th><td style="text-align: right">{{ c.count }}</td><td style="text-align: right; font-weight: 700">{{ rp(c.total) }}</td></tr>
            </tbody>
          </table>
          <p v-if="!data.byCashier.length" style="margin: 0; padding: 20px 16px; color: var(--muted); text-align: center">Belum ada data.</p>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.bars { display: flex; align-items: stretch; gap: 4px; height: 180px; padding-bottom: 22px; position: relative; }
.bar-col { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; position: relative; }
.bar { width: 100%; max-width: 36px; border-radius: 6px 6px 2px 2px; background: var(--accent); }
.bar-x { position: absolute; bottom: -20px; font-size: 11px; color: var(--muted); white-space: nowrap; }
</style>
