<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import Sheet from '../components/Sheet.vue';
import Receipt from '../components/Receipt.vue';
import PayDialog from '../components/PayDialog.vue';
import ReceiptDialog from '../components/ReceiptDialog.vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api';
import { clock, rp, todayISO } from '../lib/format';
import type { Order, PayInput } from '../lib/types';
import { useApproval } from '../stores/approval';
import { useCart } from '../stores/cart';
import { useRouter } from 'vue-router';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';
import { useNotif } from '../stores/notif';
import { useCatalog } from '../stores/catalog';

const s = useSession();
const toast = useToast();
const notif = useNotif();
const catalog = useCatalog();
const approval = useApproval();
const cart = useCart();
const router = useRouter();
const isBoss = computed(() => s.me?.user.role === 'OWNER' || s.me?.user.role === 'MANAGER');
const date = ref(todayISO());
const status = ref<'' | 'OPEN' | 'PAID' | 'CANCELLED'>('');
const data = ref<{ counts: Record<string, number>; orders: Order[] } | null>(null);
const loading = ref(false);
const detail = ref<Order | null>(null);
const paying = ref<Order | null>(null);
const payBusy = ref(false);
const paidReceipt = ref<Order | null>(null);
const cancelFor = ref<Order | null>(null);
const cancelReason = ref('');

async function load() {
  loading.value = true;
  try {
    data.value = await api(`/orders?date=${date.value}${status.value ? '&status=' + status.value : ''}`);
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    loading.value = false;
  }
}
onMounted(load);
watch([date, status], load);

const STATUS = {
  OPEN: { label: 'Dibuka', bg: 'color-mix(in srgb, var(--warn) 16%, var(--surface))', fg: 'var(--warn)' },
  PAID: { label: 'Lunas', bg: 'color-mix(in srgb, var(--success) 16%, var(--surface))', fg: 'var(--success)' },
  CANCELLED: { label: 'Dibatalkan', bg: 'var(--surface-2)', fg: 'var(--muted)' },
} as const;
const tabs = computed(() => [
  { id: '' as const, label: 'Semua', n: Object.values(data.value?.counts ?? {}).reduce((a, b) => a + b, 0) },
  { id: 'OPEN' as const, label: 'Dibuka', n: data.value?.counts.OPEN ?? 0 },
  { id: 'PAID' as const, label: 'Lunas', n: data.value?.counts.PAID ?? 0 },
  { id: 'CANCELLED' as const, label: 'Dibatalkan', n: data.value?.counts.CANCELLED ?? 0 },
]);
const openOrders = computed(() => (data.value?.orders ?? []).filter((o) => o.status === 'OPEN'));
const canCancel = (o: Order) => o.status !== 'CANCELLED';
function continueAtPos(o: Order) {
  cart.continueOrder(o);
  detail.value = null;
  router.push({ name: 'pos' });
}
const place = (o: Order) => (o.type === 'DINE_IN' ? 'Meja ' + o.tableNo : 'Take away');

async function pay(payments: PayInput[]) {
  if (!paying.value) return;
  payBusy.value = true;
  try {
    const o = await api<Order>(`/orders/${paying.value.id}/pay`, { body: { payments } });
    paying.value = null;
    detail.value = null;
    paidReceipt.value = o;
    load();
    notif.refresh();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    payBusy.value = false;
  }
}
async function doCancel() {
  if (!cancelFor.value) return;
  const target = cancelFor.value;
  try {
    const o = await approval.run(`Batalkan ${target.no} (${rp(target.total)})`, (a) => api<Order>(`/orders/${target.id}/cancel`, { body: { reason: cancelReason.value, approval: a } }));
    if (!o) return;
    toast.ok(`Pesanan ${o.no} dibatalkan`);
    cancelFor.value = null;
    cancelReason.value = '';
    detail.value = o;
    load();
    notif.refresh();
    if (catalog.loaded) catalog.load(); // stok dikembalikan
  } catch (e) {
    toast.err((e as Error).message);
  }
}
const print = () => window.print();
</script>

