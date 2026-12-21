<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import Icon from './Icon.vue';
import Sheet from './Sheet.vue';
import { num, rp } from '../lib/format';
import type { OrderMember, PayInput, PayMethod } from '../lib/types';
import { PAY_ICON, usePosConfig } from '../stores/posConfig';
import { useSession } from '../stores/session';

/**
 * Pembayaran: tunai, QRIS statis, kartu debit/kredit, transfer, poin member, atau campuran.
 * Numpad di layar (keyboard HP tidak muncul); keyboard fisik tetap bisa: angka, Backspace, Delete, Enter.
 * Numpad mengisi kolom yang sedang aktif (Nominal atau No. referensi); kolom aktif ditandai jelas.
 * Non-tunai boleh lebih dari tagihan (pelanggan membulatkan): kelebihan jadi tip atau dikembalikan tunai.
 */
const props = defineProps<{ total: number; busy: boolean; allowSave?: boolean; member?: OrderMember | null }>();
const emit = defineEmits<{ close: []; pay: [PayInput[]]; save: []; state: [Record<string, unknown>] }>();
const pos = usePosConfig();
const s = useSession();
const router = useRouter();
onMounted(() => pos.load());

const memberCfg = computed(() => pos.cfg?.members ?? null);
/** Poin yang bisa ditukar (dalam rupiah), dibulatkan ke kelipatan nilai poin. */
const pointsRp = computed(() => {
  const m = props.member;
  const c = memberCfg.value;
  if (!m || !c || m.points < c.minRedeem) return 0;
  return m.points * c.pointValue;
});
const methods = computed<PayMethod[]>(() => [...pos.methods(), ...(pointsRp.value > 0 && !lines.value.some((l) => l.method === 'POINTS') ? (['POINTS'] as const) : [])]);
const method = ref<PayMethod>('CASH');
const lines = ref<PayInput[]>([]); // pembayaran non-tunai yang sudah ditambahkan
const digits = ref('');
const ref_ = ref('');
const target = ref<'amount' | 'ref'>('amount');
const typing = ref(false); // kolom referensi memakai keyboard (huruf), mis. nama pengirim transfer
const refInput = ref<HTMLInputElement | null>(null);
const overpayAs = ref<'tip' | 'change'>('tip');
const paidNonCash = computed(() => lines.value.reduce((a, l) => a + (l.amount ?? 0), 0));
const rest = computed(() => Math.max(0, props.total - paidNonCash.value));
const amount = computed(() => parseInt(digits.value || '0', 10));
const isCash = computed(() => method.value === 'CASH');
const isPoints = computed(() => method.value === 'POINTS');
const needShift = computed(() => !!pos.cfg?.requireShift && !pos.cfg?.shift);
const hasRef = computed(() => !isCash.value && !isPoints.value);
const needsRef = computed(() => !!pos.cfg?.payments.requireRef && ['DEBIT', 'CREDIT', 'TRANSFER'].includes(method.value));
const overpayMode = computed(() => pos.cfg?.payments.overpay ?? 'ask');
const overpayMax = computed(() => pos.cfg?.payments.overpayMax ?? 0);
const maxPoints = computed(() => {
  const pv = memberCfg.value?.pointValue ?? 1;
  return Math.floor(Math.min(pointsRp.value, rest.value) / pv) * pv;
});

// ganti metode: nominal awal = sisa tagihan (poin: sebanyak yang bisa dipakai); kolom aktif = referensi bila wajib
watch([method, rest], ([m], [pm]) => {
  digits.value = isCash.value ? '' : String(isPoints.value ? maxPoints.value || '' : rest.value || '');
  if (m !== pm) {
    ref_.value = '';
    typing.value = false;
    target.value = needsRef.value ? 'ref' : 'amount';
  }
}, { immediate: true });

const excess = computed(() => (!isCash.value && !isPoints.value && amount.value > rest.value ? amount.value - rest.value : 0));
const overpayAllowed = computed(() => overpayMode.value !== 'off');
const overpayNeedsPin = computed(() => excess.value > 0 && overpayMax.value > 0 && excess.value > overpayMax.value && !pos.cfg?.canApprove);
const effectiveOverpay = computed<'tip' | 'change'>(() => (overpayMode.value === 'tip' ? 'tip' : overpayMode.value === 'change' ? 'change' : overpayAs.value));

