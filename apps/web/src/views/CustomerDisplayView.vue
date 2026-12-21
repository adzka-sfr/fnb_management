<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { io, type Socket } from 'socket.io-client';
import { api } from '../lib/api';
import { applyTheme, type Theme } from '../lib/theme';
import { clock, longDate, num, rp } from '../lib/format';

/**
 * Layar pelanggan (layar kedua). Dibuka tanpa login lewat link berkode dari kasir.
 * Menampilkan isi keranjang, total, status bayar, dan QRIS secara langsung (WebSocket).
 */
interface Item { name: string; qty: number; total: number; desc?: string; note?: string; old?: boolean }
interface State {
  phase: 'idle' | 'cart' | 'pay' | 'done' | 'saved';
  items?: Item[];
  totals?: { subtotal: number; discount: number; service: number; tax: number; rounding: number; total: number; serviceRate: number; taxRate: number };
  table?: string | null;
  type?: 'DINE_IN' | 'TAKE_AWAY';
  member?: { name: string; points: number } | null;
  method?: string; methodLabel?: string; amount?: number; rest?: number; change?: number;
  paid?: { label: string; amount: number }[];
  total?: number; no?: string; pointsEarned?: number; cashier?: string;
}
const route = useRoute();
const token = String(route.params.token);
const info = ref<{ name: string; outlet: { name: string; address: string | null; logoUrl: string | null }; qrisImage: string | null } | null>(null);
const st = ref<State>({ phase: 'idle' });
const error = ref('');
const connected = ref(false);
const confirmed = ref(false);
const now = ref(new Date());
let socket: Socket | null = null;
let ping: ReturnType<typeof setInterval> | null = null;
const tick = setInterval(() => (now.value = new Date()), 15_000);

function setState(s: State) {
  const before = JSON.stringify(st.value.items ?? []);
  st.value = s;
  if (JSON.stringify(s.items ?? []) !== before) confirmed.value = false;
}
onMounted(async () => {
  try {
    const r = await api<{ name: string; outlet: { name: string; address: string | null; logoUrl: string | null }; theme: Theme; qrisImage: string | null; state: State | null }>(`/displays/connect/${token}`, { auth: false });
    info.value = r;
    applyTheme(r.theme);
    document.title = `${r.outlet.name} · Layar pelanggan`;
    if (r.state) setState(r.state);
  } catch (e) {
    error.value = (e as Error).message;
    return;
  }
  socket = io({ path: '/api/socket.io', auth: { display: token }, transports: ['websocket', 'polling'], reconnectionDelayMax: 10_000 });
  socket.on('ready', () => (connected.value = true));
  socket.on('disconnect', () => (connected.value = false));
  socket.on('denied', () => {
    error.value = 'Layar ini dicabut oleh kasir. Minta link baru.';
    socket?.disconnect();
  });
  socket.on('state', (s: State) => setState(s));
  ping = setInterval(() => api(`/displays/connect/${token}/ping`, { body: {}, auth: false }).catch(() => {}), 60_000);
});
onBeforeUnmount(() => {
  socket?.disconnect();
  if (ping) clearInterval(ping);
  clearInterval(tick);
});

async function confirm() {
  try {
    await api(`/displays/connect/${token}/confirm`, { body: {}, auth: false });
    confirmed.value = true;
  } catch {
    /* abaikan */
  }
}
const items = computed(() => st.value.items ?? []);
const t = computed(() => st.value.totals);
const showQris = computed(() => st.value.phase === 'pay' && st.value.method === 'QRIS' && !!info.value?.qrisImage);
function fullscreen() {
  document.documentElement.requestFullscreen?.().catch(() => {});
}
</script>

