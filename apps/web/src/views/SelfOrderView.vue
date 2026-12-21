<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import QRCode from 'qrcode';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import Toggle from '../components/Toggle.vue';
import { api } from '../lib/api';
import { clock, rp } from '../lib/format';
import { hostChoices, linkOn } from '../lib/links';
import { useLive } from '../lib/realtime';
import { useCatalog } from '../stores/catalog';
import { useNotif } from '../stores/notif';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

interface ReqItem { productId: string; qty: number; note?: string; options?: { groupId: string; optionIds: string[] }[] }
interface Req {
  id: string; tableId: string; tableName: string; type: 'ORDER' | 'CALL' | 'PAYMENT'; status: 'NEW' | 'DONE' | 'REJECTED';
  guestName: string | null; note: string | null; items: ReqItem[] | null; total: number | null; method: string | null; imageUrl: string | null;
  orderId: string | null; handledByName: string | null; handledAt: string | null; reason: string | null; createdAt: string;
}
interface Setting { enabled: boolean; mode: 'confirm' | 'auto'; allowCall: boolean; allowProof: boolean; welcome: string }
interface QrTable { id: string; name: string; area: string | null; active: boolean; token: string }

const s = useSession();
const toast = useToast();
const catalog = useCatalog();
const notif = useNotif();
const canSetup = computed(() => ['OWNER', 'MANAGER'].includes(s.me?.user.role ?? ''));
const tab = ref<'in' | 'qr'>('in');
const fresh = ref<Req[]>([]);
const done = ref<Req[]>([]);
const cfg = ref<Setting | null>(null);
const tables = ref<QrTable[]>([]);
const addresses = ref<{ name: string; address: string }[]>([]);
const host = ref('');
const qrs = ref<Record<string, string>>({});
const rejecting = ref<Req | null>(null);
const reason = ref('');
const proof = ref<Req | null>(null);
const proofRef = ref('');
const busy = ref('');

