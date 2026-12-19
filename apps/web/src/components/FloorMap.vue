<script setup lang="ts">
import { computed, ref } from 'vue';
import type { DiningTable, FloorObject } from '../lib/types';

/**
 * Denah satu area. Mode lihat (kasir/pelayan): ketuk meja untuk memilih, warna = status meja.
 * Mode ubah (pemilik): geser meja/benda, tarik pojok kanan bawah untuk ubah ukuran.
 * Koordinat papan tetap 1200 x 800 satuan, lalu diskalakan ke lebar layar.
 */
const BOARD_W = 1200;
const BOARD_H = 800;
const GRID = 10;

const props = withDefaults(
  defineProps<{
    tables: DiningTable[];
    objects: FloorObject[];
    editable?: boolean;
    selected?: string | null; // 't:<id>' atau 'o:<index>'
    picked?: string; // nama meja yang sedang dipilih di keranjang
  }>(),
  { editable: false, selected: null, picked: '' },
);
const emit = defineEmits<{ 'update:selected': [string | null]; pick: [DiningTable]; changed: [] }>();

const svg = ref<SVGSVGElement>();
const snap = (v: number) => Math.round(v / GRID) * GRID;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function toBoard(e: PointerEvent) {
  const m = svg.value!.getScreenCTM()!.inverse();
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
  return { x: p.x, y: p.y };
}

type Box = { x: number; y: number; w: number; h: number; rotation: number };
const tableBox = (t: DiningTable): Box => ({ x: t.x ?? 0, y: t.y ?? 0, w: t.w ?? (t.shape === 'round' ? 100 : 120), h: t.h ?? (t.shape === 'round' ? 100 : 80), rotation: t.rotation ?? 0 });

// ===== Geser dan ubah ukuran =====
let drag: { kind: 'move' | 'resize'; target: Box & { [k: string]: unknown }; start: { x: number; y: number }; orig: Box } | null = null;

function ensureSize(t: DiningTable) {
  if (t.w == null || t.h == null) {
    const b = tableBox(t);
    t.w = b.w;
    t.h = b.h;
  }
}
function down(e: PointerEvent, key: string, target: DiningTable | FloorObject, kind: 'move' | 'resize' = 'move') {
  if (!props.editable) return;
  e.stopPropagation();
  e.preventDefault();
  emit('update:selected', key);
  if ('occupied' in target) ensureSize(target);
  const box = target as unknown as Box & { [k: string]: unknown };
  drag = { kind, target: box, start: toBoard(e), orig: { x: box.x ?? 0, y: box.y ?? 0, w: box.w, h: box.h, rotation: box.rotation ?? 0 } };
  (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
}
function move(e: PointerEvent) {
  if (!drag) return;
  const p = toBoard(e);
  const dx = p.x - drag.start.x;
  const dy = p.y - drag.start.y;
  const t = drag.target;
  if (drag.kind === 'move') {
    t.x = clamp(snap(drag.orig.x + dx), -drag.orig.w / 2, BOARD_W - drag.orig.w / 2);
    t.y = clamp(snap(drag.orig.y + dy), -drag.orig.h / 2, BOARD_H - drag.orig.h / 2);
  } else {
    // ubah ukuran di arah sumbu benda (memperhitungkan putaran), pusat tetap di tempat
    const r = (-drag.orig.rotation * Math.PI) / 180;
    const lx = dx * Math.cos(r) - dy * Math.sin(r);
    const ly = dx * Math.sin(r) + dy * Math.cos(r);
    const w = Math.max(GRID * 2, snap(drag.orig.w + lx * 2));
    const h = Math.max(GRID, snap(drag.orig.h + ly * 2));
    t.x = drag.orig.x + (drag.orig.w - w) / 2;
    t.y = drag.orig.y + (drag.orig.h - h) / 2;
    t.w = w;
    t.h = h;
  }
}
function up() {
  if (drag) emit('changed');
  drag = null;
}
function bgDown() {
  if (props.editable) emit('update:selected', null);
}

// ===== Kursi di sekeliling meja =====
function chairs(t: DiningTable) {
  const n = Math.min(t.seats ?? 0, 24);
  const b = tableBox(t);
  const out: { x: number; y: number; w: number; h: number; r: number }[] = [];
  if (!n) return out;
  if (t.shape === 'round') {
    const R = Math.max(b.w, b.h) / 2 + 14;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n - Math.PI / 2;
      out.push({ x: Math.cos(a) * R, y: Math.sin(a) * R, w: 24, h: 16, r: (a * 180) / Math.PI + 90 });
    }
    return out;
  }
  // persegi: kursi dibagi ke dua sisi panjang; kalau sisi pendek cukup besar dan kursi banyak, sisanya di ujung
  const horiz = b.w >= b.h;
  const long = horiz ? b.w : b.h;
  const perSide = Math.max(1, Math.floor(long / 34));
  let sideA = Math.min(Math.ceil(n / 2), perSide);
  let sideB = Math.min(n - sideA, perSide);
  let ends = n - sideA - sideB;
  if (n === 1) [sideA, sideB, ends] = [1, 0, 0];
  const place = (count: number, sign: 1 | -1) => {
    for (let i = 0; i < count; i++) {
      const pos = -long / 2 + (long / count) * (i + 0.5);
      if (horiz) out.push({ x: pos, y: sign * (b.h / 2 + 12), w: 24, h: 14, r: 0 });
      else out.push({ x: sign * (b.w / 2 + 12), y: pos, w: 24, h: 14, r: 90 });
    }
  };
  place(sideA, -1);
  place(sideB, 1);
  for (let i = 0; i < Math.min(ends, 2); i++) {
    const sign = i === 0 ? -1 : 1;
    if (horiz) out.push({ x: sign * (b.w / 2 + 12), y: 0, w: 24, h: 14, r: 90 });
    else out.push({ x: 0, y: sign * (b.h / 2 + 12), w: 24, h: 14, r: 0 });
  }
  return out;
}