<template>
  <div class="page">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Pesanan</h1>
        <p class="page-sub">Pesanan yang masih dibuka dan yang sudah selesai.</p>
      </div>
      <label v-if="isBoss" class="field" style="flex-direction: row; align-items: center; gap: 8px">Tanggal <input v-model="date" type="date" class="input" style="width: auto" :max="todayISO()" /></label>
    </div>

    <template v-if="openOrders.length && !status">
      <h2 style="margin: 4px 0 0; font-size: 16px; font-weight: 700">Belum dibayar</h2>
      <div class="tiles">
        <button v-for="o in openOrders" :key="o.id" class="card hov" style="padding: 16px; display: flex; flex-direction: column; gap: 10px; text-align: left" @click="detail = o">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%">
            <span class="num" style="font-weight: 700">{{ o.no.slice(-4) }} · {{ place(o) }}</span>
            <span class="chip" :style="{ background: STATUS.OPEN.bg, color: STATUS.OPEN.fg }">{{ STATUS.OPEN.label }}</span>
          </div>
          <div style="font-size: 14px; color: var(--muted)">{{ o.items.map((i) => i.qty + 'x ' + i.name).join(', ') }}</div>
          <div class="num" style="display: flex; justify-content: space-between; width: 100%; font-size: 14px"><span style="color: var(--muted)">Masuk {{ clock(o.createdAt) }}</span><b>{{ rp(o.total) }}</b></div>
        </button>
      </div>
    </template>

    <div role="tablist" aria-label="Filter status" style="display: flex; gap: 8px; overflow-x: auto">
      <button v-for="t in tabs" :key="t.id" role="tab" :aria-selected="status === t.id" class="press" :style="{ flex: 'none', minHeight: '40px', padding: '0 14px', borderRadius: '999px', border: '1px solid ' + (status === t.id ? 'var(--accent)' : 'var(--border)'), background: status === t.id ? 'var(--accent)' : 'var(--surface)', color: status === t.id ? 'var(--on-accent)' : 'var(--text)', fontWeight: 600, fontSize: '13px' }" @click="status = t.id">
        {{ t.label }} <span class="num" style="opacity: 0.75">{{ t.n }}</span>
      </button>
    </div>

    <section class="card" style="overflow: hidden">
      <div style="overflow-x: auto">
        <table class="t num" style="min-width: 640px; font-size: 14px">
          <thead>
            <tr><th scope="col">No. transaksi</th><th scope="col">Jam</th><th scope="col">Jenis</th><th scope="col">Kasir</th><th scope="col">Status</th><th scope="col" style="text-align: right">Item</th><th scope="col" style="text-align: right">Total</th></tr>
          </thead>
          <tbody>
            <tr v-for="o in data?.orders ?? []" :key="o.id" style="cursor: pointer" @click="detail = o">
              <th scope="row" style="font-weight: 600"><button style="border: 0; background: transparent; padding: 0; font-weight: 600; color: var(--accent-text)" @click.stop="detail = o">{{ o.no }}</button></th>
              <td style="color: var(--muted)">{{ clock(o.createdAt) }}</td>
              <td><span class="chip" :style="{ background: o.type === 'DINE_IN' ? 'var(--accent-soft)' : 'var(--surface-2)', color: o.type === 'DINE_IN' ? 'var(--accent-text)' : 'var(--text)' }">{{ place(o) }}</span></td>
              <td>{{ o.cashier.split(' ')[0] }}</td>
              <td><span class="chip" :style="{ background: STATUS[o.status].bg, color: STATUS[o.status].fg }">{{ STATUS[o.status].label }}</span></td>
              <td style="text-align: right">{{ o.itemCount }}</td>
              <td style="text-align: right; font-weight: 700" :style="{ textDecoration: o.status === 'CANCELLED' ? 'line-through' : 'none' }">{{ rp(o.total) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="data && !data.orders.length" style="margin: 0; padding: 32px 16px; text-align: center; color: var(--muted)">{{ loading ? 'Memuat…' : 'Belum ada pesanan.' }}</p>
    </section>
  </div>

  <Sheet v-if="detail" :title="detail.no" :subtitle="place(detail) + ' · ' + STATUS[detail.status].label" :width="440" @close="detail = null">
    <div style="display: flex; flex-direction: column; gap: 12px">
      <div v-if="detail.status === 'CANCELLED'" style="padding: 12px 14px; border-radius: 12px; background: var(--surface-2); font-size: 14px">Dibatalkan: {{ detail.cancelReason }}</div>
      <div v-else-if="s.me?.features.includes('KDS')" class="num" style="padding: 10px 14px; border-radius: 12px; background: var(--surface-2); font-size: 14px">Dapur: {{ detail.kitchenDoneAt ? 'selesai pukul ' + clock(detail.kitchenDoneAt) : 'sedang diproses' }}</div>
      <Receipt :order="detail" />
    </div>
    <template #footer>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button v-if="canCancel(detail)" class="btn btn-danger" @click="cancelFor = detail"><Icon name="trash" :size="18" />Batalkan</button>
        <div style="flex: 1" />
        <button class="btn" @click="print"><Icon name="printer" :size="18" />Cetak</button>
        <button v-if="detail.status === 'OPEN' && s.canOpen('pos')" class="btn" @click="continueAtPos(detail)"><Icon name="plus" :size="18" />Tambah / ubah</button>
        <button v-if="detail.status === 'OPEN' && s.canOpen('pos')" class="btn btn-primary" @click="paying = detail">Bayar {{ rp(detail.total) }}</button>
      </div>
    </template>
  </Sheet>

  <PayDialog v-if="paying" :total="paying.total" :busy="payBusy" @close="paying = null" @pay="pay" />
  <ReceiptDialog v-if="paidReceipt" :order="paidReceipt" primary-label="Selesai" @close="paidReceipt = null" @primary="paidReceipt = null" />

  <Sheet v-if="cancelFor" :title="'Batalkan ' + cancelFor.no + '?'" :width="420" :z="65" @close="cancelFor = null">
    <form id="cancel-form" style="display: flex; flex-direction: column; gap: 12px" @submit.prevent="doCancel">
      <p style="margin: 0; font-size: 14px; color: var(--muted)">{{ cancelFor.status === 'PAID' ? 'Pesanan ini sudah lunas. Pembatalan tercatat dan tidak dihitung di penjualan; kembalikan uang pelanggan dari laci.' : 'Pesanan yang belum dibayar akan ditutup.' }} {{ isBoss ? '' : 'Perlu PIN manajer.' }}</p>
      <label class="field">Alasan<input v-model="cancelReason" class="input" required minlength="3" maxlength="255" placeholder="Contoh: pelanggan batal pesan" /></label>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <button class="btn" @click="cancelFor = null">Kembali</button>
        <button class="btn btn-primary" type="submit" form="cancel-form" style="background: var(--danger); color: #fff">Batalkan pesanan</button>
      </div>
    </template>
  </Sheet>
</template>
