<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import Sheet from './Sheet.vue';

/** Potong foto menjadi persegi: geser untuk mengatur posisi, slider untuk memperbesar. Hasil 800x800 px. */
const props = defineProps<{ file: File }>();
const emit = defineEmits<{ close: []; done: [File, string] }>();

const VIEW = 280; // ukuran kotak potong di layar
const OUT = 800; // ukuran hasil
const url = URL.createObjectURL(props.file);
const img = new Image();
const nat = ref({ w: 0, h: 0 });
const zoom = ref(1); // 1 = sisi terpendek pas dengan kotak
const pos = ref({ x: 0, y: 0 }); // geser (px layar) dari tengah
const busy = ref(false);

onMounted(() => {
  img.onload = () => (nat.value = { w: img.naturalWidth, h: img.naturalHeight });
  img.src = url;
});
onBeforeUnmount(() => URL.revokeObjectURL(url));

const base = computed(() => (nat.value.w && nat.value.h ? VIEW / Math.min(nat.value.w, nat.value.h) : 1));
const scale = computed(() => base.value * zoom.value);
const size = computed(() => ({ w: nat.value.w * scale.value, h: nat.value.h * scale.value }));
function clamp(p: { x: number; y: number }) {
  const mx = Math.max(0, (size.value.w - VIEW) / 2);
  const my = Math.max(0, (size.value.h - VIEW) / 2);
  return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
}
const imgStyle = computed(() => ({
  position: 'absolute' as const,
  width: size.value.w + 'px',
  height: size.value.h + 'px',
  left: VIEW / 2 - size.value.w / 2 + pos.value.x + 'px',
  top: VIEW / 2 - size.value.h / 2 + pos.value.y + 'px',
  maxWidth: 'none',
  userSelect: 'none' as const,
  pointerEvents: 'none' as const,
}));

let drag: { x: number; y: number; px: number; py: number } | null = null;
function down(e: PointerEvent) {
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, px: pos.value.x, py: pos.value.y };
}
function move(e: PointerEvent) {
  if (!drag) return;
  pos.value = clamp({ x: drag.px + e.clientX - drag.x, y: drag.py + e.clientY - drag.y });
}
const up = () => (drag = null);
function onZoom(e: Event) {
  zoom.value = Number((e.target as HTMLInputElement).value);
  pos.value = clamp(pos.value);
}
function onWheel(e: WheelEvent) {
  zoom.value = Math.min(3, Math.max(1, zoom.value - e.deltaY * 0.002));
  pos.value = clamp(pos.value);
}

async function done() {
  busy.value = true;
  const c = document.createElement('canvas');
  c.width = OUT;
  c.height = OUT;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, OUT, OUT);
  // titik kiri atas kotak potong dalam koordinat gambar asli
  const sx = (size.value.w / 2 - VIEW / 2 - pos.value.x) / scale.value;
  const sy = (size.value.h / 2 - VIEW / 2 - pos.value.y) / scale.value;
  const side = VIEW / scale.value;
  ctx.drawImage(img, sx, sy, side, side, 0, 0, OUT, OUT);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88));
  busy.value = false;
  if (!blob) return;
  const name = props.file.name.replace(/\.[^.]+$/, '') + '.jpg';
  emit('done', new File([blob], name, { type: 'image/jpeg' }), URL.createObjectURL(blob));
}
</script>

<template>
  <Sheet title="Atur foto (persegi)" subtitle="Geser foto untuk mengatur posisi, perbesar dengan slider" :width="400" :z="70" @close="emit('close')">
    <div style="display: flex; flex-direction: column; align-items: center; gap: 16px">
      <div
        role="img"
        aria-label="Area potong foto"
        :style="{ position: 'relative', width: VIEW + 'px', height: VIEW + 'px', overflow: 'hidden', borderRadius: '14px', background: 'var(--surface-2)', cursor: 'grab', touchAction: 'none' }"
        @pointerdown="down"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
        @wheel.prevent="onWheel"
      >
        <img v-if="nat.w" :src="url" alt="" :style="imgStyle" draggable="false" />
        <span style="position: absolute; inset: 0; border: 2px solid rgba(255, 255, 255, 0.9); border-radius: 14px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.2); pointer-events: none" />
      </div>
      <label class="field" style="width: 100%">
        Perbesar
        <input type="range" min="1" max="3" step="0.01" :value="zoom" style="width: 100%; accent-color: var(--accent)" @input="onZoom" />
      </label>
    </div>
    <template #footer>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <button class="btn" @click="emit('close')">Batal</button>
        <button class="btn btn-primary" :disabled="busy || !nat.w" @click="done">Pakai foto ini</button>
      </div>
    </template>
  </Sheet>
</template>
