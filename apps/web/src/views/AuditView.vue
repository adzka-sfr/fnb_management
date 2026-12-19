<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api';
import { clock, pad, shortDate, todayISO } from '../lib/format';
import { useToast } from '../stores/toast';

interface Row { id: string; action: string; summary: string; userName: string; approvedByName: string | null; createdAt: string }

const toast = useToast();
const GROUPS = [
  { id: '', label: 'Semua' },
  { id: 'void', label: 'Void & batal' },
  { id: 'discount', label: 'Diskon' },
  { id: 'cash', label: 'Kas & shift' },
];
const ACTION: Record<string, { label: string; icon: string; color: string }> = {
  'item.void': { label: 'Void item', icon: 'undo', color: 'var(--danger)' },
  'order.cancel': { label: 'Batal pesanan', icon: 'trash', color: 'var(--danger)' },
  'order.discount': { label: 'Diskon', icon: 'percent', color: 'var(--warn)' },
  'order.discount_remove': { label: 'Hapus diskon', icon: 'percent', color: 'var(--muted)' },
  'cash.in': { label: 'Kas masuk', icon: 'plus', color: 'var(--success)' },
  'cash.out': { label: 'Kas keluar', icon: 'minus', color: 'var(--danger)' },
  'shift.open': { label: 'Buka kas', icon: 'unlock', color: 'var(--accent-text)' },
  'shift.close': { label: 'Tutup kas', icon: 'lock', color: 'var(--accent-text)' },
};
const back = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const group = ref('');
const from = ref(back(6));
const to = ref(todayISO());
const rows = ref<Row[]>([]);
const loading = ref(false);
async function load() {
  loading.value = true;
  try {
    rows.value = (await api<{ rows: Row[] }>(`/audit?from=${from.value}&to=${to.value}${group.value ? '&group=' + group.value : ''}`)).rows;
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    loading.value = false;
  }
}
onMounted(load);
watch([group, from, to], load);
</script>

<template>
  <div class="page" style="max-width: 1000px">
    <div>
      <h1 class="page-title">Jejak aktivitas</h1>
      <p class="page-sub">Semua void, pembatalan, diskon, dan kas masuk/keluar beserta siapa yang melakukan dan siapa yang menyetujui.</p>
    </div>
    <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
      <div role="tablist" aria-label="Jenis aktivitas" style="display: flex; gap: 6px; flex-wrap: wrap">
        <button v-for="g in GROUPS" :key="g.id" role="tab" :aria-selected="group === g.id" class="press" :style="{ minHeight: '40px', padding: '0 14px', borderRadius: '999px', border: '1px solid ' + (group === g.id ? 'var(--accent)' : 'var(--border)'), background: group === g.id ? 'var(--accent)' : 'var(--surface)', color: group === g.id ? 'var(--on-accent)' : 'var(--text)', fontWeight: 600, fontSize: '13px' }" @click="group = g.id">{{ g.label }}</button>
      </div>
      <label class="field" style="flex-direction: row; align-items: center; gap: 6px; font-size: 13px">Dari<input v-model="from" type="date" class="input" style="width: auto; min-height: 40px" :max="to" /></label>
      <label class="field" style="flex-direction: row; align-items: center; gap: 6px; font-size: 13px">Sampai<input v-model="to" type="date" class="input" style="width: auto; min-height: 40px" :min="from" :max="todayISO()" /></label>
    </div>
    <section class="card" style="overflow: hidden">
      <div v-for="r in rows" :key="r.id" style="display: flex; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--border); align-items: flex-start">
        <span :style="{ width: '36px', height: '36px', borderRadius: '10px', display: 'grid', placeItems: 'center', flex: 'none', background: 'var(--surface-2)', color: ACTION[r.action]?.color ?? 'var(--muted)' }"><Icon :name="ACTION[r.action]?.icon ?? 'shield'" :size="18" /></span>
        <div style="flex: 1; min-width: 0">
          <div style="font-weight: 700; font-size: 14px">{{ ACTION[r.action]?.label ?? r.action }}</div>
          <div style="font-size: 14px">{{ r.summary }}</div>
          <div class="num" style="font-size: 12px; color: var(--muted)">
            {{ shortDate(r.createdAt) }} {{ clock(r.createdAt) }} · oleh {{ r.userName }}<template v-if="r.approvedByName"> · <b style="color: var(--text)">disetujui {{ r.approvedByName }}</b></template>
          </div>
        </div>
      </div>
      <p v-if="!rows.length" style="margin: 0; padding: 28px 16px; text-align: center; color: var(--muted)">{{ loading ? 'Memuat…' : 'Belum ada aktivitas di rentang ini.' }}</p>
    </section>
  </div>
</template>
