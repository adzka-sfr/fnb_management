<script setup lang="ts">
import { computed, ref } from 'vue';
import Sheet from './Sheet.vue';
import { rp } from '../lib/format';

/** Diskon manual: persen atau nominal, dengan alasan. Kasir butuh PIN manajer saat disimpan. */
const props = defineProps<{ subtotal: number; rate?: number; amount?: number; note?: string | null; canApprove: boolean }>();
const emit = defineEmits<{ close: []; save: [{ rate: number; amount: number; note: string }]; remove: [] }>();
const mode = ref<'rate' | 'amount'>(props.amount && !props.rate ? 'amount' : 'rate');
const rate = ref(props.rate ? String(props.rate) : '');
const amount = ref(props.amount && !props.rate ? String(props.amount) : '');
const note = ref(props.note ?? '');
const value = computed(() => (mode.value === 'rate' ? Math.min(100, Number(rate.value) || 0) : Number(amount.value) || 0));
const cut = computed(() => (mode.value === 'rate' ? Math.round((props.subtotal * value.value) / 100) : Math.min(props.subtotal, value.value)));
const valid = computed(() => value.value > 0 && (mode.value === 'rate' ? value.value <= 100 : value.value <= props.subtotal) && note.value.trim().length >= 3);
const has = computed(() => !!(props.rate || props.amount));
function save() {
  if (!valid.value) return;
  emit('save', mode.value === 'rate' ? { rate: value.value, amount: 0, note: note.value.trim() } : { rate: 0, amount: value.value, note: note.value.trim() });
}
</script>
<template>
  <Sheet title="Diskon" :subtitle="'Subtotal ' + rp(subtotal)" :width="420" :z="70" @close="emit('close')">
    <form id="disc-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="save">
      <div role="radiogroup" aria-label="Jenis diskon" style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; background: var(--surface-2); border-radius: 12px">
        <button v-for="m in (['rate', 'amount'] as const)" :key="m" type="button" role="radio" :aria-checked="mode === m" :style="{ minHeight: '40px', borderRadius: '9px', border: 0, fontWeight: 700, background: mode === m ? 'var(--surface)' : 'transparent', color: mode === m ? 'var(--text)' : 'var(--muted)', boxShadow: mode === m ? '0 1px 3px rgba(0,0,0,.12)' : 'none' }" @click="mode = m">{{ m === 'rate' ? 'Persen (%)' : 'Nominal (Rp)' }}</button>
      </div>
      <label v-if="mode === 'rate'" class="field">Persen diskon<input v-model="rate" class="input num" inputmode="numeric" type="number" min="1" max="100" placeholder="10" autofocus /></label>
      <label v-else class="field">Nominal diskon<input v-model="amount" class="input num" inputmode="numeric" type="number" min="1" :max="subtotal" placeholder="5000" autofocus /></label>
      <div v-if="mode === 'rate'" style="display: flex; gap: 6px; flex-wrap: wrap">
        <button v-for="p in [5, 10, 15, 20, 50]" :key="p" type="button" class="press num" :aria-pressed="rate === String(p)" :style="{ minHeight: '40px', padding: '0 14px', borderRadius: '999px', border: '1.5px solid ' + (rate === String(p) ? 'var(--accent)' : 'var(--border)'), background: rate === String(p) ? 'var(--accent-soft)' : 'var(--surface)', fontWeight: 700 }" @click="rate = String(p)">{{ p }}%</button>
      </div>
      <label class="field">Alasan<input v-model="note" class="input" maxlength="120" required minlength="3" placeholder="Contoh: pelanggan tetap, kompensasi pesanan lama" /></label>
      <div class="num" style="padding: 10px 12px; border-radius: 12px; background: var(--accent-soft); display: flex; justify-content: space-between; font-weight: 700"><span>Potongan</span><span>− {{ rp(cut) }}</span></div>
      <p v-if="!canApprove" style="margin: 0; font-size: 13px; color: var(--muted)">Diskon perlu PIN manajer. Dialog PIN muncul setelah kamu menekan Terapkan.</p>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px">
        <button v-if="has" type="button" class="btn" style="color: var(--danger)" @click="emit('remove')">Hapus diskon</button>
        <div style="flex: 1" />
        <button type="button" class="btn" @click="emit('close')">Batal</button>
        <button type="submit" form="disc-form" class="btn btn-primary" :disabled="!valid" :style="{ opacity: valid ? 1 : 0.5 }">Terapkan</button>
      </div>
    </template>
  </Sheet>
</template>