// ===== Warna status meja =====
function tableStyle(t: DiningTable) {
  const sel = props.editable ? props.selected === 't:' + t.id : props.picked === t.name;
  if (props.editable) return { fill: 'var(--surface)', stroke: sel ? 'var(--accent)' : 'var(--text)', text: 'var(--text)', sw: sel ? 4 : 2 };
  if (sel) return { fill: 'var(--accent)', stroke: 'var(--accent)', text: 'var(--on-accent)', sw: 4 };
  if (!t.active) return { fill: 'var(--surface-2)', stroke: 'var(--border)', text: 'var(--muted)', sw: 2 };
  if (t.openOrders) return { fill: 'color-mix(in srgb, var(--warn) 22%, var(--surface))', stroke: 'var(--warn)', text: 'var(--text)', sw: 3 };
  if (t.occupied) return { fill: 'color-mix(in srgb, #2563eb 18%, var(--surface))', stroke: '#2563eb', text: 'var(--text)', sw: 3 };
  return { fill: 'var(--surface)', stroke: 'var(--success)', text: 'var(--text)', sw: 2.5 };
}
function statusText(t: DiningTable) {
  if (props.editable) return t.seats ? `${t.seats} kursi` : '';
  if (!t.active) return 'Nonaktif';
  if (t.openOrders) return 'Belum bayar';
  if (t.occupied) return 'Terisi, lunas';
  return t.seats ? `Kosong · ${t.seats}` : 'Kosong';
}

