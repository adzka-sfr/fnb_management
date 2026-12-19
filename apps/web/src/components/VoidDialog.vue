<script setup lang="ts">
import { computed, ref } from 'vue';
import Sheet from './Sheet.vue';
import { rp } from '../lib/format';
import type { OrderItem } from '../lib/types';

/** Void item yang sudah dikirim (pesanan belum dibayar). Kasir butuh PIN manajer. */
const props = defineProps<{ item: OrderItem; canApprove: boolean }>();
const emit = defineEmits<{ close: []; save: [{ qty: number; reason: string }] }>();
const qty = ref(props.item.qty);
const reason = ref('');
const REASONS = ['Salah input', 'Pelanggan batal', 'Menu habis', 'Pesanan terlalu lama'];
const valid = computed(() => qty.value >= 1 && qty.value <= props.item.qty && reason.value.trim().length >= 3);
</script>
<template>
  <Sheet :title="'Void ' + item.name" :subtitle="item.qty + ' × ' + rp(item.unitPrice)" :width="420" :z="70" @close="emit('close')">
    <form id="void-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="valid && emit('save', { qty, reason: reason.trim() })">
      <div class="field">
        Jumlah yang di-void
        <div style="display: flex; align-items: center; gap: 8px">
          <button type="button" class="btn" style="width: 48px" :disabled="qty <= 1" aria-label="Kurangi" @click="qty--">−</button>
          <output class="num" style="min-width: 48px; text-align: center; font-size: 22px; font-weight: 800">{{ qty }}</output>
          <button type="button" class="btn" style="width: 48px" :disabled="qty >= item.qty" aria-label="Tambah" @click="qty++">+</button>
          <span class="num" style="margin-left: auto; font-weight: 700">− {{ rp(item.unitPrice * qty) }}</span>
        </div>
      </div>
      <div style="display: flex; gap: 6px; flex-wrap: wrap">
        <button v-for="r in REASONS" :key="r" type="button" class="press" :aria-pressed="reason === r" :style="{ minHeight: '40px', padding: '0 12px', borderRadius: '999px', border: '1.5px solid ' + (reason === r ? 'var(--accent)' : 'var(--border)'), background: reason === r ? 'var(--accent-soft)' : 'var(--surface)', fontWeight: 600, fontSize: '13px' }" @click="reason = r">{{ r }}</button>
      </div>
      <label class="field">Alasan<input v-model="reason" class="input" maxlength="255" required minlength="3" /></label>
      <p style="margin: 0; font-size: 13px; color: var(--muted)">Stok menu dikembalikan. {{ canApprove ? '' : 'Perlu PIN manajer.' }} Tercatat di Jejak aktivitas.</p>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <button type="button" class="btn" @click="emit('close')">Batal</button>
        <button type="submit" form="void-form" class="btn btn-primary" style="background: var(--danger); color: #fff" :disabled="!valid" :style="{ opacity: valid ? 1 : 0.5 }">Void item</button>
      </div>
    </template>
  </Sheet>
</template>