<template>
  <main class="cd" @dblclick="fullscreen">
    <div v-if="error" class="cd-center"><h1>Layar pelanggan</h1><p>{{ error }}</p></div>
    <template v-else-if="info">
      <header class="cd-head">
        <img v-if="info.outlet.logoUrl" :src="info.outlet.logoUrl" alt="" class="cd-logo" />
        <div style="flex: 1; min-width: 0">
          <div class="cd-name">{{ info.outlet.name }}</div>
          <div v-if="info.outlet.address" class="cd-sub">{{ info.outlet.address }}</div>
        </div>
        <div class="num cd-sub" style="text-align: right">{{ longDate(now) }}<br />{{ clock(now) }}</div>
        <span :title="connected ? 'Tersambung' : 'Menyambung…'" :style="{ width: '10px', height: '10px', borderRadius: '999px', background: connected ? 'var(--success)' : 'var(--warn)' }" />
      </header>

      <section v-if="st.phase === 'idle'" class="cd-center">
        <h1>Selamat datang</h1>
        <p>Pesanan Anda akan tampil di layar ini.</p>
      </section>

      <section v-else-if="st.phase === 'done' || st.phase === 'saved'" class="cd-center">
        <div class="cd-check">✓</div>
        <h1>{{ st.phase === 'done' ? 'Terima kasih!' : 'Pesanan dicatat' }}</h1>
        <p v-if="st.phase === 'done'" class="num">Total {{ rp(st.total ?? 0) }}<template v-if="st.change"> · Kembalian <b>{{ rp(st.change) }}</b></template></p>
        <p v-else>Silakan bayar nanti di kasir.</p>
        <p v-if="st.member && st.pointsEarned" class="num cd-points">{{ st.member.name }} mendapat +{{ num(st.pointsEarned) }} poin · total {{ num(st.member.points) }} poin</p>
        <p class="num cd-sub">No. pesanan {{ st.no }}</p>
      </section>

      <div v-else class="cd-body">
        <section class="cd-items">
          <h2>Pesanan Anda <span v-if="st.table" class="num">· Meja {{ st.table }}</span><span v-else-if="st.type === 'TAKE_AWAY'">· Take away</span></h2>
          <div v-for="(it, i) in items" :key="i" class="cd-item" :class="{ old: it.old }">
            <span class="num cd-qty">{{ it.qty }}×</span>
            <span style="flex: 1; min-width: 0">
              <b>{{ it.name }}</b>
              <span v-if="it.desc" class="cd-desc">{{ it.desc }}</span>
              <span v-if="it.note" class="cd-desc" style="font-style: italic">Catatan: {{ it.note }}</span>
            </span>
            <b class="num">{{ rp(it.total) }}</b>
          </div>
          <p v-if="!items.length" class="cd-sub">Belum ada item.</p>
        </section>
        <aside class="cd-side">
          <div v-if="st.member" class="cd-member">Member <b>{{ st.member.name }}</b> · <span class="num">{{ num(st.member.points) }} poin</span></div>
          <template v-if="t">
            <div class="num cd-row"><span>Subtotal</span><span>{{ rp(t.subtotal) }}</span></div>
            <div v-if="t.discount" class="num cd-row" style="color: var(--success)"><span>Diskon</span><span>− {{ rp(t.discount) }}</span></div>
            <div v-if="t.service" class="num cd-row"><span>Service {{ t.serviceRate }}%</span><span>{{ rp(t.service) }}</span></div>
            <div v-if="t.tax" class="num cd-row"><span>Pajak {{ t.taxRate }}%</span><span>{{ rp(t.tax) }}</span></div>
            <div v-if="t.rounding" class="num cd-row"><span>Pembulatan</span><span>{{ t.rounding > 0 ? '' : '− ' }}{{ rp(Math.abs(t.rounding)) }}</span></div>
            <div class="num cd-total"><span>Total</span><span>{{ rp(t.total) }}</span></div>
          </template>
          <template v-if="st.phase === 'pay'">
            <div v-for="(p, i) in st.paid ?? []" :key="i" class="num cd-row"><span>{{ p.label }}</span><span>{{ rp(p.amount) }}</span></div>
            <div class="cd-pay">
              <div class="cd-sub">{{ st.paid?.length ? 'Sisa' : 'Bayar' }} dengan {{ st.methodLabel }}</div>
              <div class="num" style="font-size: 34px; font-weight: 800">{{ rp(st.rest ?? 0) }}</div>
              <div v-if="st.method === 'CASH' && st.amount" class="num cd-row"><span>Uang diterima</span><span>{{ rp(st.amount) }}</span></div>
              <div v-if="st.method === 'CASH' && st.change" class="num cd-row" style="font-weight: 800; color: var(--success)"><span>Kembalian</span><span>{{ rp(st.change) }}</span></div>
            </div>
            <div v-if="showQris" class="cd-qris">
              <img :src="info.qrisImage!" alt="Kode QRIS" />
              <span>Pindai dengan aplikasi bank atau e-wallet, bayar <b class="num">{{ rp(st.amount ?? 0) }}</b></span>
            </div>
          </template>
          <button v-else-if="items.length" class="cd-confirm" :class="{ ok: confirmed }" :disabled="confirmed" @click="confirm">{{ confirmed ? '✓ Terima kasih, kasir sudah diberi tahu' : 'Pesanan sudah benar' }}</button>
        </aside>
      </div>
    </template>
  </main>
