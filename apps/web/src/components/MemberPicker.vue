<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import Icon from './Icon.vue';
import Sheet from './Sheet.vue';
import { api } from '../lib/api';
import { num, rp } from '../lib/format';
import type { Member, OrderMember } from '../lib/types';
import { useToast } from '../stores/toast';

/** Cari member dengan nama/nomor HP, atau daftarkan pelanggan baru langsung dari kasir. */
const props = defineProps<{ current?: OrderMember | null }>();
const emit = defineEmits<{ close: []; pick: [Member | null] }>();
const toast = useToast();
const q = ref('');
const rows = ref<Member[]>([]);
const loading = ref(false);
const adding = ref(false);
const form = ref({ name: '', phone: '' });
const busy = ref(false);
let t: ReturnType<typeof setTimeout> | null = null;

async function search() {
  loading.value = true;
  try {
    rows.value = (await api<{ members: Member[] }>(`/members?take=20&q=${encodeURIComponent(q.value.trim())}`)).members;
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    loading.value = false;
  }
}
watch(q, () => {
  if (t) clearTimeout(t);
  t = setTimeout(search, 250);
});
onMounted(search);

function startAdd() {
  const digits = q.value.replace(/\D/g, '');
  form.value = { name: digits.length >= 6 ? '' : q.value.trim(), phone: digits.length >= 6 ? q.value.trim() : '' };
  adding.value = true;
}
async function add() {
  busy.value = true;
  try {
    const m = await api<Member>('/members', { body: { name: form.value.name, phone: form.value.phone } });
    toast.ok(`${m.name} terdaftar sebagai member`);
    emit('pick', m);
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Sheet title="Member" subtitle="Poin didapat setiap pesanan lunas dan bisa ditukar sebagai pembayaran" :width="480" :z="64" @close="emit('close')">
    <div v-if="!adding" style="display: flex; flex-direction: column; gap: 10px">
      <label style="display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface)">
        <Icon name="search" :size="18" />
        <span class="sr-only">Cari member</span>
        <input v-model="q" placeholder="Nama atau nomor HP…" autofocus style="flex: 1; border: 0; outline: 0; background: transparent; font-size: 15px; min-width: 0" />
      </label>
      <div v-if="props.current" style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; background: var(--accent-soft)">
        <span style="flex: 1"><b>{{ props.current.name }}</b> sedang dipasang</span>
        <button class="btn" style="min-height: 38px" @click="emit('pick', null)">Lepas member</button>
      </div>
      <button v-for="m in rows" :key="m.id" class="card hov press" style="padding: 10px 14px; display: flex; align-items: center; gap: 12px; text-align: left" @click="emit('pick', m)">
        <span style="width: 40px; height: 40px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-text); display: grid; place-items: center; font-weight: 800; flex: none">{{ m.name.slice(0, 1).toUpperCase() }}</span>
        <span style="flex: 1; min-width: 0">
          <b style="display: block">{{ m.name }}</b>
          <span class="num" style="font-size: 13px; color: var(--muted)">{{ m.phone }} · {{ m.visits }}× datang · {{ rp(m.totalSpent) }}</span>
        </span>
        <span class="num chip" style="background: var(--surface-2); font-weight: 800">{{ num(m.points) }} poin</span>
      </button>
      <p v-if="!loading && !rows.length" style="margin: 0; padding: 12px 0; text-align: center; color: var(--muted)">{{ q ? 'Member tidak ditemukan.' : 'Belum ada member.' }}</p>
      <button class="btn btn-primary press" style="min-height: 50px" @click="startAdd"><Icon name="plus" :size="18" />Daftarkan member baru</button>
    </div>
    <form v-else style="display: flex; flex-direction: column; gap: 12px" @submit.prevent="add">
      <label class="field">Nama pelanggan<input v-model="form.name" class="input" required minlength="2" maxlength="120" autofocus /></label>
      <label class="field">Nomor HP (WhatsApp)<input v-model="form.phone" class="input num" required inputmode="tel" placeholder="0812xxxxxxx" maxlength="20" /></label>
      <p style="margin: 0; font-size: 13px; color: var(--muted)">Nomor HP dipakai untuk mencari member saat datang lagi. Satu nomor hanya untuk satu member.</p>
      <div style="display: flex; gap: 8px">
        <button type="button" class="btn" style="flex: 1; min-height: 48px" @click="adding = false">Kembali</button>
        <button class="btn btn-primary press" style="flex: 2; min-height: 48px" :disabled="busy">{{ busy ? 'Menyimpan…' : 'Daftar & pasang' }}</button>
      </div>
    </form>
  </Sheet>
</template>
