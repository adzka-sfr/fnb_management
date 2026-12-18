<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Receipt from '../components/Receipt.vue';
import Toggle from '../components/Toggle.vue';
import { api } from '../lib/api';
import { DEFAULT_RECEIPT } from '../lib/receipt';
import type { Order, ReceiptDesign } from '../lib/types';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

const s = useSession();
const toast = useToast();
const d = ref<ReceiptDesign | null>(null);
const outlet = ref<{ name: string; address: string | null; phone: string | null; code: string } | null>(null);
const saving = ref(false);
const dirty = ref(false);

onMounted(async () => {
  try {
    const [design, o] = await Promise.all([api<ReceiptDesign>('/settings/receipt'), api<{ name: string; address: string | null; phone: string | null; code: string }>('/settings/outlet')]);
    d.value = design;
    outlet.value = o;
  } catch (e) {
    toast.err((e as Error).message);
  }
});
function set<K extends keyof ReceiptDesign>(k: K, v: ReceiptDesign[K]) {
  d.value![k] = v;
  dirty.value = true;
}

const TOGGLES: [keyof ReceiptDesign, string, string][] = [
  ['showName', 'Nama outlet', 'Diatur di Info outlet'],
  ['showAddress', 'Alamat', ''],
  ['showPhone', 'Telepon', ''],
  ['showOrderNo', 'Nomor transaksi', ''],
  ['showDateTime', 'Tanggal dan jam', ''],
  ['showCashier', 'Nama kasir', ''],
  ['showOrderType', 'Dine-in / take away dan meja', ''],
  ['showModifiers', 'Opsi menu', 'Mis. Large, less sugar'],
  ['showNotes', 'Catatan item', ''],
  ['showPayment', 'Uang tunai dan kembalian', ''],
];

const sample = computed<Order>(() => {
  const now = new Date().toISOString();
  return {
    id: 'contoh', no: `${outlet.value?.code ?? 'KS'}-20261219-0042`, type: 'DINE_IN', tableNo: '7', status: 'PAID',
    subtotal: 97000, tax: 9700, taxRate: s.me?.outlet?.taxRate ?? 10, total: 106700, createdAt: now, paidAt: now, cancelledAt: null, cancelReason: null, kitchenDoneAt: null,
    cashier: 'Rina Putri', outlet: { name: outlet.value?.name ?? '', address: outlet.value?.address ?? null, phone: outlet.value?.phone ?? null, receiptFooter: null, code: outlet.value?.code ?? '' },
    payment: { method: 'CASH', received: 110000, change: 3300 }, itemCount: 4,
    items: [
      { id: '1', productId: '', name: 'Kopi Susu Gula Aren', qty: 2, basePrice: 25000, unitPrice: 31000, total: 62000, note: null, modifiers: [{ groupName: 'Ukuran', name: 'Large', price: 6000 }, { groupName: 'Gula', name: 'Less sugar', price: 0 }] },
      { id: '2', productId: '', name: 'Kentang Goreng', qty: 1, basePrice: 22000, unitPrice: 22000, total: 22000, note: 'Saus dipisah', modifiers: [] },
      { id: '3', productId: '', name: 'Teh Melati', qty: 1, basePrice: 13000, unitPrice: 13000, total: 13000, note: null, modifiers: [] },
    ],
  };
});

