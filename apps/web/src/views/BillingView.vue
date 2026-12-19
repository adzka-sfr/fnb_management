<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Toggle from '../components/Toggle.vue';
import { api } from '../lib/api';
import { calcTotals, rp } from '../lib/format';
import type { PayMethod } from '../lib/types';
import { PAY_ICON, PAY_ORDER, usePosConfig } from '../stores/posConfig';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

interface Billing {
  taxRate: number; serviceRate: number; roundTo: number; roundMode: 'nearest' | 'down' | 'up'; requireShift: boolean;
  methods: Record<PayMethod, boolean>; transferInfo: string; qrisImage: string | null; requireRef: boolean;
}
const LABEL: Record<PayMethod, { label: string; hint: string }> = {
  CASH: { label: 'Tunai', hint: 'Selalu aktif' },
  QRIS: { label: 'QRIS', hint: 'QRIS statis: pelanggan memindai kode outlet, kasir mengonfirmasi dana masuk' },
  DEBIT: { label: 'Kartu debit', hint: 'Lewat mesin EDC bank' },
  CREDIT: { label: 'Kartu kredit', hint: 'Lewat mesin EDC bank' },
  TRANSFER: { label: 'Transfer bank', hint: 'Rekening tampil di layar bayar' },
  OTHER: { label: 'Lainnya', hint: 'Mis. voucher fisik, e-wallet lewat HP pemilik' },
};
const s = useSession();
const toast = useToast();
const pos = usePosConfig();
const f = ref<Billing | null>(null);
const saving = ref(false);
const uploading = ref(false);
onMounted(async () => {
  try {
    f.value = await api<Billing>('/settings/billing');
  } catch (e) {
    toast.err((e as Error).message);
  }
});

// contoh perhitungan: 2 menu Rp 25.000 + Rp 18.000
const sample = computed(() => (f.value ? calcTotals([{ unit: 25000, qty: 2 }, { unit: 18000, qty: 1 }], { taxRate: Number(f.value.taxRate) || 0, serviceRate: Number(f.value.serviceRate) || 0, roundTo: f.value.roundTo, roundMode: f.value.roundMode }) : null));

