<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api } from '../lib/api';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

interface Outlet { id: string; code: string; name: string; address: string | null; phone: string | null; taxRate: number }
const s = useSession();
const toast = useToast();
const f = ref<Outlet | null>(null);
const saving = ref(false);
onMounted(async () => {
  try {
    f.value = await api<Outlet>('/settings/outlet');
  } catch (e) {
    toast.err((e as Error).message);
  }
});
async function save() {
  saving.value = true;
  try {
    const o = f.value!;
    f.value = await api<Outlet>('/settings/outlet', { method: 'PUT', body: { name: o.name, address: o.address ?? '', phone: o.phone ?? '', taxRate: Number(o.taxRate) } });
    await s.loadMe();
    toast.ok('Info outlet disimpan');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page" style="max-width: 720px">
    <div>
      <h1 class="page-title">Info outlet</h1>
      <p class="page-sub">Nama, alamat, telepon, dan pajak yang tampil di kasir dan struk.</p>
    </div>
    <form v-if="f" class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 14px" @submit.prevent="save">
      <label class="field">Nama outlet<input v-model="f.name" class="input" required maxlength="120" /></label>
      <label class="field">Alamat<input v-model="f.address" class="input" maxlength="255" /></label>
      <label class="field">Telepon<input v-model="f.phone" class="input" maxlength="30" inputmode="tel" /></label>
      <label class="field">Pajak resto (%)<input v-model.number="f.taxRate" class="input num" type="number" min="0" max="100" required style="max-width: 160px" /><span style="font-weight: 400; font-size: 13px; color: var(--muted)">Isi 0 jika outlet tidak memungut pajak. Berlaku untuk transaksi baru.</span></label>
      <p style="margin: 0; font-size: 13px; color: var(--muted)">Logo, pesan penutup, dan isi struk diatur di <RouterLink to="/pengaturan/struk" style="color: var(--accent-text); font-weight: 600">Desain struk</RouterLink>.</p>
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
        <span style="font-size: 13px; color: var(--muted)">Kode outlet: <b class="num">{{ f.code }}</b> (dipakai di nomor transaksi)</span>
        <button class="btn btn-primary" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button>
      </div>
    </form>
  </div>
</template>