async function save() {
  saving.value = true;
  try {
    const { logoUrl: _l, ...body } = d.value!;
    d.value = await api<ReceiptDesign>('/settings/receipt', { method: 'PUT', body });
    await s.loadMe();
    dirty.value = false;
    toast.ok('Desain struk disimpan');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}
async function onLogo(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  if (f.size > 2 * 1024 * 1024) return toast.err('Ukuran logo maksimal 2 MB');
  const form = new FormData();
  form.append('file', f);
  try {
    const r = await api<ReceiptDesign>('/settings/receipt/logo', { form });
    d.value!.logoUrl = r.logoUrl;
    d.value!.showLogo = true;
    await s.loadMe();
    toast.ok('Logo diunggah');
  } catch (err) {
    toast.err((err as Error).message);
  }
}
async function removeLogo() {
  try {
    const r = await api<ReceiptDesign>('/settings/receipt/logo', { method: 'DELETE' });
    d.value!.logoUrl = r.logoUrl;
    d.value!.showLogo = false;
    await s.loadMe();
  } catch (err) {
    toast.err((err as Error).message);
  }
}
function reset() {
  if (!confirm('Kembalikan desain struk ke bawaan?')) return;
  d.value = { ...DEFAULT_RECEIPT, logoUrl: d.value!.logoUrl };
  dirty.value = true;
}
const seg = (on: boolean) => ({ minHeight: '42px', padding: '0 14px', borderRadius: '10px', border: '2px solid ' + (on ? 'var(--accent)' : 'var(--border)'), background: on ? 'var(--accent-soft)' : 'var(--surface)', fontWeight: 600, fontSize: '14px' });
</script>

<template>
  <div class="page">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Desain struk</h1>
        <p class="page-sub">Atur ukuran kertas, logo, teks, dan isi struk. Pratinjau di kanan berubah langsung.</p>
      </div>
      <div style="display: flex; gap: 8px">
        <button class="btn" @click="reset">Bawaan</button>
        <button class="btn btn-primary" :disabled="saving || !dirty" @click="save">{{ saving ? 'Menyimpan…' : dirty ? 'Simpan desain' : 'Tersimpan' }}</button>
      </div>
    </div>

    <div v-if="d" class="rd-cols">
      <div style="display: flex; flex-direction: column; gap: 16px; min-width: 0">
        <section class="card" style="padding: 18px; display: flex; flex-direction: column; gap: 14px">
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Kertas dan huruf</h2>
          <div class="field">Lebar kertas
            <div style="display: flex; gap: 8px; flex-wrap: wrap">
              <button type="button" :style="seg(d.paper === '58')" @click="set('paper', '58')">58 mm (printer kecil)</button>
              <button type="button" :style="seg(d.paper === '80')" @click="set('paper', '80')">80 mm</button>
            </div>
          </div>
          <div class="field">Jenis huruf
            <div style="display: flex; gap: 8px; flex-wrap: wrap">
              <button type="button" :style="seg(d.font === 'mono')" @click="set('font', 'mono')">Mesin kasir</button>
              <button type="button" :style="seg(d.font === 'sans')" @click="set('font', 'sans')">Sama dengan aplikasi</button>
            </div>
          </div>
          <div class="field">Ukuran huruf
            <div style="display: flex; gap: 8px; flex-wrap: wrap">
              <button v-for="[k, l] in ([['sm', 'Kecil'], ['md', 'Sedang'], ['lg', 'Besar']] as const)" :key="k" type="button" :style="seg(d.fontSize === k)" @click="set('fontSize', k)">{{ l }}</button>
            </div>
          </div>
          <div class="field">Posisi kepala dan penutup
            <div style="display: flex; gap: 8px; flex-wrap: wrap">
              <button type="button" :style="seg(d.align === 'center')" @click="set('align', 'center')">Tengah</button>
              <button type="button" :style="seg(d.align === 'left')" @click="set('align', 'left')">Kiri</button>
            </div>
          </div>
        </section>

        <section class="card" style="padding: 18px; display: flex; flex-direction: column; gap: 14px">
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Logo dan teks</h2>
          <div style="display: flex; gap: 14px; align-items: center; flex-wrap: wrap">
            <img v-if="d.logoUrl" :src="d.logoUrl" alt="Logo struk" style="width: 72px; height: 72px; object-fit: contain; border-radius: 12px; background: #fff; border: 1px solid var(--border)" />
            <span v-else style="width: 72px; height: 72px; border-radius: 12px; background: var(--surface-2); color: var(--muted); display: grid; place-items: center"><Icon name="image" :size="26" /></span>
            <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
              <label class="btn" style="cursor: pointer">{{ d.logoUrl ? 'Ganti logo' : 'Unggah logo' }}<input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" @change="onLogo" /></label>
              <button v-if="d.logoUrl" class="btn btn-danger" @click="removeLogo">Hapus</button>
              <span v-if="d.logoUrl" style="display: inline-flex; align-items: center; font-size: 14px; font-weight: 600">Tampilkan <Toggle :model-value="d.showLogo" label="Tampilkan logo" @update:model-value="(v) => set('showLogo', v)" /></span>
            </div>
          </div>
          <span style="font-size: 12px; color: var(--muted)">Logo dicetak hitam putih. Paling bagus gambar PNG berlatar putih/transparan.</span>
          <label class="field">Teks di bawah nama outlet<textarea :value="d.headerNote" class="input" rows="2" maxlength="200" placeholder="Contoh: IG @kopisenja · WiFi: senja123" style="padding: 10px 14px; resize: vertical" @input="set('headerNote', ($event.target as HTMLTextAreaElement).value)" /></label>
          <label class="field">Pesan penutup<textarea :value="d.footer" class="input" rows="2" maxlength="255" placeholder="Terima kasih, sampai jumpa lagi!" style="padding: 10px 14px; resize: vertical" @input="set('footer', ($event.target as HTMLTextAreaElement).value)" /></label>
        </section>

        <section class="card" style="padding: 8px 18px">
          <h2 style="margin: 10px 0 4px; font-size: 16px; font-weight: 700">Isi struk</h2>
          <div v-for="[k, label, hint] in TOGGLES" :key="k" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; border-top: 1px solid var(--border); padding: 4px 0">
            <span style="font-size: 14px; font-weight: 600">{{ label }}<span v-if="hint" style="display: block; font-size: 12px; font-weight: 400; color: var(--muted)">{{ hint }}</span></span>
            <Toggle :model-value="d[k] as boolean" :label="label" @update:model-value="(v) => set(k, v as never)" />
          </div>
        </section>
      </div>

      <aside class="rd-preview">
        <div style="font-size: 13px; font-weight: 700; color: var(--muted); margin-bottom: 8px">Pratinjau ({{ d.paper }} mm)</div>
        <Receipt :order="sample" :design="d" />
      </aside>
    </div>
  </div>
</template>

<style scoped>
.rd-cols { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 16px; align-items: start; }
.rd-preview { position: sticky; top: 85px; padding: 16px; border-radius: 18px; background: var(--surface-2); }
@media (max-width: 960px) {
  .rd-cols { grid-template-columns: 1fr; }
  .rd-preview { position: static; }
}
</style>