const OBJ_STYLE: Record<string, { fill: string; stroke: string; dash?: string; label?: string }> = {
  wall: { fill: 'color-mix(in srgb, var(--text) 80%, transparent)', stroke: 'var(--text)' },
  zone: { fill: 'color-mix(in srgb, var(--accent) 6%, transparent)', stroke: 'var(--muted)', dash: '10 8' },
  door: { fill: 'var(--surface)', stroke: 'var(--text)', label: 'Pintu' },
  window: { fill: 'color-mix(in srgb, #3b82f6 25%, var(--surface))', stroke: '#3b82f6', label: '' },
  bar: { fill: 'color-mix(in srgb, #a16207 22%, var(--surface))', stroke: '#a16207', label: 'Bar / Kasir' },
  plant: { fill: 'color-mix(in srgb, #16a34a 30%, var(--surface))', stroke: '#16a34a', label: '' },
  label: { fill: 'transparent', stroke: 'transparent', label: 'Tulisan' },
  toilet: { fill: 'var(--surface-2)', stroke: 'var(--muted)', label: 'Toilet' },
  stairs: { fill: 'var(--surface-2)', stroke: 'var(--muted)', label: 'Tangga' },
};
const objLabel = (o: FloorObject) => o.label ?? OBJ_STYLE[o.type]?.label ?? '';
const placed = computed(() => props.tables.filter((t) => t.x != null && t.y != null));
const fontFor = (b: Box) => clamp(Math.min(b.w, b.h) * 0.34, 14, 34);
</script>

