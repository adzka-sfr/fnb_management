<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import Icon from './Icon.vue';
import Sheet from './Sheet.vue';
import { num, rp } from '../lib/format';
import type { PayInput, PayMethod } from '../lib/types';
import { PAY_ICON, usePosConfig } from '../stores/posConfig';
import { useSession } from '../stores/session';

/**
 * Pembayaran: tunai, QRIS statis, kartu debit/kredit, transfer, atau campuran.
 * Numpad di layar (keyboard HP tidak muncul); keyboard fisik tetap bisa: angka, Backspace, Delete, Enter.
 * Non-tunai ditambahkan sebagai baris; tunai selalu menutup sisa tagihan dan menghitung kembalian.
 */
const props = defineProps<{ total: number; busy: boolean; allowSave?: boolean }>();
const emit = defineEmits<{ close: []; pay: [PayInput[]]; save: [] }>();
const pos = usePosConfig();
const s = useSession();
const router = useRouter();
onMounted(() => pos.load());

const methods = computed(() => pos.methods());
const method = ref<PayMethod>('CASH');
const lines = ref<PayInput[]>([]); // pembayaran non-tunai yang sudah ditambahkan
const digits = ref('');
const ref_ = ref('');
const paidNonCash = computed(() => lines.value.reduce((a, l) => a + (l.amount ?? 0), 0));
const rest = computed(() => Math.max(0, props.total - paidNonCash.value));
const amount = computed(() => parseInt(digits.value || '0', 10));
const isCash = computed(() => method.value === 'CASH');
const needShift = computed(() => !!pos.cfg?.requireShift && !pos.cfg?.shift);

// non-tunai: nominal awal = sisa tagihan
watch([method, rest], () => {
  digits.value = isCash.value ? '' : String(rest.value || '');
  ref_.value = '';
}, { immediate: true });

const quick = computed(() => {
  const t = rest.value;
  if (!isCash.value) return [t];
  const vals = [t, Math.ceil(t / 10000) * 10000, Math.ceil(t / 50000) * 50000, Math.ceil(t / 100000) * 100000, Math.ceil(t / 100000) * 100000 + 100000];
  return vals.filter((v, i, a) => v > 0 && a.indexOf(v) === i).slice(0, 4);
});
const enoughCash = computed(() => isCash.value && amount.value >= rest.value);
const needsRef = computed(() => !!pos.cfg?.payments.requireRef && ['DEBIT', 'CREDIT', 'TRANSFER'].includes(method.value));
const nonCashOk = computed(() => !isCash.value && amount.value > 0 && amount.value <= rest.value && (!needsRef.value || !!ref_.value.trim()));
/** Satu tombol utama: selesai bila tagihan tertutup, atau tambah baris non-tunai bila nominalnya kurang dari sisa. */
const finishes = computed(() => (isCash.value ? enoughCash.value || (rest.value === 0 && lines.value.length > 0) : nonCashOk.value && amount.value === rest.value));
const canAct = computed(() => !props.busy && !needShift.value && (isCash.value ? finishes.value : nonCashOk.value));
const actLabel = computed(() => {
  if (props.busy) return 'Menyimpan…';
  if (isCash.value || finishes.value) return 'Selesaikan transaksi';
  return `Tambah ${pos.label(method.value)} ${rp(amount.value)}, lanjut bayar sisa`;
});
const change = computed(() => (isCash.value && amount.value ? amount.value - rest.value : 0));

function press(k: string) {
  if (k === 'back') digits.value = digits.value.slice(0, -1);
  else if (k === 'clear') digits.value = '';
  else {
    const next = (digits.value + k).replace(/^0+/, '');
    if (next.length <= 10) digits.value = next;
  }
}
function act() {
  if (!canAct.value) return;
  if (isCash.value) {
    const cash = rest.value > 0 || amount.value > 0 ? [{ method: 'CASH' as const, received: amount.value }] : [];
    emit('pay', [...lines.value, ...cash]);
    return;
  }
  const line: PayInput = { method: method.value, amount: amount.value, ref: ref_.value.trim() || undefined };
  if (finishes.value) emit('pay', [...lines.value, line]);
  else {
    lines.value.push(line);
    method.value = 'CASH';
  }
}
function removeLine(i: number) {
  lines.value.splice(i, 1);
}
function onKey(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (/^\d$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('back');
  else if (e.key === 'Delete') press('clear');
  else if (e.key === 'Enter') {
    e.preventDefault();
    act();
  } else return;
  e.preventDefault();
}
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'back'];
function goShift() {
  emit('close');
  router.push({ name: 'shift' });
}
</script>

