<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import QRCode from 'qrcode';
import Icon from './Icon.vue';
import Sheet from './Sheet.vue';
import { api } from '../lib/api';
import { hostChoices, linkOn } from '../lib/links';
import { displayId, useDisplayTarget } from '../lib/display';
import { useToast } from '../stores/toast';

interface Disp { id: string; name: string; token: string; lastSeenAt: string | null; online: boolean }

/**
 * Atur layar pelanggan: buat link, tampilkan QR untuk tablet, atau buka di jendela baru
 * untuk monitor kedua yang tersambung ke komputer kasir ini.
 */
const emit = defineEmits<{ close: [] }>();
const toast = useToast();
const list = ref<Disp[]>([]);
const addresses = ref<{ name: string; address: string }[]>([]);
const host = ref('');
const name = ref('');
const shown = ref<{ d: Disp; url: string; qr: string } | null>(null);
const hosts = computed(() => hostChoices(addresses.value));

async function load() {
  try {
    const r = await api<{ displays: Disp[]; addresses: { name: string; address: string }[] }>('/displays');
    list.value = r.displays;
    addresses.value = r.addresses;
    if (!host.value) host.value = hosts.value[0];
    if (displayId.value && !list.value.some((d) => d.id === displayId.value)) useDisplayTarget(null);
  } catch (e) {
    toast.err((e as Error).message);
  }
}
onMounted(load);

async function create() {
  try {
    const d = await api<Disp>('/displays', { body: { name: name.value.trim() || undefined } });
    name.value = '';
    useDisplayTarget(d.id, d.name);
    await load();
    show(d);
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function show(d: Disp) {
  const url = linkOn(host.value, `/layar/${d.token}`);
  shown.value = { d, url, qr: await QRCode.toDataURL(url, { margin: 1, width: 320 }) };
}
function openHere(d: Disp) {
  useDisplayTarget(d.id, d.name);
  // jendela baru: seret ke monitor kedua lalu tekan F11 / layar penuh
  window.open(`/layar/${d.token}`, `layar-${d.id}`, 'popup,width=1280,height=800');
}
async function revoke(d: Disp) {
  if (!window.confirm(`Cabut ${d.name}? Layar itu langsung berhenti menampilkan pesanan.`)) return;
  try {
    await api(`/displays/${d.id}`, { method: 'DELETE' });
    if (displayId.value === d.id) useDisplayTarget(null);
    if (shown.value?.d.id === d.id) shown.value = null;
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function copy(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast.ok('Link disalin');
  } catch {
    toast.err('Tidak bisa menyalin, salin manual');
  }
}
</script>

<template>
  <Sheet title="Layar pelanggan" subtitle="Pelanggan melihat pesanan dan total secara langsung" :width="560" :z="64" @close="emit('close')">
    <div style="display: flex; flex-direction: column; gap: 14px">
      <div v-for="d in list" :key="d.id" class="card" :style="{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px', border: displayId === d.id ? '2px solid var(--accent)' : undefined }">
        <div style="display: flex; align-items: center; gap: 10px">
          <span :style="{ width: '10px', height: '10px', borderRadius: '999px', background: d.online ? 'var(--success)' : 'var(--muted)', flex: 'none' }" />
          <span style="flex: 1; min-width: 0"><b>{{ d.name }}</b><span style="display: block; font-size: 12px; color: var(--muted)">{{ d.online ? 'Menyala' : d.lastSeenAt ? 'Tidak terlihat beberapa menit' : 'Belum pernah dibuka' }}</span></span>
          <span v-if="displayId === d.id" class="chip" style="background: var(--accent); color: var(--on-accent)">Dipakai kasir ini</span>
        </div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <button v-if="displayId !== d.id" class="btn btn-primary" style="min-height: 40px" @click="useDisplayTarget(d.id, d.name)"><Icon name="check" :size="16" />Pakai di kasir ini</button>
          <button v-else class="btn" style="min-height: 40px" @click="useDisplayTarget(null)">Berhenti kirim</button>
          <button class="btn" style="min-height: 40px" @click="openHere(d)"><Icon name="device" :size="16" />Buka di monitor kedua</button>
          <button class="btn" style="min-height: 40px" @click="show(d)"><Icon name="qr" :size="16" />QR untuk tablet</button>
          <button class="btn" style="min-height: 40px; color: var(--danger)" @click="revoke(d)"><Icon name="trash" :size="16" />Cabut</button>
        </div>
      </div>
      <p v-if="!list.length" style="margin: 0; color: var(--muted); font-size: 14px">Belum ada layar pelanggan. Buat satu di bawah.</p>
      <form style="display: flex; gap: 8px" @submit.prevent="create">
        <input v-model="name" class="input" maxlength="60" placeholder="Nama layar, mis. Layar kasir 1" style="flex: 1" />
        <button class="btn btn-primary press" style="min-height: 48px"><Icon name="plus" :size="18" />Buat layar</button>
      </form>
      <div v-if="shown" style="display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 14px; border-radius: 14px; background: var(--surface-2)">
        <b>{{ shown.d.name }}</b>
        <img :src="shown.qr" alt="Kode QR layar pelanggan" style="width: 220px; height: 220px; border-radius: 12px; background: #fff; padding: 8px" />
        <label v-if="hosts.length > 1" class="field" style="width: 100%">Alamat komputer kasir<select v-model="host" class="input" @change="show(shown.d)"><option v-for="h in hosts" :key="h" :value="h">{{ h }}</option></select></label>
        <code class="num" style="font-size: 13px; word-break: break-all; text-align: center">{{ shown.url }}</code>
        <button class="btn" style="min-height: 40px" @click="copy(shown.url)"><Icon name="copy" :size="16" />Salin link</button>
        <p style="margin: 0; font-size: 13px; color: var(--muted); text-align: center">Pindai dengan kamera tablet di Wi-Fi yang sama, lalu pasang tablet menghadap pelanggan. Link ini hanya menampilkan pesanan, tidak bisa dipakai untuk transaksi.</p>
      </div>
    </div>
  </Sheet>
</template>