<template>
  <svg
    ref="svg"
    :viewBox="`0 0 ${BOARD_W} ${BOARD_H}`"
    class="floor"
    :class="{ edit: editable }"
    role="group"
    :aria-label="editable ? 'Papan denah, geser meja dan benda' : 'Denah meja, ketuk meja untuk memilih'"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="up"
    @pointerdown="bgDown"
  >
    <defs>
      <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M40 0H0V40" fill="none" style="stroke: var(--border)" stroke-width="1" />
      </pattern>
      <pattern id="stripes" width="16" height="16" patternUnits="userSpaceOnUse">
        <path d="M0 8H16" style="stroke: var(--muted)" stroke-width="2" />
      </pattern>
    </defs>
    <rect x="0" y="0" :width="BOARD_W" :height="BOARD_H" :fill="editable ? 'url(#grid)' : 'none'" style="stroke: var(--border)" stroke-width="2" rx="12" />

    <!-- benda (di bawah meja) -->
    <g
      v-for="(o, i) in objects"
      :key="'o' + i"
      :transform="`translate(${o.x + o.w / 2} ${o.y + o.h / 2}) rotate(${o.rotation})`"
      :class="{ grab: editable }"
      @pointerdown="down($event, 'o:' + i, o)"
    >
      <ellipse v-if="o.type === 'plant'" :rx="o.w / 2" :ry="o.h / 2" :style="{ fill: OBJ_STYLE.plant.fill, stroke: OBJ_STYLE.plant.stroke }" stroke-width="3" />
      <rect
        v-else
        :x="-o.w / 2"
        :y="-o.h / 2"
        :width="o.w"
        :height="o.h"
        :rx="o.type === 'wall' ? 2 : 8"
        :style="{ fill: o.type === 'stairs' ? 'url(#stripes)' : OBJ_STYLE[o.type]?.fill, stroke: OBJ_STYLE[o.type]?.stroke }"
        :stroke-dasharray="OBJ_STYLE[o.type]?.dash"
        stroke-width="3"
      />
      <path v-if="o.type === 'door'" :d="`M ${-o.w / 2} ${o.h / 2} A ${o.w} ${o.w} 0 0 1 ${o.w / 2} ${o.h / 2 - o.w}`" fill="none" style="stroke: var(--muted)" stroke-width="2" stroke-dasharray="6 5" />
      <text
        v-if="objLabel(o) && o.type !== 'wall'"
        :x="o.type === 'zone' ? -o.w / 2 + 14 : 0"
        :y="o.type === 'zone' ? -o.h / 2 + 30 : o.h < 30 ? o.h / 2 + 16 : 0"
        :text-anchor="o.type === 'zone' ? 'start' : 'middle'"
        dominant-baseline="middle"
        :font-size="o.type === 'label' ? 30 : o.type === 'zone' ? 24 : 18"
        font-weight="700"
        :style="{ fill: o.type === 'zone' ? 'var(--muted)' : 'var(--text)' }"
        :transform="o.type === 'label' || o.type === 'zone' ? undefined : `rotate(${-o.rotation})`"
      >{{ objLabel(o) }}</text>
      <rect v-if="editable && selected === 'o:' + i" :x="-o.w / 2 - 6" :y="-o.h / 2 - 6" :width="o.w + 12" :height="o.h + 12" fill="none" style="stroke: var(--accent)" stroke-width="3" stroke-dasharray="8 6" rx="10" />
      <rect v-if="editable && selected === 'o:' + i" :x="o.w / 2 - 6" :y="o.h / 2 - 6" width="22" height="22" rx="5" style="fill: var(--accent); cursor: nwse-resize" @pointerdown="down($event, 'o:' + i, o, 'resize')" />
    </g>

    <!-- meja + kursi -->
    <g
      v-for="t in placed"
      :key="t.id"
      :transform="`translate(${tableBox(t).x + tableBox(t).w / 2} ${tableBox(t).y + tableBox(t).h / 2}) rotate(${tableBox(t).rotation})`"
      :class="editable ? 'grab' : 'tap'"
      :role="editable ? undefined : 'button'"
      :tabindex="editable ? undefined : 0"
      :aria-label="'Meja ' + t.name + ', ' + statusText(t)"
      @pointerdown="down($event, 't:' + t.id, t)"
      @click="!editable && emit('pick', t)"
      @keydown.enter="!editable && emit('pick', t)"
    >
      <rect
        v-for="(c, ci) in chairs(t)"
        :key="ci"
        :x="-c.w / 2"
        :y="-c.h / 2"
        :width="c.w"
        :height="c.h"
        rx="5"
        :transform="`translate(${c.x} ${c.y}) rotate(${c.r})`"
        :style="{ fill: 'var(--surface-2)', stroke: tableStyle(t).stroke }"
        stroke-width="2"
      />
      <ellipse v-if="t.shape === 'round'" :rx="tableBox(t).w / 2" :ry="tableBox(t).h / 2" :style="{ fill: tableStyle(t).fill, stroke: tableStyle(t).stroke }" :stroke-width="tableStyle(t).sw" />
      <rect v-else :x="-tableBox(t).w / 2" :y="-tableBox(t).h / 2" :width="tableBox(t).w" :height="tableBox(t).h" rx="10" :style="{ fill: tableStyle(t).fill, stroke: tableStyle(t).stroke }" :stroke-width="tableStyle(t).sw" />
      <g :transform="`rotate(${-tableBox(t).rotation})`">
        <text text-anchor="middle" :y="statusText(t) ? -6 : 0" dominant-baseline="middle" :font-size="fontFor(tableBox(t))" font-weight="800" :style="{ fill: tableStyle(t).text }">{{ t.name }}</text>
        <text v-if="statusText(t)" text-anchor="middle" :y="fontFor(tableBox(t)) * 0.55 + 4" dominant-baseline="middle" font-size="13" font-weight="600" :style="{ fill: tableStyle(t).text }" opacity="0.85">{{ statusText(t) }}</text>
      </g>
      <rect v-if="editable && selected === 't:' + t.id" :x="tableBox(t).w / 2 - 6" :y="tableBox(t).h / 2 - 6" width="22" height="22" rx="5" style="fill: var(--accent); cursor: nwse-resize" @pointerdown="down($event, 't:' + t.id, t, 'resize')" />
    </g>
  </svg>
</template>

<style scoped>
.floor { width: 100%; height: auto; display: block; background: var(--surface); border-radius: 14px; touch-action: none; user-select: none; }
.floor:not(.edit) { touch-action: pan-y; }
.grab { cursor: grab; }
.tap { cursor: pointer; }
.tap:focus-visible { outline: none; }
.tap:focus-visible > rect:last-of-type, .tap:focus-visible > ellipse { stroke: var(--accent); stroke-width: 5; }
</style>
