<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import Icon from './Icon.vue';
/** Dialog di tengah layar (laptop/tablet) yang menjadi bottom sheet di HP. */
const props = withDefaults(defineProps<{ title: string; subtitle?: string; width?: number; z?: number }>(), { width: 480, z: 60 });
const emit = defineEmits<{ close: [] }>();
const onKey = (e: KeyboardEvent) => e.key === 'Escape' && emit('close');
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
</script>
<template>
  <Teleport to="body">
    <div class="sheet-wrap" :style="{ zIndex: props.z }" @click.self="emit('close')">
      <div class="sheet" role="dialog" aria-modal="true" :aria-label="title" :style="{ maxWidth: width + 'px' }">
        <div style="padding: 18px 20px 12px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 1px solid var(--border)">
          <div style="min-width: 0">
            <h2 style="margin: 0; font-size: 19px; font-weight: 700">{{ title }}</h2>
            <div v-if="subtitle" class="num" style="font-size: 14px; color: var(--muted)">{{ subtitle }}</div>
          </div>
          <button class="icon-btn" aria-label="Tutup" @click="emit('close')"><Icon name="close" /></button>
        </div>
        <div style="flex: 1; overflow-y: auto; padding: 16px 20px">
          <slot />
        </div>
        <div v-if="$slots.footer" style="padding: 14px 20px 18px; border-top: 1px solid var(--border)">
          <slot name="footer" />
        </div>
      </div>
    </div>
  </Teleport>
</template>
