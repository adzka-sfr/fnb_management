<script setup lang="ts">
import { computed } from 'vue';
import type { Order, ReceiptDesign } from '../lib/types';
import { clock, num, shortDate } from '../lib/format';
import { DEFAULT_RECEIPT } from '../lib/receipt';
import { useSession } from '../stores/session';

/** Struk sesuai desain pemilik (Pengaturan › Desain struk). `design` dipakai untuk pratinjau. */
const props = defineProps<{ order: Order; design?: ReceiptDesign }>();
const s = useSession();
const d = computed<ReceiptDesign>(() => props.design ?? s.me?.receipt ?? DEFAULT_RECEIPT);
const size = computed(() => ({ sm: 11, md: 12.5, lg: 14 })[d.value.fontSize]);
const style = computed(() => ({
  width: d.value.paper === '80' ? '80mm' : '58mm',
  maxWidth: '100%',
  margin: '0 auto',
  background: '#fff',
  color: '#1a1a1a',
  borderRadius: '12px',
  border: '1px solid var(--border)',
  padding: '16px 12px',
  fontFamily: d.value.font === 'mono' ? "'JetBrains Mono', ui-monospace, monospace" : "var(--font)",
  fontSize: size.value + 'px',
  lineHeight: 1.55,
  '--paper': d.value.paper === '80' ? '80mm' : '58mm',
}));
const head = computed(() => ({ textAlign: d.value.align }));
const modText = (it: Order['items'][number]) => it.modifiers.map((m) => (m.name === 'Normal' ? m.groupName + ' normal' : m.name)).join(', ');
</script>
<template>
  <div class="print-area" :style="style">
    <div :style="head">
      <img v-if="d.showLogo && d.logoUrl" :src="d.logoUrl" alt="" :style="{ display: 'block', maxWidth: '60%', maxHeight: '72px', margin: d.align === 'center' ? '0 auto 6px' : '0 0 6px', objectFit: 'contain', filter: 'grayscale(1)' }" />
      <div v-if="d.showName" :style="{ fontWeight: 700, fontSize: size + 2 + 'px', textTransform: 'uppercase' }">{{ order.outlet.name }}</div>
      <div v-if="d.headerNote" style="white-space: pre-line">{{ d.headerNote }}</div>
      <div v-if="d.showAddress && order.outlet.address">{{ order.outlet.address }}</div>
      <div v-if="d.showPhone && order.outlet.phone">{{ order.outlet.phone }}</div>
    </div>
    <template v-if="d.showOrderNo || d.showDateTime || d.showCashier || d.showOrderType">
      <div style="border-top: 1px dashed #8a8a8a; margin: 8px 0" />
      <div v-if="d.showOrderNo || d.showDateTime" style="display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap"><span v-if="d.showOrderNo">{{ order.no }}</span><span v-if="d.showDateTime">{{ shortDate(order.createdAt) }} {{ clock(order.createdAt) }}</span></div>
      <div v-if="d.showCashier || d.showOrderType" style="display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap"><span v-if="d.showCashier">Kasir: {{ order.cashier.split(' ')[0] }}</span><span v-if="d.showOrderType">{{ order.type === 'DINE_IN' ? 'Dine-in · Meja ' + order.tableNo : 'Take away' }}</span></div>
    </template>
    <div style="border-top: 1px dashed #8a8a8a; margin: 8px 0" />
    <div v-for="it in order.items" :key="it.id">
      <div>{{ it.name }}</div>
      <div v-if="d.showModifiers && it.modifiers.length" style="padding-left: 10px; font-size: 0.92em">- {{ modText(it) }}</div>
      <div v-if="d.showNotes && it.note" style="padding-left: 10px; font-size: 0.92em">- Catatan: {{ it.note }}</div>
      <div style="display: flex; justify-content: space-between"><span>{{ it.qty }} x {{ num(it.unitPrice) }}</span><span>{{ num(it.total) }}</span></div>
    </div>
    <div style="border-top: 1px dashed #8a8a8a; margin: 8px 0" />
    <div style="display: flex; justify-content: space-between"><span>Subtotal</span><span>{{ num(order.subtotal) }}</span></div>
    <div v-if="order.discount" style="display: flex; justify-content: space-between"><span>Diskon{{ order.discountRate ? ' ' + order.discountRate + '%' : '' }}</span><span>-{{ num(order.discount) }}</span></div>
    <div v-if="order.service" style="display: flex; justify-content: space-between"><span>Service {{ order.serviceRate }}%</span><span>{{ num(order.service) }}</span></div>
    <div v-if="order.taxRate" style="display: flex; justify-content: space-between"><span>Pajak {{ order.taxRate }}%</span><span>{{ num(order.tax) }}</span></div>
    <div v-if="order.rounding" style="display: flex; justify-content: space-between"><span>Pembulatan</span><span>{{ order.rounding < 0 ? '-' : '' }}{{ num(Math.abs(order.rounding)) }}</span></div>
    <div :style="{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: size + 1.5 + 'px' }"><span>TOTAL</span><span>{{ num(order.total) }}</span></div>
    <template v-if="d.showPayment && order.payments?.length">
      <template v-for="(p, i) in order.payments" :key="i">
        <div style="display: flex; justify-content: space-between"><span>{{ p.label }}</span><span>{{ num(p.method === 'CASH' ? p.received : p.received || p.amount) }}</span></div>
        <div v-if="p.ref" style="padding-left: 10px; font-size: 0.92em">Ref: {{ p.ref }}</div>
        <div v-if="p.tip" style="display: flex; justify-content: space-between; padding-left: 10px; font-size: 0.92em"><span>Tip / lebih bayar</span><span>{{ num(p.tip) }}</span></div>
      </template>
      <div v-if="order.payments.some((p) => p.change)" style="display: flex; justify-content: space-between"><span>Kembali</span><span>{{ num(order.payments.reduce((a, p) => a + p.change, 0)) }}</span></div>
    </template>
    <template v-else-if="order.payment && d.showPayment">
      <div style="display: flex; justify-content: space-between"><span>Tunai</span><span>{{ num(order.payment.received) }}</span></div>
      <div style="display: flex; justify-content: space-between"><span>Kembali</span><span>{{ num(order.payment.change) }}</span></div>
    </template>
    <template v-if="order.member">
      <div style="border-top: 1px dashed #8a8a8a; margin: 8px 0" />
      <div>Member: {{ order.member.name }}</div>
      <div v-if="order.pointsUsed" style="display: flex; justify-content: space-between"><span>Poin ditukar</span><span>-{{ num(order.pointsUsed) }}</span></div>
      <div v-if="order.pointsEarned" style="display: flex; justify-content: space-between"><span>Poin didapat</span><span>+{{ num(order.pointsEarned) }}</span></div>
      <div style="display: flex; justify-content: space-between"><span>Sisa poin</span><span>{{ num(order.member.points) }}</span></div>
    </template>
    <div v-if="order.status === 'OPEN'" style="text-align: center; font-weight: 700">BELUM DIBAYAR</div>
    <div v-if="order.status === 'CANCELLED'" style="text-align: center; font-weight: 700">DIBATALKAN</div>
    <template v-if="d.footer">
      <div style="border-top: 1px dashed #8a8a8a; margin: 8px 0" />
      <div style="white-space: pre-line" :style="head">{{ d.footer }}</div>
    </template>
  </div>
</template>
