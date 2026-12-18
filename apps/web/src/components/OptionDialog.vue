<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import Sheet from './Sheet.vue';
import { rp } from '../lib/format';
import type { Product } from '../lib/types';
import { useCatalog } from '../stores/catalog';
import type { CartLine } from '../stores/cart';

const props = defineProps<{ product: Product }>();
const emit = defineEmits<{ close: []; add: [CartLine] }>();
const catalog = useCatalog();

const groups = computed(() => props.product.groupIds.map((id) => catalog.groupById.get(id)).filter((g) => !!g && g.options.length));
// pilihan wajib (satu) otomatis memilih opsi pertama
const sel = reactive<Record<string, string[]>>(Object.fromEntries(groups.value.map((g) => [g!.id, g!.multi ? [] : [g!.options[0].id]])));
const qty = ref(1);
const note = ref('');

function pick(gid: string, oid: string, multi: boolean) {
  const cur = sel[gid] ?? [];
  sel[gid] = multi ? (cur.includes(oid) ? cur.filter((x) => x !== oid) : [...cur, oid]) : [oid];
}
const chosen = computed(() => groups.value.flatMap((g) => g!.options.filter((o) => sel[g!.id]?.includes(o.id))));
const unit = computed(() => props.product.price + chosen.value.reduce((s, o) => s + o.price, 0));
const desc = computed(() =>
  groups.value
    .flatMap((g) => g!.options.filter((o) => sel[g!.id]?.includes(o.id)).map((o) => (o.name === 'Normal' ? `${g!.name} normal` : o.name)))
    .join(' · '),
);

function confirm() {
  const options = groups.value.map((g) => ({ groupId: g!.id, optionIds: g!.options.filter((o) => sel[g!.id]?.includes(o.id)).map((o) => o.id) }));
  const n = note.value.trim().slice(0, 80);
  emit('add', { key: props.product.id + '|' + JSON.stringify(options) + '|' + n, productId: props.product.id, name: props.product.name, qty: qty.value, unit: unit.value, desc: desc.value, note: n, options });
}
</script>

<template>
  <Sheet :title="product.name" :subtitle="'Mulai ' + rp(product.price)" @close="emit('close')">
    <div style="display: flex; flex-direction: column; gap: 18px">
      <div v-for="g in groups" :key="g!.id" role="group" :aria-label="g!.name" style="display: flex; flex-direction: column; gap: 8px">
        <div style="display: flex; justify-content: space-between; align-items: baseline"><span style="font-weight: 700; font-size: 15px">{{ g!.name }}</span><span style="font-size: 12px; font-weight: 600; color: var(--muted)">{{ g!.multi ? 'Opsional' : 'Pilih 1' }}</span></div>
        <div style="display: flex; flex-wrap: wrap; gap: 8px">
          <button
            v-for="o in g!.options"
            :key="o.id"
            :role="g!.multi ? 'checkbox' : 'radio'"
            :aria-checked="sel[g!.id]?.includes(o.id)"
            class="press"
            :style="{ minHeight: '44px', padding: '0 14px', borderRadius: '12px', border: '2px solid ' + (sel[g!.id]?.includes(o.id) ? 'var(--accent)' : 'var(--border)'), background: sel[g!.id]?.includes(o.id) ? 'var(--accent-soft)' : 'var(--surface)', color: sel[g!.id]?.includes(o.id) ? 'var(--accent-text)' : 'var(--text)', fontWeight: 600, fontSize: '14px', display: 'inline-flex', alignItems: 'center', gap: '6px' }"
            @click="pick(g!.id, o.id, g!.multi)"
          >
            {{ o.name }} <span v-if="o.price" class="num" style="font-weight: 500; font-size: 12px; opacity: 0.8">+{{ rp(o.price) }}</span>
          </button>
        </div>
      </div>
      <label class="field" style="font-size: 15px; font-weight: 700">
        Catatan
        <input v-model="note" class="input" maxlength="80" placeholder="Contoh: jangan terlalu panas" />
      </label>
    </div>
    <template #footer>
      <div style="display: flex; gap: 10px; align-items: center">
        <div style="display: flex; align-items: center; gap: 4px; border: 1px solid var(--border); border-radius: 12px; padding: 3px">
          <button aria-label="Kurangi jumlah" style="width: 42px; height: 42px; border: 0; border-radius: 9px; background: transparent; font-size: 20px; font-weight: 600" @click="qty = Math.max(1, qty - 1)">−</button>
          <span class="num" style="min-width: 24px; text-align: center; font-weight: 700; font-size: 16px">{{ qty }}</span>
          <button aria-label="Tambah jumlah" style="width: 42px; height: 42px; border: 0; border-radius: 9px; background: transparent; font-size: 20px; font-weight: 600" @click="qty++">+</button>
        </div>
        <button class="press num btn-primary" style="flex: 1; min-height: 50px; border-radius: 14px; border: 0; font-weight: 700; font-size: 15px" @click="confirm">Tambah ke pesanan · {{ rp(unit * qty) }}</button>
      </div>
    </template>
  </Sheet>
</template>
