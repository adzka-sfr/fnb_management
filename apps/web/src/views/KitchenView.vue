<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import { api } from '../lib/api';
import { clock } from '../lib/format';
import { live, useLive } from '../lib/realtime';
import type { Order } from '../lib/types';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

/**
 * Layar dapur dua kolom: kiri antrean yang harus dibuat (paling lama di depan), kanan "Siap diantar"
 * untuk pelayan. Dapur menekan Selesai, pelayan menekan Sudah diantar. Diperbarui langsung lewat WebSocket.
 */
const s = useSession();
const toast = useToast();
const queue = ref<Order[]>([]);
const ready = ref<Order[]>([]);
const served = ref<Order[]>([]);
const cfg = ref({ warnMinutes: 10, dangerMinutes: 20 });
const loaded = ref(false);
const now = ref(Date.now());
const busy = ref<string | null>(null);
const tab = ref<'queue' | 'ready'>('queue'); // untuk layar sempit

async function load() {
  try {
    const r = await api<{ queue: Order[]; ready: Order[]; served: Order[]; settings: { warnMinutes: number; dangerMinutes: number } }>('/orders/kitchen');
    queue.value = r.queue;
    ready.value = r.ready;
    served.value = r.served;
    cfg.value = r.settings;
    loaded.value = true;
  } catch (e) {
    toast.err((e as Error).message);
  }
}
onMounted(load);
useLive(['orders', 'kitchen-settings'], load, 10_000);
const tick = setInterval(() => (now.value = Date.now()), 15_000);
onBeforeUnmount(() => clearInterval(tick));

const mins = (iso: string) => Math.max(0, Math.floor((now.value - new Date(iso).getTime()) / 60000));
const waitColor = (o: Order) => {
  const m = mins(o.createdAt);
  return m >= cfg.value.dangerMinutes ? 'var(--danger)' : m >= cfg.value.warnMinutes ? 'var(--warn)' : 'var(--success)';
};
const lateCount = computed(() => queue.value.filter((o) => mins(o.createdAt) >= cfg.value.dangerMinutes).length);
const where = (o: Order) => (o.type === 'DINE_IN' ? 'Meja ' + o.tableNo : 'Take away');
const modText = (it: Order['items'][number]) => it.modifiers.map((m) => (m.name === 'Normal' ? m.groupName + ' normal' : m.name)).join(' · ');

async function step(o: Order, action: 'kitchen-done' | 'kitchen-undo' | 'served' | 'unserve') {
  busy.value = o.id;
  try {
    await api(`/orders/${o.id}/${action}`, { body: {} });
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = null;
  }
}

