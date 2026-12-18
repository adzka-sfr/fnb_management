<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api';
import { clock } from '../lib/format';
import type { Order } from '../lib/types';
import { useToast } from '../stores/toast';

/** Layar dapur: antrean pesanan hari ini, yang paling lama di depan. Diperbarui otomatis. */
const toast = useToast();
const queue = ref<Order[]>([]);
const done = ref<Order[]>([]);
const loaded = ref(false);
const now = ref(Date.now());
const busy = ref<string | null>(null);

async function load() {
  try {
    const r = await api<{ queue: Order[]; done: Order[] }>('/orders/kitchen');
    queue.value = r.queue;
    done.value = r.done;
    loaded.value = true;
  } catch (e) {
    toast.err((e as Error).message);
  }
}
onMounted(load);
const timer = setInterval(() => {
  now.value = Date.now();
  load();
}, 10000);
onBeforeUnmount(() => clearInterval(timer));

const waitMin = (o: Order) => Math.max(0, Math.floor((now.value - new Date(o.createdAt).getTime()) / 60000));
const waitColor = (o: Order) => (waitMin(o) >= 15 ? 'var(--danger)' : waitMin(o) >= 8 ? 'var(--warn)' : 'var(--success)');

async function mark(o: Order, isDone: boolean) {
  busy.value = o.id;
  try {
    await api(`/orders/${o.id}/${isDone ? 'kitchen-done' : 'kitchen-undo'}`, { body: {} });
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = null;
  }
}
</script>

<template>
  <div class="page" style="max-width: 1400px">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Dapur</h1>
        <p class="page-sub">Pesanan hari ini yang perlu dibuat, paling lama di depan. Diperbarui otomatis setiap 10 detik.</p>
      </div>
      <span class="badge-soft num">{{ queue.length }} antre</span>
    </div>

    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; align-items: start">
      <article v-for="o in queue" :key="o.id" class="card" style="display: flex; flex-direction: column; overflow: hidden" :style="{ borderTop: '5px solid ' + waitColor(o) }">
        <header style="padding: 12px 14px; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; border-bottom: 1px solid var(--border)">
          <div>
            <div style="font-weight: 800; font-size: 18px">{{ o.type === 'DINE_IN' ? 'Meja ' + o.tableNo : 'Take away' }}</div>
            <div class="num" style="font-size: 12px; color: var(--muted)">{{ o.no }} · {{ clock(o.createdAt) }} · {{ o.cashier.split(' ')[0] }}</div>
          </div>
          <div class="num" style="text-align: right; font-weight: 800; font-size: 18px" :style="{ color: waitColor(o) }">{{ waitMin(o) }}′</div>
        </header>
        <ul style="list-style: none; margin: 0; padding: 8px 14px; display: flex; flex-direction: column; gap: 8px; flex: 1">
          <li v-for="it in o.items" :key="it.id" style="display: flex; gap: 10px">
            <span class="num" style="min-width: 30px; height: 30px; border-radius: 8px; background: var(--accent-soft); color: var(--accent-text); display: grid; place-items: center; font-weight: 800">{{ it.qty }}</span>
            <span style="flex: 1; min-width: 0">
              <span style="font-weight: 700; font-size: 15px">{{ it.name }}</span>
              <span v-if="it.modifiers.length" style="display: block; font-size: 13px; color: var(--accent-text); font-weight: 600">{{ it.modifiers.map((m) => (m.name === 'Normal' ? m.groupName + ' normal' : m.name)).join(' · ') }}</span>
              <span v-if="it.note" style="display: block; font-size: 13px; font-style: italic; color: var(--warn); font-weight: 600">Catatan: {{ it.note }}</span>
            </span>
          </li>
        </ul>
        <footer style="padding: 10px 14px 14px; display: flex; gap: 8px; align-items: center">
          <span class="chip" :style="{ background: 'var(--surface-2)', color: o.status === 'PAID' ? 'var(--success)' : 'var(--warn)' }">{{ o.status === 'PAID' ? 'Lunas' : 'Belum dibayar' }}</span>
          <div style="flex: 1" />
          <button class="btn btn-primary" style="min-height: 48px" :disabled="busy === o.id" @click="mark(o, true)"><Icon name="check" :size="18" />Selesai</button>
        </footer>
      </article>
    </div>
    <p v-if="loaded && !queue.length" class="card" style="margin: 0; padding: 40px 16px; text-align: center; color: var(--muted)">Tidak ada pesanan yang menunggu. Pesanan baru dari kasir akan muncul di sini.</p>

    <section v-if="done.length" style="display: flex; flex-direction: column; gap: 8px">
      <h2 style="margin: 8px 0 0; font-size: 16px; font-weight: 700">Baru selesai</h2>
      <div class="card" style="overflow: hidden">
        <div v-for="o in done" :key="o.id" style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border)">
          <span style="flex: 1; min-width: 0">
            <b>{{ o.type === 'DINE_IN' ? 'Meja ' + o.tableNo : 'Take away' }}</b>
            <span class="num" style="font-size: 13px; color: var(--muted)"> · {{ o.no }} · {{ o.items.map((i) => i.qty + 'x ' + i.name).join(', ') }}</span>
          </span>
          <span class="num" style="font-size: 13px; color: var(--muted)">{{ o.kitchenDoneAt ? clock(o.kitchenDoneAt) : '' }}</span>
          <button class="btn" :disabled="busy === o.id" @click="mark(o, false)">Kembalikan</button>
        </div>
      </div>
    </section>
  </div>
</template>