</template>

<style scoped>
.cd { min-height: 100dvh; background: var(--bg); color: var(--text); display: flex; flex-direction: column; }
.cd-head { display: flex; align-items: center; gap: 16px; padding: 18px 28px; background: var(--surface); border-bottom: 1px solid var(--border); }
.cd-logo { width: 56px; height: 56px; object-fit: contain; border-radius: 12px; }
.cd-name { font-size: 24px; font-weight: 800; }
.cd-sub { font-size: 15px; color: var(--muted); }
.cd-center { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; padding: 24px; }
.cd-center h1 { margin: 0; font-size: clamp(32px, 6vw, 64px); font-weight: 800; letter-spacing: -0.02em; }
.cd-center p { margin: 0; font-size: clamp(18px, 2.4vw, 26px); }
.cd-check { width: 96px; height: 96px; border-radius: 999px; background: var(--success); color: #fff; display: grid; place-items: center; font-size: 56px; font-weight: 800; }
.cd-points { color: var(--accent-text); font-weight: 700; }
.cd-body { flex: 1; display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(320px, 1fr); gap: 0; min-height: 0; }
.cd-items { padding: 24px 28px; overflow-y: auto; }
.cd-items h2 { margin: 0 0 12px; font-size: 22px; }
.cd-item { display: flex; gap: 14px; align-items: flex-start; padding: 14px 0; border-bottom: 1px solid var(--border); font-size: 20px; }
.cd-item.old { opacity: 0.6; }
.cd-qty { min-width: 48px; font-weight: 800; color: var(--accent-text); }
.cd-desc { display: block; font-size: 15px; color: var(--muted); }
.cd-side { padding: 24px 28px; background: var(--surface); border-left: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }
.cd-row { display: flex; justify-content: space-between; font-size: 18px; color: var(--muted); }
.cd-total { display: flex; justify-content: space-between; align-items: baseline; font-size: 36px; font-weight: 800; border-top: 2px dashed var(--border); padding-top: 12px; margin-top: 4px; }
.cd-member { padding: 10px 14px; border-radius: 12px; background: var(--accent-soft); color: var(--accent-text); font-size: 16px; }
.cd-pay { padding: 14px; border-radius: 14px; background: var(--surface-2); display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
.cd-qris { display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; font-size: 16px; }
.cd-qris img { width: min(320px, 100%); aspect-ratio: 1; object-fit: contain; background: #fff; border-radius: 14px; padding: 8px; }
.cd-confirm { margin-top: auto; min-height: 72px; border-radius: 16px; border: 0; background: var(--accent); color: var(--on-accent); font-size: 22px; font-weight: 800; }
.cd-confirm.ok { background: var(--success); color: #fff; font-size: 18px; }
@media (max-width: 800px) { .cd-body { grid-template-columns: 1fr; } .cd-side { border-left: 0; border-top: 1px solid var(--border); } }
</style>
