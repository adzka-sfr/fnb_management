<script setup lang="ts">
import { computed } from 'vue';
import { clock, num, shortDate } from '../lib/format';
import type { ShiftReport } from '../lib/types';
import { DEFAULT_RECEIPT } from '../lib/receipt';
import { useSession } from '../stores/session';

/** Laporan X (shift berjalan) atau Z (tutup kas) dalam format struk thermal, siap dicetak. */
const props = defineProps<{ r: ShiftReport; blind?: boolean }>();
const s = useSession();
const paper = computed(() => (s.me?.receipt ?? DEFAULT_RECEIPT).paper);
const diff = computed(() => props.r.cash.difference);
</script>
<template>
  <div class="print-area" :style="{ width: paper === '80' ? '80mm' : '58mm', maxWidth: '100%', margin: '0 auto', background: '#fff', color: '#1a1a1a', borderRadius: '12px', border: '1px solid var(--border)', padding: '16px 12px', fontFamily: `'JetBrains Mono', ui-monospace, monospace`, fontSize: '12px', lineHeight: 1.55, '--paper': paper === '80' ? '80mm' : '58mm' }">
    <div style="text-align: center">
      <div style="font-weight: 700; text-transform: uppercase">{{ s.me?.outlet?.name }}</div>
      <div style="font-weight: 700">LAPORAN {{ r.kind }} {{ r.kind === 'Z' ? '(TUTUP KAS)' : '(SEMENTARA)' }}</div>
    </div>
    <div class="hr" />
    <div class="row"><span>Buka</span><span>{{ shortDate(r.shift.openedAt) }} {{ clock(r.shift.openedAt) }}</span></div>
    <div class="row"><span>Oleh</span><span>{{ r.shift.openedByName }}</span></div>
    <template v-if="r.shift.closedAt">
      <div class="row"><span>Tutup</span><span>{{ shortDate(r.shift.closedAt) }} {{ clock(r.shift.closedAt) }}</span></div>
      <div class="row"><span>Oleh</span><span>{{ r.shift.closedByName }}</span></div>
    </template>
    <div v-else class="row"><span>Dicetak</span><span>{{ clock(new Date()) }}</span></div>
    <div class="hr" />
    <div class="row"><span>Transaksi</span><span>{{ r.sales.orders }}</span></div>
    <div class="row"><span>Item terjual</span><span>{{ r.sales.items }}</span></div>
    <div class="row"><span>Subtotal</span><span>{{ num(r.sales.subtotal) }}</span></div>
    <div v-if="r.sales.discount" class="row"><span>Diskon</span><span>-{{ num(r.sales.discount) }}</span></div>
    <div v-if="r.sales.service" class="row"><span>Service</span><span>{{ num(r.sales.service) }}</span></div>
    <div class="row"><span>Pajak</span><span>{{ num(r.sales.tax) }}</span></div>
    <div v-if="r.sales.rounding" class="row"><span>Pembulatan</span><span>{{ num(r.sales.rounding) }}</span></div>
    <div class="row" style="font-weight: 700"><span>TOTAL</span><span>{{ num(r.sales.total) }}</span></div>
    <div class="hr" />
    <div style="font-weight: 700">Per metode bayar</div>
    <div v-for="m in r.byMethod" :key="m.method" class="row"><span>{{ m.label }} ({{ m.count }})</span><span>{{ num(m.amount) }}</span></div>
    <div v-if="!r.byMethod.length">-</div>
    <div class="hr" />
    <div style="font-weight: 700">Kas tunai</div>
    <div class="row"><span>Modal awal</span><span>{{ num(r.cash.opening) }}</span></div>
    <div class="row"><span>Penjualan tunai</span><span>{{ num(r.cash.sales) }}</span></div>
    <div class="row"><span>Kas masuk</span><span>{{ num(r.cash.in) }}</span></div>
    <div class="row"><span>Kas keluar</span><span>-{{ num(r.cash.out) }}</span></div>
    <div v-if="r.cash.overpayChange" class="row"><span>Kembalian lebih bayar non-tunai</span><span>-{{ num(r.cash.overpayChange) }}</span></div>
    <div v-if="!blind" class="row" style="font-weight: 700"><span>Seharusnya</span><span>{{ num(r.cash.expected) }}</span></div>
    <template v-if="r.cash.counted !== null">
      <div class="row"><span>Dihitung</span><span>{{ num(r.cash.counted) }}</span></div>
      <div class="row" style="font-weight: 700"><span>Selisih</span><span>{{ diff! > 0 ? '+' : diff! < 0 ? '-' : '' }}{{ num(Math.abs(diff ?? 0)) }}</span></div>
    </template>
    <template v-if="r.tips?.length">
      <div class="hr" />
      <div style="font-weight: 700">Tip (lebih bayar non-tunai)</div>
      <div v-for="t in r.tips" :key="t.method" class="row"><span>{{ t.label }} ({{ t.count }}x)</span><span>{{ num(t.amount) }}</span></div>
    </template>
    <template v-if="r.moves.length">
      <div class="hr" />
      <div style="font-weight: 700">Kas masuk/keluar</div>
      <div v-for="m in r.moves" :key="m.id" class="row"><span>{{ clock(m.createdAt) }} {{ m.type === 'IN' ? '+' : '-' }} {{ m.note }}</span><span>{{ num(m.amount) }}</span></div>
    </template>
    <template v-if="r.perCashier.length > 1">
      <div class="hr" />
      <div style="font-weight: 700">Per kasir</div>
      <div v-for="c in r.perCashier" :key="c.name" class="row"><span>{{ c.name.split(' ')[0] }} ({{ c.count }})</span><span>{{ num(c.total) }}</span></div>
    </template>
    <template v-if="r.activity.some((a) => a.action === 'item.void' || a.action === 'order.cancel')">
      <div class="hr" />
      <div style="font-weight: 700">Void & batal</div>
      <div v-for="(a, i) in r.activity.filter((x) => x.action === 'item.void' || x.action === 'order.cancel')" :key="i" style="font-size: 0.92em">{{ clock(a.createdAt) }} {{ a.summary }}<span v-if="a.approvedByName"> (ok: {{ a.approvedByName.split(' ')[0] }})</span></div>
    </template>
    <div class="hr" />
    <div style="display: flex; justify-content: space-between; margin-top: 18px; gap: 8px"><span>Kasir: ________</span><span>Manajer: ________</span></div>
  </div>
</template>
<style scoped>
.row { display: flex; justify-content: space-between; gap: 8px; }
.hr { border-top: 1px dashed #8a8a8a; margin: 8px 0; }
</style>
