<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useSession } from '../stores/session';
const route = useRoute();
const s = useSession();
const item = computed(() => s.leaves.find((l) => l.id === route.params.id));
</script>
<template>
  <div class="page" style="max-width: 800px">
    <h1 class="page-title">{{ item?.label ?? 'Segera hadir' }}</h1>
    <p class="page-sub">Fitur ini aktif di paket outlet, tetapi layarnya dibangun di tahap berikutnya.</p>
  </div>
</template>