// Pengaturan batas waktu (pemilik)
const setForm = ref<{ warn: number; danger: number } | null>(null);
const saving = ref(false);
async function saveCfg() {
  const f = setForm.value!;
  if (!(f.warn >= 1 && f.danger > f.warn)) return toast.err('Batas merah harus lebih lama dari batas kuning');
  saving.value = true;
  try {
    cfg.value = await api('/settings/kitchen', { method: 'PUT', body: { warnMinutes: Number(f.warn), dangerMinutes: Number(f.danger) } });
    setForm.value = null;
    toast.ok('Batas waktu dapur disimpan');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page" style="max-width: 1600px">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Dapur</h1>
        <p class="page-sub">
          Kartu hijau baru masuk, kuning sejak {{ cfg.warnMinutes }} menit, merah sejak {{ cfg.dangerMinutes }} menit.
          <span :style="{ color: live ? 'var(--success)' : 'var(--warn)', fontWeight: 600 }">{{ live ? '● Langsung' : '● Menyambung…' }}</span>
        </p>
      </div>
      <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap">
        <span class="badge-soft num">{{ queue.length }} antre</span>
        <span v-if="lateCount" class="chip num" style="background: color-mix(in srgb, var(--danger) 12%, var(--surface)); color: var(--danger); padding: 5px 12px">{{ lateCount }} terlambat</span>
        <button v-if="s.isOwner" class="btn" @click="setForm = { warn: cfg.warnMinutes, danger: cfg.dangerMinutes }"><Icon name="settings" :size="18" />Batas waktu</button>
      </div>
    </div>

    <div role="tablist" class="k-tabs" aria-label="Kolom dapur">
      <button role="tab" :aria-selected="tab === 'queue'" class="press" :class="{ on: tab === 'queue' }" @click="tab = 'queue'">Antrean <span class="num">{{ queue.length }}</span></button>
      <button role="tab" :aria-selected="tab === 'ready'" class="press" :class="{ on: tab === 'ready' }" @click="tab = 'ready'">Siap diantar <span class="num">{{ ready.length }}</span></button>
    </div>

    <div class="k-cols">
      <section class="k-queue" :class="{ hidden: tab !== 'queue' }" aria-label="Antrean dimasak">
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 12px; align-items: start">
          <article v-for="o in queue" :key="o.id" class="card" style="display: flex; flex-direction: column; overflow: hidden" :style="{ borderTop: '6px solid ' + waitColor(o) }">
            <header style="padding: 12px 14px; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; border-bottom: 1px solid var(--border)">
              <div>
                <div style="font-weight: 800; font-size: 18px">{{ where(o) }}</div>
                <div class="num" style="font-size: 12px; color: var(--muted)">{{ o.no }} · {{ clock(o.createdAt) }} · {{ o.cashier.split(' ')[0] }}</div>
              </div>
              <div class="num" style="text-align: right; font-weight: 800; font-size: 20px" :style="{ color: waitColor(o) }">{{ mins(o.createdAt) }}′</div>
            </header>
            <ul style="list-style: none; margin: 0; padding: 8px 14px; display: flex; flex-direction: column; gap: 8px; flex: 1">
              <li v-for="it in o.items" :key="it.id" :style="{ display: 'flex', gap: '10px', opacity: (o.lastBatch ?? 1) > 1 && (it.batch ?? 1) < (o.lastBatch ?? 1) ? 0.55 : 1 }">
                <span class="num" style="min-width: 30px; height: 30px; border-radius: 8px; background: var(--accent-soft); color: var(--accent-text); display: grid; place-items: center; font-weight: 800">{{ it.qty }}</span>
                <span style="flex: 1; min-width: 0">
                  <span style="font-weight: 700; font-size: 15px">{{ it.name }}</span>
                  <span v-if="(o.lastBatch ?? 1) > 1 && it.batch === o.lastBatch" class="chip" style="margin-left: 6px; background: var(--warn); color: #fff; font-size: 11px">Tambahan baru</span>
                  <span v-if="it.modifiers.length" style="display: block; font-size: 13px; color: var(--accent-text); font-weight: 600">{{ modText(it) }}</span>
                  <span v-if="it.note" style="display: block; font-size: 13px; font-style: italic; color: var(--warn); font-weight: 600">Catatan: {{ it.note }}</span>
                </span>
              </li>
            </ul>
            <footer style="padding: 10px 14px 14px; display: flex; gap: 8px; align-items: center">
              <span class="chip" :style="{ background: 'var(--surface-2)', color: o.status === 'PAID' ? 'var(--success)' : 'var(--warn)' }">{{ o.status === 'PAID' ? 'Lunas' : 'Belum dibayar' }}</span>
              <div style="flex: 1" />
              <button class="btn btn-primary" style="min-height: 52px; padding: 0 18px" :disabled="busy === o.id" @click="step(o, 'kitchen-done')"><Icon name="check" :size="18" />Selesai</button>
            </footer>
          </article>
        </div>
        <p v-if="loaded && !queue.length" class="card" style="margin: 0; padding: 40px 16px; text-align: center; color: var(--muted)">Tidak ada pesanan yang menunggu. Pesanan baru dari kasir muncul di sini seketika.</p>
      </section>

      <aside class="k-ready" :class="{ hidden: tab !== 'ready' }" aria-label="Siap diantar">
        <div class="k-ready-head">
          <h2 style="margin: 0; font-size: 17px; font-weight: 800">Siap diantar <span class="num" style="color: var(--muted)">{{ ready.length }}</span></h2>
          <span style="font-size: 12px; color: var(--muted)">Untuk pelayan</span>
        </div>
        <div v-for="o in ready" :key="o.id" class="ready-card">
          <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px">
            <span style="font-weight: 800; font-size: 22px">{{ where(o) }}</span>
            <span class="num" style="font-size: 12px; color: var(--muted)">siap {{ o.kitchenDoneAt ? clock(o.kitchenDoneAt) : '' }}<template v-if="o.kitchenDoneAt"> · {{ mins(o.kitchenDoneAt) }}′ lalu</template></span>
          </div>
          <div class="num" style="font-size: 13px; color: var(--muted)">{{ o.no }}</div>
          <div style="font-size: 14px; line-height: 1.4">{{ o.items.map((i) => i.qty + '× ' + i.name).join(', ') }}</div>
          <div style="display: grid; grid-template-columns: 1fr 1.5fr; gap: 8px; margin-top: 4px">
            <button class="btn" style="min-height: 48px; padding: 0 8px" :disabled="busy === o.id" :aria-label="'Kembalikan ' + o.no + ' ke antrean'" @click="step(o, 'kitchen-undo')">Kembalikan</button>
            <button class="btn btn-primary" style="min-height: 48px; white-space: nowrap" :disabled="busy === o.id" @click="step(o, 'served')"><Icon name="check" :size="18" />Sudah diantar</button>
          </div>
        </div>
        <p v-if="loaded && !ready.length" style="margin: 0; padding: 20px 8px; text-align: center; color: var(--muted); font-size: 14px">Belum ada pesanan yang siap diantar.</p>

        <details v-if="served.length" style="margin-top: 4px">
          <summary style="cursor: pointer; font-weight: 700; font-size: 14px; min-height: 40px; display: flex; align-items: center">Baru diantar ({{ served.length }})</summary>
          <div v-for="o in served" :key="o.id" style="display: flex; align-items: center; gap: 8px; padding: 8px 0; border-top: 1px solid var(--border); font-size: 13px">
            <span style="flex: 1; min-width: 0"><b>{{ where(o) }}</b> <span class="num" style="color: var(--muted)">· {{ o.no }} · {{ o.servedAt ? clock(o.servedAt) : '' }}</span></span>
            <button class="btn" style="min-height: 36px; font-size: 13px" :disabled="busy === o.id" @click="step(o, 'unserve')">Batal antar</button>
          </div>
        </details>
      </aside>
    </div>
  </div>

  <Sheet v-if="setForm" title="Batas waktu dapur" subtitle="Warna kartu berdasarkan lama menunggu" :width="420" @close="setForm = null">
    <form id="k-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="saveCfg">
      <label class="field">
        <span><span style="display: inline-block; width: 12px; height: 12px; border-radius: 3px; background: var(--warn); margin-right: 6px" />Kuning setelah (menit)</span>
        <input v-model.number="setForm.warn" class="input num" type="number" min="1" max="240" inputmode="numeric" required style="max-width: 140px" />
      </label>
      <label class="field">
        <span><span style="display: inline-block; width: 12px; height: 12px; border-radius: 3px; background: var(--danger); margin-right: 6px" />Merah setelah (menit)</span>
        <input v-model.number="setForm.danger" class="input num" type="number" min="2" max="480" inputmode="numeric" required style="max-width: 140px" />
      </label>
      <p style="margin: 0; font-size: 13px; color: var(--muted)">Contoh kafe minuman: 5 dan 10 menit. Resto makanan berat: 15 dan 25 menit. Berlaku untuk semua layar dapur.</p>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <button class="btn" @click="setForm = null">Batal</button>
        <button class="btn btn-primary" type="submit" form="k-form" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button>
      </div>
    </template>
  </Sheet>
</template>

<style scoped>
.k-cols { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; }
.k-ready { position: sticky; top: 76px; display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 18px; background: color-mix(in srgb, var(--success) 8%, var(--surface)); border: 2px solid color-mix(in srgb, var(--success) 45%, var(--border)); max-height: calc(100vh - 100px); overflow-y: auto; }
.k-ready-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.ready-card { display: flex; flex-direction: column; gap: 4px; padding: 12px; border-radius: 14px; background: var(--surface); box-shadow: var(--shadow); border-left: 5px solid var(--success); }
.k-tabs { display: none; }
@media (max-width: 900px) {
  .k-cols { grid-template-columns: 1fr; }
  .k-ready { position: static; max-height: none; }
  .k-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; border-radius: 12px; background: var(--surface-2); }
  .k-tabs button { min-height: 44px; border: 0; border-radius: 9px; background: transparent; color: var(--muted); font-weight: 700; font-size: 15px; }
  .k-tabs button.on { background: var(--surface); color: var(--text); box-shadow: var(--shadow); }
  .hidden { display: none !important; }
}
</style>
