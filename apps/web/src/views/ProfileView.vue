<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api } from '../lib/api';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

const s = useSession();
const toast = useToast();
const f = ref<{ name: string; email: string } | null>(null);
const saving = ref(false);
const pw = ref({ current: '', next: '', again: '' });
const pwBusy = ref(false);
const show = ref(false);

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
    f.value = await api('/settings/profile', { method: 'PUT', body: { name: f.value!.name } });
    await s.loadMe();
    toast.ok('Profil disimpan');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}

// Cek langsung saat mengetik: panjang minimal dan kecocokan ulangan sandi.
const longEnough = computed(() => pw.value.next.length >= 8);
const matchState = computed<'empty' | 'match' | 'nomatch' | 'typing'>(() => {
  const { next, again } = pw.value;
  if (!again) return 'empty';
  if (next === again) return 'match';
  // masih mengetik dan sejauh ini cocok dengan awalan sandi baru
  return next.startsWith(again) ? 'typing' : 'nomatch';
});
const canChange = computed(() => !!pw.value.current && longEnough.value && matchState.value === 'match');

async function changePw() {
  if (!canChange.value) return;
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
</script>

<template>
  <div class="page" style="max-width: 720px">
    <div>
      <h1 class="page-title">Profil saya</h1>
      <p class="page-sub">Data akun pemilik dan kata sandi. Pengaturan keluar otomatis untuk kasir dan dapur ada di <RouterLink :to="{ name: 'security' }" style="color: var(--accent-text); font-weight: 600">Keamanan</RouterLink>.</p>
    </div>
    <form v-if="f" class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 14px" @submit.prevent="save">
      <label class="field">Nama<input v-model="f.name" class="input" required maxlength="120" /></label>
      <label class="field">Email masuk<input :value="f.email" class="input" disabled /></label>
      <div style="display: flex; justify-content: flex-end"><button class="btn btn-primary" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button></div>
    </form>

    <form class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 14px" @submit.prevent="changePw">
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
        <h2 style="margin: 0; font-size: 16px; font-weight: 700">Ganti kata sandi</h2>
        <label style="display: inline-flex; align-items: center; gap: 8px; font-size: 14px; color: var(--muted); min-height: 44px"><input v-model="show" type="checkbox" style="width: 18px; height: 18px" /> Tampilkan sandi</label>
      </div>
      <label class="field">Kata sandi sekarang<input v-model="pw.current" class="input" :type="show ? 'text' : 'password'" autocomplete="current-password" required /></label>
      <label class="field">
        Kata sandi baru
        <input v-model="pw.next" class="input" :type="show ? 'text' : 'password'" autocomplete="new-password" required aria-describedby="pw-len" />
        <span id="pw-len" :style="{ fontWeight: 600, fontSize: '13px', color: !pw.next ? 'var(--muted)' : longEnough ? 'var(--success)' : 'var(--danger)' }">
          {{ !pw.next ? 'Minimal 8 karakter' : longEnough ? '✓ Panjang cukup' : `Kurang ${8 - pw.next.length} karakter lagi` }}
        </span>
      </label>
      <label class="field">
        Ulangi kata sandi baru
        <input
          v-model="pw.again"
          class="input"
          :type="show ? 'text' : 'password'"
          autocomplete="new-password"
          required
          aria-describedby="pw-match"
          :style="{ borderColor: matchState === 'match' ? 'var(--success)' : matchState === 'nomatch' ? 'var(--danger)' : undefined }"
        />
        <span id="pw-match" role="status" :style="{ fontWeight: 600, fontSize: '13px', color: matchState === 'match' ? 'var(--success)' : matchState === 'nomatch' ? 'var(--danger)' : 'var(--muted)' }">
          {{ matchState === 'match' ? '✓ Sandi cocok' : matchState === 'nomatch' ? '✕ Belum sama dengan sandi baru' : matchState === 'typing' ? 'Lanjutkan mengetik…' : 'Ketik ulang sandi baru' }}
        </span>
      </label>
      <div style="display: flex; justify-content: flex-end"><button class="btn btn-primary" :disabled="pwBusy || !canChange">{{ pwBusy ? 'Menyimpan…' : 'Ganti kata sandi' }}</button></div>
    </form>
  </div>
</template>
