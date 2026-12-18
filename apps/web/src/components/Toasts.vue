<script setup lang="ts">
import { useToast } from '../stores/toast';
const toast = useToast();
</script>
<template>
  <div aria-live="polite" style="position: fixed; top: 16px; left: 50%; transform: translateX(-50%); z-index: 100; display: flex; flex-direction: column; gap: 8px; width: min(420px, calc(100% - 32px)); pointer-events: none">
    <div
      v-for="t in toast.items"
      :key="t.id"
      :style="{ padding: '12px 16px', borderRadius: '14px', fontWeight: 600, fontSize: '14px', boxShadow: '0 8px 24px rgba(0,0,0,.18)', background: t.kind === 'err' ? 'var(--danger)' : 'var(--text)', color: t.kind === 'err' ? '#fff' : 'var(--bg)' }"
    >
      {{ t.text }}
    </div>
  </div>
</template>
