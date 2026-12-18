<script setup lang="ts">
import { computed } from 'vue';
import { ICONS } from '../lib/icons';
const props = withDefaults(defineProps<{ name: string; size?: number; stroke?: number }>(), { size: 20, stroke: 2 });
const d = computed(() => ICONS[props.name] ?? ICONS.all);
</script>
<template>
  <svg aria-hidden="true" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="stroke" stroke-linecap="round" stroke-linejoin="round" style="flex: none"><path :d="d" /></svg>
</template>
