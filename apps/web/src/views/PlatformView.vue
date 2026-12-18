<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useSession } from '../stores/session';
const s = useSession();
const router = useRouter();
function out() {
  s.logout();
  router.replace({ name: 'login' });
}
</script>
<template>
  <main class="page" style="max-width: 640px; padding-top: 64px">
    <h1 class="page-title">Panel penyedia platform</h1>
    <p class="page-sub">Masuk sebagai {{ s.me?.user.name }}. Panel untuk mengelola usaha, outlet, paket, dan fitur per outlet akan dibangun di tahap berikutnya. Fondasinya (tabel paket, fitur, dan pengecualian per outlet) sudah siap di database.</p>
    <div><button class="btn" @click="out">Keluar</button></div>
  </main>
</template>