const quick = computed(() => {
  const t = rest.value;
  if (isPoints.value) return maxPoints.value ? [{ v: maxPoints.value, label: `Semua poin (${num(maxPoints.value / (memberCfg.value?.pointValue ?? 1))})` }] : [];
  if (!isCash.value) {
    const out = [{ v: t, label: 'Sisa tagihan' }];
    if (overpayAllowed.value && t > 0) {
      for (const step of [1000, 5000, 10000]) {
        const up = Math.ceil(t / step) * step;
        if (up > t && !out.some((o) => o.v === up)) out.push({ v: up, label: 'Dibulatkan ' + rp(up) });
      }
    }
    return out.slice(0, 4);
  }
  const vals = [t, Math.ceil(t / 10000) * 10000, Math.ceil(t / 50000) * 50000, Math.ceil(t / 100000) * 100000, Math.ceil(t / 100000) * 100000 + 100000];
  return vals.filter((v, i, a) => v > 0 && a.indexOf(v) === i).slice(0, 4).map((v, i) => ({ v, label: i === 0 ? 'Uang pas' : rp(v) }));
});
const enoughCash = computed(() => isCash.value && amount.value >= rest.value);
const pointsOk = computed(() => {
  if (!isPoints.value) return true;
  const c = memberCfg.value;
  if (!c) return false;
  return amount.value > 0 && amount.value <= maxPoints.value && amount.value % c.pointValue === 0 && amount.value / c.pointValue >= c.minRedeem;
});
const nonCashOk = computed(() => !isCash.value && amount.value > 0 && (amount.value <= rest.value || (overpayAllowed.value && !isPoints.value)) && (!needsRef.value || !!ref_.value.trim()) && pointsOk.value);
/** Satu tombol utama: selesai bila tagihan tertutup, atau tambah baris non-tunai bila nominalnya kurang dari sisa. */
const finishes = computed(() => (isCash.value ? enoughCash.value || (rest.value === 0 && lines.value.length > 0) : nonCashOk.value && amount.value >= rest.value));
const canAct = computed(() => !props.busy && !needShift.value && (isCash.value ? finishes.value : nonCashOk.value));
const actLabel = computed(() => {
  if (props.busy) return 'Menyimpan…';
  if (needsRef.value && !ref_.value.trim() && !isCash.value) return 'Isi no. referensi dulu';
  if (isCash.value || finishes.value) return 'Selesaikan transaksi';
  return `Tambah ${pos.label(method.value)} ${rp(amount.value)}, lanjut bayar sisa`;
});
const change = computed(() => (isCash.value && amount.value ? amount.value - rest.value : 0));

function press(k: string) {
  if (target.value === 'ref' && hasRef.value) {
    if (k === 'back') ref_.value = ref_.value.slice(0, -1);
    else if (k === 'clear') ref_.value = '';
    else if (k === 'abc') startTyping();
    else if (ref_.value.length < 60) ref_.value += k;
    return;
  }
  if (k === 'back') digits.value = digits.value.slice(0, -1);
  else if (k === 'clear') digits.value = '';
  else if (k === 'abc') return;
  else {
    const next = (digits.value + k).replace(/^0+/, '');
    if (next.length <= 10) digits.value = next;
  }
}
async function startTyping() {
  target.value = 'ref';
  typing.value = true;
  await nextTick();
  refInput.value?.focus();
}
function setTarget(t: 'amount' | 'ref') {
  target.value = t;
  if (t === 'amount') typing.value = false;
}
function act() {
  if (!canAct.value) return;
  if (isCash.value) {
    const cash = rest.value > 0 || amount.value > 0 ? [{ method: 'CASH' as const, received: amount.value }] : [];
    emit('pay', [...lines.value, ...cash]);
    return;
  }
  const line: PayInput = { method: method.value, amount: amount.value, ref: ref_.value.trim() || undefined, ...(excess.value ? { overpay: effectiveOverpay.value } : {}) };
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
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    if (e.key === 'Enter' && e.target === refInput.value) {
      e.preventDefault();
      typing.value = false;
      (e.target as HTMLElement).blur();
    }
    return;
  }
  if (/^\d$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('back');
  else if (e.key === 'Delete') press('clear');
  else if (e.key === 'Tab' && hasRef.value) setTarget(target.value === 'amount' ? 'ref' : 'amount');
  else if (e.key === 'Enter') {
    e.preventDefault();
    act();
  } else return;
  e.preventDefault();
}
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
const KEYS = computed(() => ['1', '2', '3', '4', '5', '6', '7', '8', '9', target.value === 'ref' && hasRef.value ? 'abc' : '000', '0', 'back']);
function goShift() {
  emit('close');
  router.push({ name: 'shift' });
}

