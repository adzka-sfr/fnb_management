<script setup lang="ts">
import { computed, ref } from 'vue';
import Icon from './Icon.vue';
import Sheet from './Sheet.vue';
import { initials, rp } from '../lib/format';
import { useCatalog } from '../stores/catalog';

/** Pilih banyak menu sekaligus, dikelompokkan per kategori, dengan pencarian dan "pilih semua" per kategori. */
const props = defineProps<{ title: string; subtitle?: string; selected: string[]; saveLabel?: string; busy?: boolean }>();
const emit = defineEmits<{ close: []; save: [string[]] }>();
const catalog = useCatalog();
const picked = ref(new Set(props.selected));
const q = ref('');
const groups = computed(() => {
  const query = q.value.trim().toLowerCase();
  return catalog.data.categories
    .map((c) => ({ cat: c, items: catalog.data.products.filter((p) => p.categoryId === c.id && (!query || p.name.toLowerCase().includes(query))) }))
    .filter((g) => g.items.length);
});
function toggle(id: string) {
  const s = new Set(picked.value);
  s.has(id) ? s.delete(id) : s.add(id);
  picked.value = s;
}
const allIn = (ids: string[]) => ids.every((id) => picked.value.has(id));
function toggleGroup(ids: string[]) {
  const s = new Set(picked.value);
  const on = !allIn(ids);
  for (const id of ids) on ? s.add(id) : s.delete(id);
  picked.value = s;
}
const changed = computed(() => {
  const before = new Set(props.selected);
  return picked.value.size !== before.size || [...picked.value].some((id) => !before.has(id));
});
</script>

<template>
  <Sheet :title="title" :subtitle="subtitle" :width="560" :z="65" @close="emit('close')">
    <div style="display: flex; flex-direction: column; gap: 12px">
      <label style="display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface); position: sticky; top: -16px; z-index: 1">
        <span style="color: var(--muted); display: inline-flex"><Icon name="search" :size="18" /></span>
        <span class="sr-only">Cari menu</span>
        <input v-model="q" placeholder="Cari menu…" style="flex: 1; border: 0; outline: 0; background: transparent; font-size: 15px; min-width: 0" />
      </label>
      <section v-for="g in groups" :key="g.cat.id" style="border: 1px solid var(--border); border-radius: 14px; overflow: hidden">
        <button type="button" style="width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 14px; border: 0; background: var(--surface-2); text-align: left; font-weight: 700; font-size: 14px" :aria-pressed="allIn(g.items.map((p) => p.id))" @click="toggleGroup(g.items.map((p) => p.id))">
          <input type="checkbox" tabindex="-1" :checked="allIn(g.items.map((p) => p.id))" style="width: 20px; height: 20px; accent-color: var(--accent); pointer-events: none" />
          <Icon :name="g.cat.icon" :size="16" /><span style="flex: 1">{{ g.cat.name }}</span>
          <span class="num" style="font-size: 12px; color: var(--muted)">{{ g.items.filter((p) => picked.has(p.id)).length }}/{{ g.items.length }}</span>
        </button>
        <label v-for="p in g.items" :key="p.id" style="display: flex; align-items: center; gap: 12px; padding: 8px 14px; border-top: 1px solid var(--border); cursor: pointer" :style="{ background: picked.has(p.id) ? 'var(--accent-soft)' : 'transparent' }">
          <input type="checkbox" :checked="picked.has(p.id)" style="width: 20px; height: 20px; accent-color: var(--accent)" @change="toggle(p.id)" />
          <img v-if="p.imageUrl" :src="p.imageUrl" alt="" style="width: 36px; height: 36px; border-radius: 8px; object-fit: cover" />
          <span v-else style="width: 36px; height: 36px; border-radius: 8px; background: var(--surface-2); display: grid; place-items: center; font-size: 12px; font-weight: 800; color: var(--muted)">{{ initials(p.name) }}</span>
          <span style="flex: 1; font-weight: 600; font-size: 14px">{{ p.name }}</span>
          <span class="num" style="font-size: 13px; color: var(--muted)">{{ rp(p.price) }}</span>
        </label>
      </section>
      <p v-if="!groups.length" style="margin: 0; padding: 20px; text-align: center; color: var(--muted)">Menu tidak ditemukan.</p>
    </div>
    <template #footer>
      <div style="display: flex; gap: 8px; align-items: center">
        <span class="num" style="font-size: 14px; color: var(--muted)">{{ picked.size }} menu dipilih</span>
        <div style="flex: 1" />
        <button class="btn" @click="emit('close')">Batal</button>
        <button class="btn btn-primary" :disabled="busy || !changed" @click="emit('save', [...picked])">{{ busy ? 'Menyimpan…' : saveLabel ?? 'Simpan' }}</button>
      </div>
    </template>
  </Sheet>
</template>