async function save() {
  if (!f.value) return;
  saving.value = true;
  try {
    const b = f.value;
    f.value = await api<Billing>('/settings/billing', {
      method: 'PUT',
      body: { taxRate: Number(b.taxRate), serviceRate: Number(b.serviceRate), roundTo: b.roundTo, roundMode: b.roundMode, requireShift: b.requireShift, methods: b.methods, transferInfo: b.transferInfo, requireRef: b.requireRef },
    });
    await Promise.all([s.loadMe(), pos.load()]);
    toast.ok('Pengaturan pajak & pembayaran disimpan');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}
async function upload(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  uploading.value = true;
  try {
    const form = new FormData();
    form.append('file', file);
    const r = await api<Billing>('/settings/billing/qris', { form });
    f.value!.qrisImage = r.qrisImage;
    f.value!.methods.QRIS = true;
    pos.load();
    toast.ok('Gambar QRIS disimpan');
  } catch (err) {
    toast.err((err as Error).message);
  } finally {
    uploading.value = false;
    (e.target as HTMLInputElement).value = '';
  }
}
async function removeQris() {
  try {
    const r = await api<Billing>('/settings/billing/qris', { method: 'DELETE' });
    f.value!.qrisImage = r.qrisImage;
    pos.load();
  } catch (err) {
    toast.err((err as Error).message);
  }
}
</script>

<template>
  <div class="page" style="max-width: 1000px">
    <div>
      <h1 class="page-title">Pajak, service & bayar</h1>
      <p class="page-sub">Pajak restoran (PBJT/PB1), service charge, pembulatan total, kewajiban buka kas, dan metode bayar yang diterima outlet.</p>
    </div>
    <form v-if="f" class="sum-cols" @submit.prevent="save">
      <div style="display: flex; flex-direction: column; gap: 16px">
        <section class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 14px">
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Pajak & service</h2>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px">
            <label class="field">Pajak resto / PB1 (%)<input v-model.number="f.taxRate" class="input num" type="number" min="0" max="100" required /></label>
            <label class="field">Service charge (%)<input v-model.number="f.serviceRate" class="input num" type="number" min="0" max="100" required /></label>
          </div>
          <p style="margin: 0; font-size: 13px; color: var(--muted)">Urutan hitung: subtotal dikurangi diskon, ditambah service, lalu pajak dihitung dari (subtotal − diskon + service). Isi 0 bila tidak dipungut. Berlaku untuk transaksi baru.</p>
        </section>

        <section class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 14px">
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Pembulatan total</h2>
          <div role="radiogroup" aria-label="Bulatkan ke" style="display: flex; gap: 6px; flex-wrap: wrap">
            <button v-for="v in [0, 100, 500, 1000]" :key="v" type="button" role="radio" :aria-checked="f.roundTo === v" class="press num" :style="{ minHeight: '40px', padding: '0 14px', borderRadius: '999px', border: '1.5px solid ' + (f.roundTo === v ? 'var(--accent)' : 'var(--border)'), background: f.roundTo === v ? 'var(--accent-soft)' : 'var(--surface)', fontWeight: 700, fontSize: '13px' }" @click="f.roundTo = v">{{ v ? 'Rp ' + v.toLocaleString('id-ID') : 'Tanpa pembulatan' }}</button>
          </div>
          <div v-if="f.roundTo" role="radiogroup" aria-label="Arah pembulatan" style="display: flex; gap: 6px; flex-wrap: wrap">
            <button v-for="m in (['nearest', 'down', 'up'] as const)" :key="m" type="button" role="radio" :aria-checked="f.roundMode === m" class="press" :style="{ minHeight: '40px', padding: '0 14px', borderRadius: '999px', border: '1.5px solid ' + (f.roundMode === m ? 'var(--accent)' : 'var(--border)'), background: f.roundMode === m ? 'var(--accent-soft)' : 'var(--surface)', fontWeight: 600, fontSize: '13px' }" @click="f.roundMode = m">{{ m === 'nearest' ? 'Terdekat' : m === 'down' ? 'Selalu ke bawah' : 'Selalu ke atas' }}</button>
          </div>
        </section>

        <section class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 12px">
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Metode bayar</h2>
          <div v-for="m in PAY_ORDER" :key="m" style="display: flex; align-items: center; gap: 12px; padding: 6px 0; border-top: 1px solid var(--border)">
            <span style="width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--surface-2)"><Icon :name="PAY_ICON[m]" :size="18" /></span>
            <div style="flex: 1; min-width: 0">
              <div style="font-weight: 700; font-size: 14px">{{ LABEL[m].label }}</div>
              <div style="font-size: 12px; color: var(--muted)">{{ LABEL[m].hint }}</div>
            </div>
            <Toggle v-model="f.methods[m]" :disabled="m === 'CASH'" :label="'Terima ' + LABEL[m].label" />
          </div>
          <div v-if="f.methods.QRIS" style="display: flex; gap: 14px; align-items: center; flex-wrap: wrap; padding: 12px; border-radius: 12px; background: var(--surface-2)">
            <img v-if="f.qrisImage" :src="f.qrisImage" alt="QRIS outlet" style="width: 120px; height: 120px; object-fit: contain; background: #fff; border-radius: 10px" />
            <div style="flex: 1; min-width: 200px; display: flex; flex-direction: column; gap: 8px">
              <b style="font-size: 14px">Gambar QRIS statis</b>
              <span style="font-size: 13px; color: var(--muted)">Unggah foto/tangkapan layar QRIS dari bank atau penyedia (JPG/PNG, maks. 2 MB). Tampil besar di layar bayar supaya pelanggan bisa memindai.</span>
              <div style="display: flex; gap: 8px; flex-wrap: wrap">
                <label class="btn press" style="cursor: pointer"><Icon name="image" :size="18" />{{ uploading ? 'Mengunggah…' : f.qrisImage ? 'Ganti gambar' : 'Unggah gambar' }}<input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" @change="upload" /></label>
                <button v-if="f.qrisImage" type="button" class="btn" @click="removeQris">Hapus</button>
              </div>
            </div>
          </div>
          <label v-if="f.methods.TRANSFER" class="field">Info rekening transfer<textarea v-model="f.transferInfo" class="input" rows="2" maxlength="200" placeholder="BCA 1234567890 a.n. Kopi Senja" style="min-height: 64px; padding-top: 10px" /></label>
          <label style="display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 14px; font-weight: 600">Wajib isi no. referensi untuk kartu & transfer<Toggle v-model="f.requireRef" label="Wajib isi no. referensi" /></label>
        </section>

        <section class="card" style="padding: 20px; display: flex; align-items: center; gap: 12px">
          <div style="flex: 1">
            <div style="font-weight: 700">Wajib buka kas sebelum menerima pembayaran</div>
            <div style="font-size: 13px; color: var(--muted)">Kasir harus mengisi modal awal di menu Kas & shift dulu. Disarankan aktif supaya setiap rupiah tercatat per shift.</div>
          </div>
          <Toggle v-model="f.requireShift" label="Wajib buka kas" />
        </section>
      </div>

      <aside style="display: flex; flex-direction: column; gap: 16px; position: sticky; top: 16px">
        <section v-if="sample" class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 6px">
          <h2 style="margin: 0 0 6px; font-size: 16px; font-weight: 700">Contoh di struk</h2>
          <div class="num" style="font-size: 13px; color: var(--muted)">2× Rp 25.000 + 1× Rp 18.000</div>
          <div class="num row"><span>Subtotal</span><span>{{ rp(sample.subtotal) }}</span></div>
          <div v-if="sample.service" class="num row"><span>Service {{ f.serviceRate }}%</span><span>{{ rp(sample.service) }}</span></div>
          <div v-if="sample.tax" class="num row"><span>Pajak {{ f.taxRate }}%</span><span>{{ rp(sample.tax) }}</span></div>
          <div v-if="sample.rounding" class="num row"><span>Pembulatan</span><span>{{ sample.rounding > 0 ? '' : '− ' }}{{ rp(Math.abs(sample.rounding)) }}</span></div>
          <div class="num row" style="font-weight: 800; font-size: 18px; border-top: 1px dashed var(--border); padding-top: 6px"><span>Total</span><span>{{ rp(sample.total) }}</span></div>
        </section>
        <button class="btn btn-primary press" style="min-height: 52px; border-radius: 14px" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button>
      </aside>
    </form>
  </div>
</template>

<style scoped>
.row { display: flex; justify-content: space-between; font-size: 14px; }
</style>
