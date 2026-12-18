<script setup lang="ts">
import Sheet from './Sheet.vue';
import Receipt from './Receipt.vue';
import Icon from './Icon.vue';
import { rp } from '../lib/format';
import type { Order } from '../lib/types';
defineProps<{ order: Order; primaryLabel?: string }>();
const emit = defineEmits<{ close: []; primary: [] }>();
const print = () => window.print();
</script>
<template>
  <Sheet :title="order.status === 'PAID' ? 'Transaksi berhasil' : order.status === 'OPEN' ? 'Pesanan disimpan' : 'Pesanan dibatalkan'" :subtitle="order.payment ? 'Kembalian ' + rp(order.payment.change) : order.no" :width="420" @close="emit('close')">
    <Receipt :order="order" />
    <template #footer>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
        <button class="btn hov press" style="min-height: 52px; border-radius: 14px" @click="print"><Icon name="printer" :size="18" />Cetak struk</button>
        <button class="btn btn-primary press" style="min-height: 52px; border-radius: 14px" @click="emit('primary')">{{ primaryLabel ?? 'Transaksi baru' }}</button>
      </div>
    </template>
  </Sheet>
</template>
