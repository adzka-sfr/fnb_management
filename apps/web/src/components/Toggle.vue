<script setup lang="ts">
defineProps<{ modelValue: boolean; label: string; disabled?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [boolean] }>();
</script>
<template>
  <button
    type="button"
    role="switch"
    :aria-checked="modelValue"
    :aria-label="label"
    :disabled="disabled"
    :style="{ width: '52px', height: '44px', border: 0, background: 'transparent', display: 'grid', placeItems: 'center', opacity: disabled ? 0.4 : 1, flex: 'none' }"
    @click="emit('update:modelValue', !modelValue)"
  >
    <span :style="{ position: 'relative', width: '42px', height: '24px', borderRadius: '999px', background: modelValue ? 'var(--accent)' : 'color-mix(in srgb, var(--muted) 45%, var(--surface))' }">
      <span :style="{ position: 'absolute', top: '3px', left: modelValue ? '21px' : '3px', width: '18px', height: '18px', borderRadius: '999px', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.3)', transition: 'left .15s' }" />
    </span>
  </button>
</template>