// layar pelanggan ikut menampilkan status bayar (metode, nominal, kembalian, QRIS)
watch([method, amount, rest, lines], () => {
  emit('state', { phase: 'pay', method: method.value, methodLabel: pos.label(method.value), amount: amount.value, rest: rest.value, change: isCash.value && amount.value >= rest.value ? amount.value - rest.value : 0, paid: lines.value.map((l) => ({ label: pos.label(l.method), amount: l.amount })) });
}, { immediate: true, deep: true });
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
          <template v-else-if="excess">
            <div style="font-size: 12px; font-weight: 700; color: var(--muted)">Kelebihan {{ pos.label(method) }}</div>
            <div class="num" :style="{ fontSize: '22px', fontWeight: 800, color: overpayAllowed ? 'var(--success)' : 'var(--danger)' }">{{ rp(excess) }}</div>
          </template>
          <template v-else>
            <div style="font-size: 12px; font-weight: 700; color: var(--muted)">{{ pos.label(method) }}</div>
            <div class="num" style="font-size: 22px; font-weight: 800">{{ rp(amount) }}</div>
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
        <img v-if="pos.cfg?.payments.qrisImage" :src="pos.cfg.payments.qrisImage" alt="Kode QRIS outlet" style="width: 180px; max-width: 100%; aspect-ratio: 1; object-fit: contain; background: #fff; border-radius: 10px" />
        <span v-else style="font-size: 13px; color: var(--muted); text-align: center">Gambar QRIS belum diunggah. Pemilik bisa mengunggahnya di Pengaturan › Pajak, service & bayar.</span>
        <span style="font-size: 13px; text-align: center">Minta pelanggan memindai dan membayar <b class="num">{{ rp(amount) }}</b>, lalu cek notifikasi dana masuk sebelum menekan tombol di bawah.</span>
      </div>
      <div v-if="method === 'TRANSFER' && pos.cfg?.payments.transferInfo" style="padding: 10px 12px; border-radius: 12px; background: var(--surface-2); font-size: 14px; white-space: pre-line">{{ pos.cfg.payments.transferInfo }}</div>
      <div v-if="isPoints && member && memberCfg" style="padding: 10px 12px; border-radius: 12px; background: var(--surface-2); font-size: 14px">
        <b>{{ member.name }}</b> punya <b class="num">{{ num(member.points) }} poin</b> (1 poin = {{ rp(memberCfg.pointValue) }}).
        <span class="num" style="display: block; color: var(--muted); font-size: 13px">Dipakai {{ num(amount / memberCfg.pointValue) }} poin = {{ rp(amount) }}<template v-if="memberCfg.minRedeem"> · minimal {{ memberCfg.minRedeem }} poin</template></span>
      </div>

      <!-- Kolom yang diisi numpad: ketuk untuk memilih. Kolom aktif bergaris tebal dan berlabel "Numpad mengisi ini". -->
      <div style="display: grid; gap: 8px" :style="{ gridTemplateColumns: hasRef ? '1fr 1fr' : '1fr' }">
        <button type="button" class="field-box" :class="{ on: target === 'amount' || !hasRef, ok: finishes }" :aria-pressed="target === 'amount' || !hasRef" @click="setTarget('amount')">
          <span class="fb-label">{{ isCash ? 'Uang diterima' : isPoints ? 'Nilai poin' : 'Nominal ' + pos.label(method) }}<span v-if="hasRef && target === 'amount'" class="fb-tag">Numpad mengisi ini</span></span>
          <span class="num fb-value"><small>Rp</small>{{ amount ? num(amount) : '0' }}</span>
        </button>
        <div v-if="hasRef" class="field-box" :class="{ on: target === 'ref', warn: needsRef && !ref_.trim() }" role="button" tabindex="0" :aria-pressed="target === 'ref'" @click="setTarget('ref')" @keydown.enter.prevent="setTarget('ref')">
          <span class="fb-label">No. referensi {{ needsRef ? '(wajib)' : '(opsional)' }}<span v-if="target === 'ref'" class="fb-tag">Numpad mengisi ini</span></span>
          <input v-if="typing" ref="refInput" v-model="ref_" class="num fb-input" maxlength="60" :placeholder="method === 'TRANSFER' ? 'Nama pengirim / no. ref' : 'No. approval'" @blur="typing = false" />
          <span v-else class="num fb-value fb-ref" :style="{ color: ref_ ? 'var(--text)' : 'var(--muted)' }">{{ ref_ || (method === 'TRANSFER' ? 'No. ref / nama' : method === 'QRIS' ? 'No. transaksi' : '4 digit / approval') }}</span>
        </div>
      </div>
      <p v-if="hasRef" style="margin: -4px 0 0; font-size: 12px; color: var(--muted)">Ketuk kolom untuk memilih yang diisi angka. Tombol <b>ABC</b> membuka keyboard untuk huruf (mis. nama pengirim).</p>

      <div v-if="excess" role="status" :style="{ padding: '10px 12px', borderRadius: '12px', background: overpayAllowed ? 'color-mix(in srgb, var(--success) 10%, var(--surface))' : 'color-mix(in srgb, var(--danger) 12%, var(--surface))', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '14px' }">
        <template v-if="!overpayAllowed"><b>Nominal melebihi tagihan.</b><span>Pemilik mengatur pembayaran non-tunai harus pas. Gunakan tombol "Sisa tagihan".</span></template>
        <template v-else>
          <span>Pelanggan membayar <b class="num">{{ rp(excess) }}</b> lebih dari tagihan.</span>
          <div v-if="overpayMode === 'ask'" role="radiogroup" aria-label="Kelebihan bayar" style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px">
            <button type="button" role="radio" :aria-checked="overpayAs === 'tip'" class="press op" :class="{ on: overpayAs === 'tip' }" @click="overpayAs = 'tip'">Simpan sebagai tip</button>
            <button type="button" role="radio" :aria-checked="overpayAs === 'change'" class="press op num" :class="{ on: overpayAs === 'change' }" @click="overpayAs = 'change'">Kembalikan tunai {{ rp(excess) }}</button>
          </div>
          <span v-else style="color: var(--muted)">{{ overpayMode === 'tip' ? 'Kelebihan disimpan sebagai tip (aturan pemilik).' : 'Kembalikan kelebihan secara tunai dari laci (aturan pemilik).' }}</span>
          <span v-if="effectiveOverpay === 'change'" class="num" style="font-weight: 700">Serahkan kembalian tunai {{ rp(excess) }}</span>
          <span v-if="overpayNeedsPin" style="font-size: 13px; color: var(--warn); font-weight: 600">Kelebihan di atas {{ rp(overpayMax) }} perlu PIN manajer saat diselesaikan.</span>
        </template>
      </div>

      <div v-if="quick.length && target === 'amount'" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
        <button v-for="q in quick" :key="q.v" type="button" class="hov press num" :aria-pressed="amount === q.v" :style="{ minHeight: '46px', borderRadius: '12px', border: '1.5px solid ' + (amount === q.v ? 'var(--accent)' : 'var(--border)'), background: amount === q.v ? 'var(--accent-soft)' : 'var(--surface-2)', fontWeight: 700 }" @click="digits = String(q.v)">{{ q.label }}</button>
      </div>

      <div class="numpad" role="group" :aria-label="target === 'ref' && hasRef ? 'Tombol angka untuk no. referensi' : 'Tombol angka untuk nominal'">
        <button v-for="k in KEYS" :key="k" type="button" class="hov press num" :aria-label="k === 'back' ? 'Hapus satu angka' : k === '000' ? 'Tiga nol' : k === 'abc' ? 'Ketik huruf dengan keyboard' : 'Angka ' + k" @click="press(k)" @contextmenu.prevent="k === 'back' && press('clear')">
          <Icon v-if="k === 'back'" name="backspace" :size="24" />
          <span v-else-if="k === 'abc'" style="font-size: 17px">ABC</span>
          <template v-else>{{ k }}</template>
        </button>
      </div>
      <button v-if="target === 'ref' && hasRef ? ref_ : digits" type="button" style="align-self: center; border: 0; background: transparent; color: var(--muted); font-weight: 600; font-size: 13px; min-height: 36px" @click="press('clear')">Hapus semua {{ target === 'ref' && hasRef ? 'no. referensi' : 'nominal' }}</button>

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
.field-box { display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; min-height: 76px; border-radius: 14px; border: 2px solid var(--border); background: var(--surface); text-align: left; cursor: pointer; min-width: 0; }
.field-box.on { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
.field-box.on.ok { border-color: var(--success); box-shadow: 0 0 0 3px color-mix(in srgb, var(--success) 22%, transparent); }
.field-box.warn:not(.on) { border-color: var(--warn); }
.fb-label { font-size: 12px; font-weight: 700; color: var(--muted); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.fb-tag { font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 999px; background: var(--accent); color: var(--on-accent); text-transform: uppercase; letter-spacing: 0.04em; }
.fb-value { font-size: 26px; font-weight: 800; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fb-value small { font-size: 14px; color: var(--muted); margin-right: 4px; font-weight: 700; }
.fb-ref { font-size: 18px; text-align: left; }
.fb-input { border: 0; outline: 0; background: transparent; font-size: 18px; font-weight: 700; min-width: 0; width: 100%; }
.op { min-height: 44px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--surface); font-weight: 700; font-size: 13px; padding: 0 8px; }
.op.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-text); }
@media (max-height: 760px) { .numpad button { min-height: 48px; font-size: 21px; } }
</style>
