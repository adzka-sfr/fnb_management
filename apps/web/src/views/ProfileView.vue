<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api } from '../lib/api';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

const s = useSession();
const toast = useToast();
const f = ref<{ name: string; email: string; idleMinutes: number } | null>(null);
const saving = ref(false);
const pw = ref({ current: '', next: '', again: '' });
const pwBusy = ref(false);
const IDLE = [0, 5, 10, 15, 30, 60, 120];

onMounted(async () => {
  try {
    f.value = await api('/settings/profile');
  } catch (e) {
    toast.err((e as Error).message);
  }
});
async function save() {
  saving.value = true;
  try {
    f.value = await api('/settings/profile', { method: 'PUT', body: { name: f.value!.name, idleMinutes: Number(f.value!.idleMinutes) } });
    await s.loadMe();
    toast.ok('Profil disimpan');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}
async function changePw() {
  if (pw.value.next !== pw.value.again) return toast.err('Kata sandi baru dan ulangannya tidak sama');
  pwBusy.value = true;
  try {
    await api('/settings/profile/password', { method: 'PUT', body: { current: pw.value.current, next: pw.value.next } });
    pw.value = { current: '', next: '', again: '' };
    toast.ok('Kata sandi diganti');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    pwBusy.value = false;
  }
}
const idleLabel = (m: number) => (m === 0 ? 'Mati' : m < 60 ? `${m} menit` : `${m / 60} jam`);
</script>

<template>
  <div class="page" style="max-width: 720px">
    <div>
      <h1 class="page-title">Profil & keamanan</h1>
      <p class="page-sub">Data akun pemilik, kata sandi, dan keluar otomatis saat perangkat tidak dipakai.</p>
    </div>
    <form v-if="f" class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 14px" @submit.prevent="save">
      <label class="field">Nama<input v-model="f.name" class="input" required maxlength="120" /></label>
      <label class="field">Email masuk<input :value="f.email" class="input" disabled /></label>
      <div class="field">
        Keluar otomatis jika tidak ada aktivitas
        <div role="radiogroup" aria-label="Keluar otomatis" style="display: flex; flex-wrap: wrap; gap: 8px">
          <button v-for="m in IDLE" :key="m" type="button" role="radio" :aria-checked="f.idleMinutes === m" class="press" :style="{ minHeight: '44px', padding: '0 14px', borderRadius: '12px', border: '2px solid ' + (f.idleMinutes === m ? 'var(--accent)' : 'var(--border)'), background: f.idleMinutes === m ? 'var(--accent-soft)' : 'var(--surface)', fontWeight: 600, fontSize: '14px' }" @click="f.idleMinutes = m">{{ idleLabel(m) }}</button>
        </div>
        <span style="font-weight: 400; font-size: 13px; color: var(--muted)">Berlaku untuk pemilik dan kasir di semua perangkat outlet. Akun dapur tidak ikut keluar otomatis karena layarnya memang dibiarkan menyala. 30 detik sebelum keluar muncul peringatan.</span>
      </div>
      <div style="display: flex; justify-content: flex-end"><button class="btn btn-primary" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button></div>
    </form>

    <form class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 14px" @submit.prevent="changePw">
      <h2 style="margin: 0; font-size: 16px; font-weight: 700">Ganti kata sandi</h2>
      <label class="field">Kata sandi sekarang<input v-model="pw.current" class="input" type="password" autocomplete="current-password" required /></label>
      <label class="field">Kata sandi baru (min. 8 karakter)<input v-model="pw.next" class="input" type="password" autocomplete="new-password" minlength="8" required /></label>
      <label class="field">Ulangi kata sandi baru<input v-model="pw.again" class="input" type="password" autocomplete="new-password" minlength="8" required /></label>
      <div style="display: flex; justify-content: flex-end"><button class="btn" :disabled="pwBusy">{{ pwBusy ? 'Menyimpan…' : 'Ganti kata sandi' }}</button></div>
    </form>
  </div>
</template>