async function loadReqs() {
  try {
    const r = await api<{ fresh: Req[]; done: Req[] }>('/table-order/requests');
    fresh.value = r.fresh;
    done.value = r.done;
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function loadSetup() {
  try {
    cfg.value = await api<Setting>('/table-order/settings');
    if (canSetup.value) {
      const r = await api<{ tables: QrTable[]; addresses: { name: string; address: string }[] }>('/table-order/qr');
      tables.value = r.tables;
      addresses.value = r.addresses;
      if (!host.value) host.value = hostChoices(addresses.value)[0];
      await drawQrs();
    }
  } catch (e) {
    toast.err((e as Error).message);
  }
}
const urlOf = (t: QrTable) => linkOn(host.value, `/m/${t.token}`);
async function drawQrs() {
  const out: Record<string, string> = {};
  for (const t of tables.value) out[t.id] = await QRCode.toDataURL(urlOf(t), { margin: 1, width: 360 });
  qrs.value = out;
}
onMounted(() => {
  catalog.load(true);
  loadReqs();
  loadSetup();
});
useLive(['requests'], () => {
  loadReqs();
  notif.refresh();
});
useLive(['catalog'], () => catalog.load(true));

function itemText(it: ReqItem) {
  const p = catalog.productById.get(it.productId);
  const opts = (it.options ?? []).flatMap((o) => {
    const g = catalog.groupById.get(o.groupId);
    return o.optionIds.map((id) => g?.options.find((x) => x.id === id)?.name).filter(Boolean) as string[];
  });
  return { name: p?.name ?? 'Menu dihapus', opts: opts.join(' · '), note: it.note };
}
const kindLabel = { ORDER: 'Pesanan', CALL: 'Panggilan', PAYMENT: 'Bukti bayar' } as const;
const kindIcon = { ORDER: 'bag', CALL: 'bell', PAYMENT: 'qr' } as const;
const ago = (iso: string) => {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'baru saja' : m + ' menit lalu';
};

async function accept(r: Req, body: Record<string, unknown> = {}) {
  busy.value = r.id;
  try {
    await api(`/table-order/requests/${r.id}/accept`, { body });
    toast.ok(r.type === 'ORDER' ? `Pesanan meja ${r.tableName} dikirim ke dapur` : r.type === 'PAYMENT' ? `Tagihan meja ${r.tableName} lunas` : `Meja ${r.tableName} sudah didatangi`);
    proof.value = null;
    await loadReqs();
    notif.refresh();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = '';
  }
}
async function reject() {
  const r = rejecting.value!;
  busy.value = r.id;
  try {
    await api(`/table-order/requests/${r.id}/reject`, { body: { reason: reason.value } });
    rejecting.value = null;
    proof.value = null;
    reason.value = '';
    await loadReqs();
    notif.refresh();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = '';
  }
}
async function saveCfg() {
  try {
    cfg.value = await api<Setting>('/table-order/settings', { method: 'PUT', body: cfg.value });
    toast.ok('Tersimpan');
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function rotate(t: QrTable) {
  if (!window.confirm(`Ganti QR meja ${t.name}? Stiker QR lama tidak bisa dipakai lagi dan harus dicetak ulang.`)) return;
  try {
    const n = await api<QrTable>(`/table-order/qr/${t.id}`, { body: {} });
    tables.value = tables.value.map((x) => (x.id === t.id ? n : x));
    await drawQrs();
    toast.ok(`QR meja ${t.name} diganti`);
  } catch (e) {
    toast.err((e as Error).message);
  }
}
function printQrs() {
  window.print();
}
</script>

<template>
  <div class="page so-page" style="max-width: 1100px">
    <div class="no-print" style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Pesan dari meja</h1>
        <p class="page-sub">Pelanggan memindai QR di meja untuk melihat menu, memesan, memanggil pelayan, dan mengirim bukti bayar. Semua masuk ke sini dan ke lonceng.</p>
      </div>
      <div v-if="canSetup" role="tablist" style="display: flex; gap: 4px; padding: 4px; border-radius: 12px; background: var(--surface-2)">
        <button role="tab" :aria-selected="tab === 'in'" class="press tv" :class="{ on: tab === 'in' }" @click="tab = 'in'"><Icon name="bell" :size="16" />Masuk <span v-if="fresh.length" class="num badge">{{ fresh.length }}</span></button>
        <button role="tab" :aria-selected="tab === 'qr'" class="press tv" :class="{ on: tab === 'qr' }" @click="tab = 'qr'"><Icon name="qr" :size="16" />QR meja & pengaturan</button>
      </div>
    </div>

    <template v-if="tab === 'in'">
      <p v-if="cfg && !cfg.enabled" role="alert" class="card no-print" style="margin: 0; padding: 12px 16px; color: var(--warn); font-weight: 600">Pesan dari meja sedang dimatikan. Pelanggan yang memindai QR diminta pesan ke kasir.</p>
      <section style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px">
        <article v-for="r in fresh" :key="r.id" class="card req" :class="'k-' + r.type">
          <header style="display: flex; align-items: center; gap: 10px">
            <span class="kind"><Icon :name="kindIcon[r.type]" :size="18" /></span>
            <span style="flex: 1; min-width: 0">
              <b style="font-size: 17px">Meja {{ r.tableName }}</b> <span style="font-size: 13px; color: var(--muted)">· {{ kindLabel[r.type] }}</span>
              <span class="num" style="display: block; font-size: 12px; color: var(--muted)">{{ clock(r.createdAt) }} · {{ ago(r.createdAt) }}<template v-if="r.guestName"> · {{ r.guestName }}</template></span>
            </span>
          </header>
          <template v-if="r.type === 'ORDER'">
            <ul style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px">
              <li v-for="(it, i) in r.items ?? []" :key="i" style="font-size: 14px">
                <b class="num">{{ it.qty }}×</b> {{ itemText(it).name }}
                <span v-if="itemText(it).opts" style="display: block; font-size: 12px; color: var(--accent-text); font-weight: 600">{{ itemText(it).opts }}</span>
                <span v-if="it.note" style="display: block; font-size: 12px; color: var(--muted); font-style: italic">Catatan: {{ it.note }}</span>
              </li>
            </ul>
            <p v-if="r.note" style="margin: 0; font-size: 13px; color: var(--muted)">Catatan: {{ r.note }}</p>
            <div class="num" style="font-weight: 800">Perkiraan {{ rp(r.total ?? 0) }}</div>
            <div style="display: flex; gap: 6px">
              <button class="btn" style="flex: 1" :disabled="busy === r.id" @click="rejecting = r">Tolak</button>
              <button class="btn btn-primary" style="flex: 2" :disabled="busy === r.id" @click="accept(r)"><Icon name="check" :size="16" />Terima, kirim ke dapur</button>
            </div>
          </template>
          <template v-else-if="r.type === 'CALL'">
            <p style="margin: 0; font-size: 16px; font-weight: 700">{{ r.note || 'Panggil pelayan' }}</p>
            <button class="btn btn-primary" :disabled="busy === r.id" @click="accept(r)"><Icon name="check" :size="16" />Sudah didatangi</button>
          </template>
          <template v-else>
            <button class="proof-thumb" :aria-label="'Lihat bukti bayar meja ' + r.tableName" @click="proof = r; proofRef = ''"><img :src="r.imageUrl ?? ''" alt="" /></button>
            <div class="num" style="font-weight: 800">{{ r.method === 'TRANSFER' ? 'Transfer' : 'QRIS' }} {{ rp(r.total ?? 0) }}</div>
            <button class="btn btn-primary" @click="proof = r; proofRef = ''"><Icon name="search" :size="16" />Cek bukti</button>
          </template>
        </article>
      </section>
      <p v-if="!fresh.length" class="card" style="margin: 0; padding: 28px 16px; text-align: center; color: var(--muted)">Belum ada permintaan baru. Pesanan, panggilan, dan bukti bayar dari QR meja akan muncul di sini seketika.</p>

      <h2 v-if="done.length" style="margin: 8px 0 0; font-size: 15px">Sudah ditangani hari ini</h2>
      <section v-if="done.length" class="card" style="overflow: hidden">
        <div v-for="r in done" :key="r.id" style="display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-bottom: 1px solid var(--border); font-size: 14px">
          <Icon :name="kindIcon[r.type]" :size="16" />
          <span style="flex: 1; min-width: 0">Meja {{ r.tableName }} · {{ kindLabel[r.type] }}<template v-if="r.total"> · <span class="num">{{ rp(r.total) }}</span></template><span v-if="r.reason" style="color: var(--danger)"> · {{ r.reason }}</span></span>
          <span class="num" style="font-size: 12px; color: var(--muted)">{{ r.status === 'DONE' ? 'Diterima' : 'Ditolak' }} {{ r.handledByName }} {{ r.handledAt ? clock(r.handledAt) : '' }}</span>
        </div>
      </section>
    </template>

    <template v-else>
      <section v-if="cfg" class="card no-print" style="padding: 18px 20px; display: flex; flex-direction: column; gap: 12px">
        <h2 style="margin: 0; font-size: 16px">Pengaturan</h2>
        <div class="row-set"><span><b>Aktifkan pesan dari meja</b><small>Matikan sementara bila dapur kewalahan</small></span><Toggle v-model="cfg.enabled" label="Aktifkan pesan dari meja" :disabled="!s.isOwner" @update:model-value="saveCfg" /></div>
        <div class="row-set"><span><b>Pesanan langsung ke dapur</b><small>Mati = kasir/pelayan menerima dulu (disarankan, mencegah pesanan iseng)</small></span><Toggle :model-value="cfg.mode === 'auto'" label="Pesanan langsung ke dapur" :disabled="!s.isOwner" @update:model-value="(v: boolean) => { cfg!.mode = v ? 'auto' : 'confirm'; saveCfg(); }" /></div>
        <div class="row-set"><span><b>Tombol panggil pelayan</b><small>Panggil pelayan, minta bill, bayar tunai di meja</small></span><Toggle v-model="cfg.allowCall" label="Tombol panggil pelayan" :disabled="!s.isOwner" @update:model-value="saveCfg" /></div>
        <div class="row-set"><span><b>Unggah bukti bayar</b><small>Pelanggan bayar QRIS/transfer lalu kirim foto bukti; kasir mengecek lalu melunasi</small></span><Toggle v-model="cfg.allowProof" label="Unggah bukti bayar" :disabled="!s.isOwner" @update:model-value="saveCfg" /></div>
        <label class="field">Sapaan di halaman menu<input v-model="cfg.welcome" class="input" maxlength="200" :disabled="!s.isOwner" @change="saveCfg" /></label>
        <label v-if="hostChoices(addresses).length > 1" class="field">Alamat di QR<select v-model="host" class="input" style="max-width: 280px" @change="drawQrs"><option v-for="h in hostChoices(addresses)" :key="h" :value="h">{{ h }}</option></select></label>
        <p style="margin: 0; font-size: 13px; color: var(--muted)">QR berisi alamat komputer kasir di Wi-Fi outlet, jadi pelanggan harus tersambung ke Wi-Fi yang sama. Setelah aplikasi dipasang di hosting, QR otomatis memakai alamat internet.</p>
      </section>
      <div class="no-print" style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
        <h2 style="margin: 0; font-size: 16px">QR per meja</h2>
        <button class="btn" @click="printQrs"><Icon name="printer" :size="16" />Cetak semua QR</button>
      </div>
      <section class="qr-grid">
        <article v-for="t in tables" :key="t.id" class="card qr-card">
          <b style="font-size: 22px">Meja {{ t.name }}</b>
          <span v-if="t.area" style="font-size: 13px; color: var(--muted)">{{ t.area }}</span>
          <img v-if="qrs[t.id]" :src="qrs[t.id]" :alt="'QR meja ' + t.name" />
          <span style="font-size: 13px; font-weight: 600">Pindai untuk lihat menu & pesan</span>
          <div class="no-print" style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: center">
            <a class="btn" style="min-height: 36px; font-size: 13px" :href="urlOf(t)" target="_blank" rel="noopener">Buka</a>
            <button class="btn" style="min-height: 36px; font-size: 13px" @click="rotate(t)"><Icon name="refresh" :size="14" />Ganti QR</button>
          </div>
          <span v-if="!t.active" class="no-print" style="font-size: 12px; color: var(--warn)">Meja nonaktif: QR tidak bisa dipakai</span>
        </article>
      </section>
      <p v-if="!tables.length" class="card" style="margin: 0; padding: 24px; text-align: center; color: var(--muted)">Belum ada meja. Tambahkan meja di menu Meja dulu.</p>
    </template>
  </div>

  <Sheet v-if="rejecting" :title="'Tolak permintaan meja ' + rejecting.tableName" :width="420" :z="70" @close="rejecting = null">
    <form id="rj" style="display: flex; flex-direction: column; gap: 10px" @submit.prevent="reject">
      <div style="display: flex; gap: 6px; flex-wrap: wrap">
        <button v-for="x in ['Menu sedang habis', 'Pesanan dobel', 'Nominal tidak sesuai', 'Bukti tidak jelas']" :key="x" type="button" class="btn" style="min-height: 36px; font-size: 13px" @click="reason = x">{{ x }}</button>
      </div>
      <label class="field">Alasan (tampil di HP pelanggan)<input v-model="reason" class="input" required minlength="3" maxlength="255" /></label>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px"><button class="btn" style="flex: 1" @click="rejecting = null">Batal</button><button class="btn btn-primary" form="rj" style="flex: 2" :disabled="!!busy">Tolak</button></div>
    </template>
  </Sheet>

  <Sheet v-if="proof" :title="'Bukti bayar meja ' + proof.tableName" :subtitle="(proof.method === 'TRANSFER' ? 'Transfer ' : 'QRIS ') + rp(proof.total ?? 0)" :width="520" :z="66" @close="proof = null">
    <div style="display: flex; flex-direction: column; gap: 12px">
      <a :href="proof.imageUrl ?? ''" target="_blank" rel="noopener"><img :src="proof.imageUrl ?? ''" alt="Foto bukti bayar" style="width: 100%; max-height: 55vh; object-fit: contain; border-radius: 12px; background: var(--surface-2)" /></a>
      <p style="margin: 0; font-size: 14px">Cocokkan dengan notifikasi dana masuk di aplikasi bank/QRIS: <b>nominal</b>, <b>waktu</b>, dan <b>penerima</b>. Foto bisa saja palsu, jadi pastikan dana benar-benar masuk.</p>
      <label class="field">No. referensi dari notifikasi bank (opsional)<input v-model="proofRef" class="input num" maxlength="60" placeholder="Mis. 4 digit terakhir no. transaksi" /></label>
      <div style="display: flex; gap: 8px">
        <button class="btn" style="flex: 1" @click="rejecting = proof">Tolak</button>
        <button class="btn btn-primary" style="flex: 2" :disabled="busy === proof.id" @click="accept(proof, { ref: proofRef || undefined })"><Icon name="check" :size="16" />Dana masuk, lunasi tagihan</button>
      </div>
    </div>
  </Sheet>
</template>

<style scoped>
.tv { min-height: 40px; padding: 0 14px; border-radius: 9px; border: 0; background: transparent; color: var(--muted); font-weight: 700; font-size: 14px; display: inline-flex; align-items: center; gap: 6px; }
.tv.on { background: var(--surface); color: var(--text); box-shadow: var(--shadow); }
.badge { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--danger); color: #fff; font-size: 11px; display: grid; place-items: center; }
.req { padding: 14px; display: flex; flex-direction: column; gap: 10px; border-left: 5px solid var(--accent); }
.req.k-CALL { border-left-color: var(--warn); }
.req.k-PAYMENT { border-left-color: var(--success); }
.kind { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--surface-2); flex: none; }
.proof-thumb { border: 0; padding: 0; background: var(--surface-2); border-radius: 12px; overflow: hidden; height: 160px; cursor: zoom-in; }
.proof-thumb img { width: 100%; height: 100%; object-fit: cover; }
.row-set { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-top: 8px; border-top: 1px solid var(--border); }
.row-set span { display: flex; flex-direction: column; gap: 2px; font-size: 14px; }
.row-set small { font-size: 12px; color: var(--muted); }
.qr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.qr-card { padding: 16px; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; }
.qr-card img { width: 180px; height: 180px; background: #fff; border-radius: 10px; padding: 6px; }
@media print {
  .no-print { display: none !important; }
  .qr-grid { grid-template-columns: repeat(3, 1fr); }
  .qr-card { break-inside: avoid; box-shadow: none; border: 1px dashed #999; }
}
</style>
