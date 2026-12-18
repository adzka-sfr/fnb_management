<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Sheet from './Sheet.vue';
import { num, rp } from '../lib/format';

const props = defineProps<{ total: number; busy: boolean; allowSave?: boolean }>();
const emit = defineEmits<{ close: []; pay: [number]; save: [] }>();
const cashTxt = ref('');
const cash = computed(() => parseInt(cashTxt.value.replace(/\D/g, '') || '0', 10));
const quick = computed(() => {
  const t = props.total;
  const vals = [t, Math.ceil(t / 10000) * 10000, Math.ceil(t / 50000) * 50000, Math.ceil(t / 100000) * 100000, Math.ceil(t / 100000) * 100000 + 100000];
  return vals.filter((v, i, a) => v > 0 && a.indexOf(v) === i).slice(0, 4);
});
const enough = computed(() => cash.value >= props.total && props.total > 0);
const inputEl = ref<HTMLInputElement>();
onMounted(() => inputEl.value?.focus());
function onInput(e: Event) {
  const v = (e.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 10);
  cashTxt.value = v ? num(parseInt(v, 10)) : '';
}
</script>

<template>
  <Sheet title="Pembayaran tunai" :width="440" @close="emit('close')">
    <form style="display: flex; flex-direction: column; gap: 16px" @submit.prevent="enough && !busy && emit('pay', cash)">
      <div style="padding: 16px; border-radius: 16px; background: var(--accent-soft); text-align: center">
        <div style="font-size: 13px; color: var(--accent-text); font-weight: 600">Total tagihan</div>
        <div class="num" style="font-size: 34px; font-weight: 800; letter-spacing: -0.02em">{{ rp(total) }}</div>
      </div>
      <label class="field">
        Uang diterima
        <input ref="inputEl" :value="cashTxt" inputmode="numeric" placeholder="0" class="num input" style="min-height: 56px; border-width: 2px; font-size: 24px; font-weight: 700" @input="onInput" />
      </label>
      <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
        <button v-for="(v, i) in quick" :key="v" type="button" class="hov press num" style="min-height: 48px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface-2); font-weight: 600" @click="cashTxt = num(v)">{{ i === 0 ? 'Uang pas' : rp(v) }}</button>
      </div>
      <div class="num" style="display: flex; justify-content: space-between; align-items: baseline; padding: 14px 16px; border-radius: 14px; border: 1px dashed var(--border)">
        <span style="font-weight: 600">{{ cash === 0 ? 'Kembalian' : enough ? 'Kembalian' : 'Kurang' }}</span>
        <span :style="{ fontSize: '22px', fontWeight: 800, color: cash > 0 && !enough ? 'var(--danger)' : 'var(--success)' }">{{ rp(cash === 0 ? 0 : Math.abs(cash - total)) }}</span>
      </div>
      <button type="submit" class="press btn-primary" :disabled="!enough || busy" style="min-height: 56px; border-radius: 14px; border: 0; font-weight: 700; font-size: 16px" :style="{ opacity: enough && !busy ? 1 : 0.45 }">{{ busy ? 'Menyimpan…' : 'Selesaikan transaksi' }}</button>
      <button v-if="allowSave" type="button" :disabled="busy" style="border: 0; background: transparent; color: var(--accent-text); font-weight: 600; font-size: 14px; min-height: 44px" @click="emit('save')">Simpan pesanan, bayar nanti</button>
    </form>
  </Sheet>
</template>