<template>
  <Sheet title="Pembayaran" :width="480" @close="emit('close')">
    <div style="display: flex; flex-direction: column; gap: 12px">
      <div v-if="needShift" role="alert" style="padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--warn) 16%, var(--surface)); display: flex; flex-direction: column; gap: 8px">
        <b>Kas belum dibuka</b>
        <span style="font-size: 14px">Outlet ini mewajibkan buka kas (shift) sebelum menerima pembayaran.</span>
        <button v-if="s.canOpen('shift')" type="button" class="btn btn-primary" style="align-self: flex-start" @click="goShift"><Icon name="cash" :size="18" />Buka kas sekarang</button>
        <span v-else style="font-size: 13px; color: var(--muted)">Minta kasir atau manajer membuka kas.</span>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
        <div style="padding: 10px 12px; border-radius: 14px; background: var(--accent-soft)">
          <div style="font-size: 12px; color: var(--accent-text); font-weight: 700">{{ lines.length ? 'Sisa tagihan' : 'Total tagihan' }}</div>
          <div class="num" style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em">{{ rp(rest) }}</div>
          <div v-if="lines.length" class="num" style="font-size: 12px; color: var(--muted)">dari {{ rp(total) }}</div>
        </div>
        <div style="padding: 10px 12px; border-radius: 14px; border: 1px dashed var(--border)">
          <template v-if="isCash">
            <div style="font-size: 12px; font-weight: 700" :style="{ color: amount > 0 && !enoughCash ? 'var(--danger)' : 'var(--muted)' }">{{ amount > 0 && !enoughCash ? 'Kurang' : 'Kembalian' }}</div>
            <div class="num" :style="{ fontSize: '22px', fontWeight: 800, color: amount > 0 && !enoughCash ? 'var(--danger)' : 'var(--success)' }">{{ rp(Math.abs(change)) }}</div>
          </template>
          <template v-else>
            <div style="font-size: 12px; font-weight: 700; color: var(--muted)">{{ pos.label(method) }}</div>
            <div class="num" :style="{ fontSize: '22px', fontWeight: 800, color: amount > rest ? 'var(--danger)' : 'var(--text)' }">{{ rp(amount) }}</div>
          </template>
        </div>
      </div>

      <div v-if="lines.length" style="display: flex; flex-direction: column; gap: 6px">
        <div v-for="(l, i) in lines" :key="i" class="num" style="display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; background: var(--surface-2); font-size: 14px">
          <Icon :name="PAY_ICON[l.method]" :size="18" />
          <span style="flex: 1; font-weight: 600">{{ pos.label(l.method) }}<span v-if="l.ref" style="font-weight: 500; color: var(--muted)"> · {{ l.ref }}</span></span>
          <b>{{ rp(l.amount ?? 0) }}</b>
          <button type="button" class="icon-btn" style="width: 36px; height: 36px" :aria-label="'Hapus pembayaran ' + pos.label(l.method)" @click="removeLine(i)"><Icon name="close" :size="16" /></button>
        </div>
      </div>

      <div v-if="methods.length > 1" role="radiogroup" aria-label="Metode bayar" class="methods">
        <button v-for="m in methods" :key="m" type="button" role="radio" :aria-checked="method === m" class="press" :class="{ on: method === m }" :disabled="rest === 0 && m !== 'CASH'" @click="method = m">
          <Icon :name="PAY_ICON[m]" :size="18" /><span>{{ pos.label(m) }}</span>
        </button>
      </div>

      <div v-if="method === 'QRIS'" style="display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px; border-radius: 14px; border: 1px solid var(--border)">
        <img v-if="pos.cfg?.payments.qrisImage" :src="pos.cfg.payments.qrisImage" alt="Kode QRIS outlet" style="width: 200px; max-width: 100%; aspect-ratio: 1; object-fit: contain; background: #fff; border-radius: 10px" />
        <span v-else style="font-size: 13px; color: var(--muted); text-align: center">Gambar QRIS belum diunggah. Pemilik bisa mengunggahnya di Pengaturan › Pajak, service & bayar.</span>
        <span style="font-size: 13px; text-align: center">Minta pelanggan memindai dan membayar <b class="num">{{ rp(amount) }}</b>, lalu cek notifikasi dana masuk sebelum menekan tombol di bawah.</span>
      </div>
      <div v-if="method === 'TRANSFER' && pos.cfg?.payments.transferInfo" style="padding: 10px 12px; border-radius: 12px; background: var(--surface-2); font-size: 14px; white-space: pre-line">{{ pos.cfg.payments.transferInfo }}</div>
      <label v-if="!isCash && method !== 'QRIS'" class="field">No. referensi {{ needsRef ? '' : '(opsional)' }}<input v-model="ref_" class="input num" maxlength="60" :placeholder="method === 'TRANSFER' ? 'Nama pengirim / no. referensi' : '4 digit terakhir kartu / no. approval'" /></label>

      <div>
        <div style="font-size: 13px; font-weight: 700; margin-bottom: 4px">{{ isCash ? 'Uang diterima' : 'Nominal ' + pos.label(method) }}</div>
        <output class="num" aria-live="polite" :aria-label="(isCash ? 'Uang diterima ' : 'Nominal ') + rp(amount)" :style="{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', minHeight: '58px', padding: '0 16px', borderRadius: '14px', border: '2px solid ' + (finishes ? 'var(--success)' : 'var(--accent)'), background: 'var(--surface)', fontSize: '30px', fontWeight: 800 }">
          <span style="font-size: 16px; color: var(--muted); margin-right: 6px">Rp</span>{{ amount ? num(amount) : '0' }}
        </output>
      </div>

      <div v-if="quick.length" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
        <button v-for="(v, i) in quick" :key="v" type="button" class="hov press num" :aria-pressed="amount === v" :style="{ minHeight: '46px', borderRadius: '12px', border: '1.5px solid ' + (amount === v ? 'var(--accent)' : 'var(--border)'), background: amount === v ? 'var(--accent-soft)' : 'var(--surface-2)', fontWeight: 700 }" @click="digits = String(v)">{{ i === 0 ? (isCash ? 'Uang pas' : 'Sisa tagihan') : rp(v) }}</button>
      </div>

      <div class="numpad" role="group" aria-label="Tombol angka">
        <button v-for="k in KEYS" :key="k" type="button" class="hov press num" :aria-label="k === 'back' ? 'Hapus satu angka' : k === '000' ? 'Tiga nol' : 'Angka ' + k" @click="press(k)" @contextmenu.prevent="k === 'back' && press('clear')">
          <Icon v-if="k === 'back'" name="backspace" :size="24" />
          <template v-else>{{ k }}</template>
        </button>
      </div>
      <button v-if="digits" type="button" style="align-self: center; border: 0; background: transparent; color: var(--muted); font-weight: 600; font-size: 13px; min-height: 36px" @click="press('clear')">Hapus semua</button>

      <button type="button" class="press btn-primary" :disabled="!canAct" style="min-height: 56px; border-radius: 14px; border: 0; font-weight: 700; font-size: 16px" :style="{ opacity: canAct ? 1 : 0.45 }" @click="act">{{ actLabel }}</button>
      <button v-if="allowSave" type="button" :disabled="busy" style="border: 0; background: transparent; color: var(--accent-text); font-weight: 600; font-size: 14px; min-height: 44px" @click="emit('save')">Simpan pesanan, bayar nanti</button>
    </div>
  </Sheet>
</template>

<style scoped>
.numpad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.numpad button { min-height: 56px; border-radius: 14px; border: 1px solid var(--border); background: var(--surface); font-size: 24px; font-weight: 700; display: grid; place-items: center; }
.numpad button:last-child { background: var(--surface-2); }
.methods { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 6px; }
.methods button { min-height: 48px; border-radius: 12px; border: 1.5px solid var(--border); background: var(--surface); display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: 700; font-size: 13px; padding: 0 8px; }
.methods button.on { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
.methods button:disabled { opacity: 0.4; }
@media (max-height: 760px) { .numpad button { min-height: 48px; font-size: 21px; } }
</style>
