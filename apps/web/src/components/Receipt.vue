<script setup lang="ts">
import type { Order } from '../lib/types';
import { clock, num, shortDate } from '../lib/format';
defineProps<{ order: Order }>();
</script>
<template>
  <div class="print-area" style="background: #fff; color: #1a1a1a; border-radius: 12px; border: 1px solid var(--border); padding: 18px 16px; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12.5px; line-height: 1.6">
    <div style="text-align: center; font-weight: 600; font-size: 14px; text-transform: uppercase">{{ order.outlet.name }}</div>
    <div v-if="order.outlet.address" style="text-align: center">{{ order.outlet.address }}</div>
    <div v-if="order.outlet.phone" style="text-align: center">{{ order.outlet.phone }}</div>
    <div style="border-top: 1px dashed #8a8a8a; margin: 10px 0" />
    <div style="display: flex; justify-content: space-between; gap: 8px"><span>{{ order.no }}</span><span>{{ shortDate(order.createdAt) }} {{ clock(order.createdAt) }}</span></div>
    <div style="display: flex; justify-content: space-between; gap: 8px"><span>Kasir: {{ order.cashier.split(' ')[0] }}</span><span>{{ order.type === 'DINE_IN' ? 'Dine-in · Meja ' + order.tableNo : 'Take away' }}</span></div>
    <div style="border-top: 1px dashed #8a8a8a; margin: 10px 0" />
    <div v-for="it in order.items" :key="it.id">
      <div>{{ it.name }}</div>
      <div v-if="it.modifiers.length" style="padding-left: 10px; font-size: 11.5px">- {{ it.modifiers.map((m) => (m.name === 'Normal' ? m.groupName + ' normal' : m.name)).join(', ') }}</div>
      <div v-if="it.note" style="padding-left: 10px; font-size: 11.5px">- Catatan: {{ it.note }}</div>
      <div style="display: flex; justify-content: space-between"><span>{{ it.qty }} x {{ num(it.unitPrice) }}</span><span>{{ num(it.total) }}</span></div>
    </div>
    <div style="border-top: 1px dashed #8a8a8a; margin: 10px 0" />
    <div style="display: flex; justify-content: space-between"><span>Subtotal</span><span>{{ num(order.subtotal) }}</span></div>
    <div v-if="order.taxRate" style="display: flex; justify-content: space-between"><span>Pajak {{ order.taxRate }}%</span><span>{{ num(order.tax) }}</span></div>
    <div style="display: flex; justify-content: space-between; font-weight: 600; font-size: 14px"><span>TOTAL</span><span>{{ num(order.total) }}</span></div>
    <template v-if="order.payment">
      <div style="display: flex; justify-content: space-between"><span>Tunai</span><span>{{ num(order.payment.received) }}</span></div>
      <div style="display: flex; justify-content: space-between"><span>Kembali</span><span>{{ num(order.payment.change) }}</span></div>
    </template>
    <div v-else-if="order.status === 'OPEN'" style="text-align: center; font-weight: 600">BELUM DIBAYAR</div>
    <div v-if="order.status === 'CANCELLED'" style="text-align: center; font-weight: 600">DIBATALKAN</div>
    <div style="border-top: 1px dashed #8a8a8a; margin: 10px 0" />
    <div style="text-align: center">{{ order.outlet.receiptFooter || 'Terima kasih, sampai jumpa lagi!' }}</div>
  </div>
</template>
