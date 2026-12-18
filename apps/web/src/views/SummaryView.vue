<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api } from '../lib/api';
import { clock, longDate, rp } from '../lib/format';
import { useToast } from '../stores/toast';

interface Summary {
  date: string; sales: number; count: number; average: number; itemsSold: number; openCount: number;
  yesterday: { sales: number; count: number };
  top: { name: string; qty: number; total: number }[];
  split: { dineIn: { count: number; total: number }; takeAway: { count: number; total: number } };
  recent: { id: string; no: string; type: 'DINE_IN' | 'TAKE_AWAY'; tableNo: string | null; total: number; createdAt: string; itemCount: number }[];
}
const toast = useToast();
const d = ref<Summary | null>(null);
onMounted(async () => {
  try {
    d.value = await api<Summary>('/reports/today');
  } catch (e) {
    toast.err((e as Error).message);
  }
});
function vs(cur: number, prev: number) {
  if (!prev) return 'Kemarin belum ada penjualan';
  const p = Math.round(((cur - prev) / prev) * 100);
  return (p >= 0 ? 'Naik ' : 'Turun ') + Math.abs(p) + '% dari kemarin';
}
const kpis = computed(() =>
  d.value
    ? [
        { label: 'Total penjualan', value: rp(d.value.sales), note: vs(d.value.sales, d.value.yesterday.sales) },
        { label: 'Jumlah transaksi', value: String(d.value.count), note: d.value.openCount ? d.value.openCount + ' pesanan belum dibayar' : 'Semua pesanan lunas' },
        { label: 'Rata-rata per transaksi', value: rp(d.value.average), note: 'Dari transaksi lunas' },
        { label: 'Item terjual', value: String(d.value.itemsSold), note: 'Semua menu' },
      ]
    : [],
);
const maxTop = computed(() => Math.max(1, ...(d.value?.top.map((t) => t.qty) ?? [1])));
const dinePct = computed(() => {
  const s = d.value?.split;
  const n = (s?.dineIn.count ?? 0) + (s?.takeAway.count ?? 0);
  return n ? Math.round(((s?.dineIn.count ?? 0) / n) * 100) : 0;
});
</script>

<template>
  <div class="page">
    <div>
      <h1 class="page-title">Ringkasan penjualan hari ini</h1>
      <p class="page-sub">{{ longDate() }} · hanya pesanan lunas · semua pembayaran tunai</p>
    </div>
    <div class="kpis">
      <div v-for="k in kpis" :key="k.label" class="card" style="padding: 18px; display: flex; flex-direction: column; gap: 6px">
        <div style="font-size: 13px; color: var(--muted); font-weight: 500">{{ k.label }}</div>
        <div class="num" style="font-size: 26px; font-weight: 800; letter-spacing: -0.01em; line-height: 1.15">{{ k.value }}</div>
        <div style="font-size: 12px; color: var(--muted)">{{ k.note }}</div>
      </div>
    </div>
    <div v-if="d" class="sum-cols">
      <section class="card" style="overflow: hidden">
        <h2 style="margin: 0; padding: 16px 16px 12px; font-size: 16px; font-weight: 700">Transaksi terakhir</h2>
        <div style="overflow-x: auto">
          <table class="t num" style="min-width: 520px; font-size: 14px">
            <thead><tr><th scope="col">No. transaksi</th><th scope="col">Jam</th><th scope="col">Jenis</th><th scope="col" style="text-align: right">Item</th><th scope="col" style="text-align: right">Total</th></tr></thead>
            <tbody>
              <tr v-for="r in d.recent" :key="r.id">
                <th scope="row" style="font-weight: 600">{{ r.no }}</th>
                <td style="color: var(--muted)">{{ clock(r.createdAt) }}</td>
                <td><span class="chip" :style="{ background: r.type === 'DINE_IN' ? 'var(--accent-soft)' : 'var(--surface-2)', color: r.type === 'DINE_IN' ? 'var(--accent-text)' : 'var(--text)' }">{{ r.type === 'DINE_IN' ? 'Dine-in' : 'Take away' }}</span></td>
                <td style="text-align: right">{{ r.itemCount }}</td>
                <td style="text-align: right; font-weight: 700">{{ rp(r.total) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="!d.recent.length" style="margin: 0; padding: 24px 16px; color: var(--muted); text-align: center">Belum ada transaksi lunas hari ini.</p>
      </section>
      <div style="display: flex; flex-direction: column; gap: 16px">
        <section class="card" style="padding: 16px; display: flex; flex-direction: column; gap: 14px">
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Menu terlaris</h2>
          <div v-for="t in d.top" :key="t.name" style="display: flex; flex-direction: column; gap: 6px">
            <div class="num" style="display: flex; justify-content: space-between; gap: 8px; font-size: 14px"><span style="font-weight: 600">{{ t.name }}</span><span style="color: var(--muted)">{{ t.qty }} terjual</span></div>
            <div style="height: 8px; border-radius: 999px; background: var(--surface-2)"><div :style="{ height: '8px', borderRadius: '999px', background: 'var(--accent)', width: Math.max(4, (t.qty / maxTop) * 100) + '%' }" /></div>
          </div>
          <p v-if="!d.top.length" style="margin: 0; color: var(--muted); font-size: 14px">Belum ada data.</p>
        </section>
        <section class="card" style="padding: 16px; display: flex; flex-direction: column; gap: 12px">
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Dine-in dan take away</h2>
          <div style="display: flex; height: 14px; border-radius: 999px; overflow: hidden; gap: 3px; background: var(--surface-2)">
            <div :style="{ background: 'var(--accent)', width: dinePct + '%' }" />
            <div v-if="d.split.takeAway.count" style="background: var(--muted); flex: 1" />
          </div>
          <div class="num" style="display: flex; justify-content: space-between; gap: 12px; font-size: 14px; flex-wrap: wrap">
            <div style="display: flex; align-items: center; gap: 8px"><span style="width: 10px; height: 10px; border-radius: 3px; background: var(--accent)" /><span><b>Dine-in</b> {{ d.split.dineIn.count }} · {{ rp(d.split.dineIn.total) }}</span></div>
            <div style="display: flex; align-items: center; gap: 8px"><span style="width: 10px; height: 10px; border-radius: 3px; background: var(--muted)" /><span><b>Take away</b> {{ d.split.takeAway.count }} · {{ rp(d.split.takeAway.total) }}</span></div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
