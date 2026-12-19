<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import Icon from './Icon.vue';
import Sheet from './Sheet.vue';
import { num, rp } from '../lib/format';

/**
 * Bayar tunai dengan numpad di layar (tidak memunculkan keyboard HP/tablet).
 * Keyboard fisik tetap bisa: angka, Backspace, Delete untuk hapus semua, Enter untuk selesai.
 */
const props = defineProps<{ total: number; busy: boolean; allowSave?: boolean }>();
const emit = defineEmits<{ close: []; pay: [number]; save: [] }>();
const digits = ref('');
const cash = computed(() => parseInt(digits.value || '0', 10));
const quick = computed(() => {
  const t = props.total;
  const vals = [t, Math.ceil(t / 10000) * 10000, Math.ceil(t / 50000) * 50000, Math.ceil(t / 100000) * 100000, Math.ceil(t / 100000) * 100000 + 100000];
  return vals.filter((v, i, a) => v > 0 && a.indexOf(v) === i).slice(0, 4);
});
const enough = computed(() => cash.value >= props.total && props.total > 0);
const MAX_DIGITS = 10;

function press(k: string) {
  if (k === 'back') digits.value = digits.value.slice(0, -1);
  else if (k === 'clear') digits.value = '';
  else {
    const next = (digits.value + k).replace(/^0+/, '');
    if (next.length <= MAX_DIGITS) digits.value = next;
  }
}
function setAmount(v: number) {
  digits.value = String(v);
}
function finish() {
  if (enough.value && !props.busy) emit('pay', cash.value);
}
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
  if (/^\d$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('back');
  else if (e.key === 'Delete') press('clear');
  else if (e.key === 'Enter') {
    e.preventDefault();
    finish();
  } else return;
  e.preventDefault();
}
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'back'];
</script>

<template>
  <Sheet title="Pembayaran tunai" :width="440" @close="emit('close')">
    <div style="display: flex; flex-direction: column; gap: 12px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
        <div style="padding: 10px 12px; border-radius: 14px; background: var(--accent-soft)">
          <div style="font-size: 12px; color: var(--accent-text); font-weight: 700">Total tagihan</div>
          <div class="num" style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em">{{ rp(total) }}</div>
        </div>
        <div style="padding: 10px 12px; border-radius: 14px; border: 1px dashed var(--border)">
          <div style="font-size: 12px; font-weight: 700" :style="{ color: cash > 0 && !enough ? 'var(--danger)' : 'var(--muted)' }">{{ cash > 0 && !enough ? 'Kurang' : 'Kembalian' }}</div>
          <div class="num" :style="{ fontSize: '22px', fontWeight: 800, color: cash > 0 && !enough ? 'var(--danger)' : 'var(--success)' }">{{ rp(cash === 0 ? 0 : Math.abs(cash - total)) }}</div>
        </div>
      </div>

      <div>
        <div style="font-size: 13px; font-weight: 700; margin-bottom: 4px">Uang diterima</div>
        <output class="num" aria-live="polite" :aria-label="'Uang diterima ' + rp(cash)" :style="{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', minHeight: '58px', padding: '0 16px', borderRadius: '14px', border: '2px solid ' + (enough ? 'var(--success)' : 'var(--accent)'), background: 'var(--surface)', fontSize: '30px', fontWeight: 800 }">
          <span style="font-size: 16px; color: var(--muted); margin-right: 6px">Rp</span>{{ cash ? num(cash) : '0' }}
        </output>
      </div>

      <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
        <button v-for="(v, i) in quick" :key="v" type="button" class="hov press num" :aria-pressed="cash === v" :style="{ minHeight: '46px', borderRadius: '12px', border: '1.5px solid ' + (cash === v ? 'var(--accent)' : 'var(--border)'), background: cash === v ? 'var(--accent-soft)' : 'var(--surface-2)', fontWeight: 700 }" @click="setAmount(v)">{{ i === 0 ? 'Uang pas' : rp(v) }}</button>
      </div>

      <div class="numpad" role="group" aria-label="Tombol angka">
        <button
          v-for="k in KEYS"
          :key="k"
          type="button"
          class="hov press num"
          :aria-label="k === 'back' ? 'Hapus satu angka' : k === '000' ? 'Tiga nol' : 'Angka ' + k"
          @click="press(k)"
          @contextmenu.prevent="k === 'back' && press('clear')"
        >
          <Icon v-if="k === 'back'" name="backspace" :size="24" />
          <template v-else>{{ k }}</template>
        </button>
      </div>
      <button v-if="digits" type="button" style="align-self: center; border: 0; background: transparent; color: var(--muted); font-weight: 600; font-size: 13px; min-height: 36px" @click="press('clear')">Hapus semua</button>

      <button type="button" class="press btn-primary" :disabled="!enough || busy" style="min-height: 56px; border-radius: 14px; border: 0; font-weight: 700; font-size: 16px" :style="{ opacity: enough && !busy ? 1 : 0.45 }" @click="finish">{{ busy ? 'Menyimpan…' : 'Selesaikan transaksi' }}</button>
      <button v-if="allowSave" type="button" :disabled="busy" style="border: 0; background: transparent; color: var(--accent-text); font-weight: 600; font-size: 14px; min-height: 44px" @click="emit('save')">Simpan pesanan, bayar nanti</button>
    </div>
  </Sheet>
</template>

<style scoped>
.numpad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.numpad button { min-height: 56px; border-radius: 14px; border: 1px solid var(--border); background: var(--surface); font-size: 24px; font-weight: 700; display: grid; place-items: center; }
.numpad button:last-child { background: var(--surface-2); }
@media (max-height: 760px) { .numpad button { min-height: 48px; font-size: 21px; } }
</style>
