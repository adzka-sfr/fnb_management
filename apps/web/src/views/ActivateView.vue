<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, tokens } from '../lib/api';
import { useSession } from '../stores/session';

/** Halaman link aktivasi: mendaftarkan perangkat ini ke outlet. Link hanya bisa dipakai sekali. */
const route = useRoute();
const router = useRouter();
const session = useSession();
const code = String(route.params.code ?? '');
const info = ref<{ deviceName: string; outlet: { name: string; address: string | null } } | null>(null);
const msg = ref('');
const busy = ref(false);
const done = ref(false);

onMounted(async () => {
  try {
    info.value = await api('/auth/activate/' + encodeURIComponent(code), { auth: false });
  } catch (e) {
    msg.value = (e as Error).message;
  }
});

async function activate() {
  busy.value = true;
  msg.value = '';
  try {
    const r = await api<{ deviceToken: string }>('/auth/activate/' + encodeURIComponent(code), { body: {}, auth: false });
    session.logout();
    tokens.device = r.deviceToken;
    done.value = true;
    setTimeout(() => router.replace({ name: 'login' }), 1200);
  } catch (e) {
    msg.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main style="min-height: 100vh; display: grid; place-items: center; padding: 24px">
    <div class="card" style="width: 100%; max-width: 440px; padding: 24px; display: flex; flex-direction: column; gap: 16px">
      <h1 style="margin: 0; font-size: 22px; font-weight: 800">Aktifkan perangkat</h1>
      <template v-if="info && !done">
        <p style="margin: 0; color: var(--muted)">Perangkat ini akan didaftarkan sebagai <b style="color: var(--text)">{{ info.deviceName }}</b> di outlet <b style="color: var(--text)">{{ info.outlet.name }}</b>.</p>
        <p style="margin: 0; font-size: 13px; color: var(--muted)">Link ini hanya bisa dipakai satu kali. Setelah aktif, perangkat lain tidak bisa memakai link yang sama.</p>
        <button class="btn btn-primary" style="min-height: 52px" :disabled="busy" @click="activate">{{ busy ? 'Mengaktifkan…' : 'Aktifkan perangkat ini' }}</button>
      </template>
      <p v-if="done" role="status" style="margin: 0; font-weight: 600; color: var(--success)">Perangkat aktif. Membuka layar masuk…</p>
      <p v-if="msg" role="alert" style="margin: 0; font-weight: 600; color: var(--danger)">{{ msg }}</p>
      <p v-if="!info && !msg" style="margin: 0; color: var(--muted)">Memeriksa link…</p>
      <RouterLink v-if="msg" to="/login" class="btn">Ke layar masuk</RouterLink>
    </div>
  </main>
</template>
