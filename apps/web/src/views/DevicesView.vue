<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import QRCode from 'qrcode';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import { api } from '../lib/api';
import { clock, shortDate } from '../lib/format';
import { useToast } from '../stores/toast';

interface Device { id: string; name: string; status: 'ACTIVE' | 'WAITING' | 'EXPIRED'; code: string | null; codeExpiresAt: string | null; activatedAt: string | null; lastSeenAt: string | null; userAgent: string | null; staffIds: string[] | null; createdAt: string }
interface Staff { id: string; name: string; role: string; active: boolean }
const toast = useToast();
const devices = ref<Device[]>([]);
const addresses = ref<{ name: string; address: string }[]>([]);
const host = ref(''); // alamat yang dipakai di link
const newName = ref('');
const busy = ref(false);
const shown = ref<{ name: string; url: string; qr: string; expiresAt: string | null } | null>(null);

const isLocal = (h: string) => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(h);
const port = location.port ? ':' + location.port : '';
const proto = location.protocol;
const hostOptions = computed(() => {
  const opts = new Set<string>();
  if (!isLocal(location.hostname)) opts.add(location.hostname);
  for (const a of addresses.value) opts.add(a.address);
  return [...opts];
});
const linkFor = (code: string) => `${location.protocol}//${host.value || location.hostname}${port}/aktivasi/${code}`;

// Karyawan yang tampil di layar PIN tiap perangkat
const staff = ref<Staff[]>([]);
const picking = ref<{ device: Device; all: boolean; ids: Set<string> } | null>(null);
const pinStaff = computed(() => staff.value.filter((x) => x.active && (x.role === 'CASHIER' || x.role === 'KITCHEN')));
const staffName = (id: string) => staff.value.find((x) => x.id === id)?.name.split(' ')[0];
function staffSummary(d: Device) {
  if (!d.staffIds) return 'Semua karyawan';
  if (!d.staffIds.length) return 'Tidak ada karyawan (hanya pemilik)';
  return d.staffIds.map(staffName).filter(Boolean).join(', ');
}
function pickStaff(d: Device) {
  picking.value = { device: d, all: !d.staffIds, ids: new Set(d.staffIds ?? pinStaff.value.map((x) => x.id)) };
}
function toggleStaff(id: string) {
  const p = picking.value!;
  p.ids.has(id) ? p.ids.delete(id) : p.ids.add(id);
}
async function saveStaff() {
  const p = picking.value!;
  try {
    await api(`/devices/${p.device.id}/staff`, { method: 'PATCH', body: { staffIds: p.all ? null : [...p.ids] } });
    toast.ok(`Karyawan di ${p.device.name} disimpan`);
    picking.value = null;
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  }
}
const roleLabel = (r: string) => (r === 'KITCHEN' ? 'Dapur' : 'Kasir');

async function load() {
  try {
    api<Staff[]>('/accounts').then((r) => (staff.value = r)).catch(() => {});
    const r = await api<{ devices: Device[]; addresses: { name: string; address: string }[] }>('/devices');
    devices.value = r.devices;
    addresses.value = r.addresses;
    if (!host.value) host.value = hostOptions.value[0] ?? location.hostname;
  } catch (e) {
    toast.err((e as Error).message);
  }
}
onMounted(load);

async function show(name: string, code: string, expiresAt: string | null) {
  const url = linkFor(code);
  shown.value = { name, url, qr: await QRCode.toDataURL(url, { margin: 1, width: 320 }), expiresAt };
}
async function create() {
  if (!newName.value.trim()) return;
  busy.value = true;
  try {
    const r = await api<{ code: string; codeExpiresAt: string }>('/devices', { body: { name: newName.value.trim() } });
    await show(newName.value.trim(), r.code, r.codeExpiresAt);
    newName.value = '';
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = false;
  }
}
async function relink(d: Device) {
  if (d.status === 'ACTIVE' && !confirm(`Buat link baru untuk ${d.name}? Perangkat yang sekarang memakai nama ini akan dicabut dan harus diaktifkan ulang.`)) return;
  try {
    const r = await api<{ code: string; codeExpiresAt: string }>(`/devices/${d.id}/relink`, { body: {} });
    await show(d.name, r.code, r.codeExpiresAt);
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function revoke(d: Device) {
  if (!confirm(`Cabut ${d.name}? Perangkat ini tidak bisa dipakai lagi sampai diaktifkan dengan link baru.`)) return;
  try {
    await api(`/devices/${d.id}`, { method: 'DELETE' });
    toast.ok(`${d.name} dicabut`);
    await load();
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.ok('Link disalin');
  } catch {
    toast.err('Tidak bisa menyalin otomatis. Salin manual dari kotak link.');
  }
}
const since = (iso: string | null) => (iso ? `${shortDate(iso)} ${clock(iso)}` : '-');
const statusText = { ACTIVE: 'Aktif', WAITING: 'Menunggu diaktifkan', EXPIRED: 'Link kedaluwarsa' } as const;
const statusColor = { ACTIVE: 'var(--success)', WAITING: 'var(--warn)', EXPIRED: 'var(--muted)' } as const;
</script>

<template>
  <div class="page" style="max-width: 980px">
    <div>
      <h1 class="page-title">Perangkat</h1>
      <p class="page-sub">Daftarkan HP, tablet, atau laptop kasir dan dapur. Setiap perangkat mendapat link aktivasi sendiri yang hanya bisa dipakai sekali.</p>
    </div>

    <section class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 14px">
      <h2 style="margin: 0; font-size: 16px; font-weight: 700">Alamat untuk perangkat lain</h2>
      <p style="margin: 0; font-size: 14px; color: var(--muted)">Perangkat lain harus tersambung ke Wi-Fi yang sama dengan komputer ini. Pilih alamat yang dipakai di link:</p>
      <div style="display: flex; flex-wrap: wrap; gap: 8px">
        <button v-for="h in hostOptions" :key="h" class="press num" :aria-pressed="host === h" :style="{ minHeight: '44px', padding: '0 14px', borderRadius: '12px', border: '2px solid ' + (host === h ? 'var(--accent)' : 'var(--border)'), background: host === h ? 'var(--accent-soft)' : 'var(--surface)', fontWeight: 600 }" @click="host = h">{{ proto }}//{{ h }}{{ port }}</button>
        <span v-if="!hostOptions.length" style="font-size: 14px; color: var(--danger)">Alamat jaringan lokal tidak ditemukan. Pastikan komputer tersambung ke Wi-Fi.</span>
      </div>
      <form style="display: flex; gap: 8px; flex-wrap: wrap; align-items: flex-end" @submit.prevent="create">
        <label class="field" style="flex: 1; min-width: 220px">Nama perangkat baru<input v-model="newName" class="input" maxlength="60" placeholder="Contoh: Tablet kasir depan" required /></label>
        <button class="btn btn-primary" :disabled="busy"><Icon name="link" :size="18" />Buat link aktivasi</button>
      </form>
    </section>

    <section class="card" style="overflow: hidden">
      <div v-for="d in devices" :key="d.id" style="display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-bottom: 1px solid var(--border); flex-wrap: wrap">
        <span style="width: 44px; height: 44px; border-radius: 12px; background: var(--surface-2); display: grid; place-items: center; flex: none"><Icon name="device" /></span>
        <div style="flex: 1; min-width: 200px">
          <div style="font-weight: 700">{{ d.name }}</div>
          <div style="font-size: 13px; font-weight: 600" :style="{ color: statusColor[d.status] }">{{ statusText[d.status] }}</div>
          <div class="num" style="font-size: 12px; color: var(--muted)">
            <template v-if="d.status === 'ACTIVE'">Aktif sejak {{ since(d.activatedAt) }} · terakhir terlihat {{ since(d.lastSeenAt) }}</template>
            <template v-else-if="d.status === 'WAITING'">Link berlaku sampai {{ since(d.codeExpiresAt) }}</template>
            <template v-else>Buat link baru untuk mendaftarkan perangkat ini</template>
          </div>
          <div style="font-size: 13px; margin-top: 2px"><span style="color: var(--muted)">Tampil di layar PIN:</span> <b>{{ staffSummary(d) }}</b></div>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button v-if="d.status === 'WAITING' && d.code" class="btn" @click="show(d.name, d.code, d.codeExpiresAt)"><Icon name="link" :size="18" />Lihat link</button>
          <button class="btn" @click="pickStaff(d)"><Icon name="staff" :size="18" />Karyawan</button>
          <button class="btn" @click="relink(d)"><Icon name="refresh" :size="18" />Link baru</button>
          <button class="btn btn-danger" @click="revoke(d)">Cabut</button>
        </div>
      </div>
      <p v-if="!devices.length" style="margin: 0; padding: 28px 16px; text-align: center; color: var(--muted)">Belum ada perangkat terdaftar.</p>
    </section>
    <p style="margin: 0; font-size: 13px; color: var(--muted)">Perangkat tempat pemilik masuk dengan email otomatis terdaftar. Mencabut perangkat membuat perangkat itu kembali ke layar "belum terdaftar".</p>
  </div>

  <Sheet v-if="picking" :title="'Karyawan di ' + picking.device.name" subtitle="Siapa saja yang tampil di layar PIN perangkat ini" :width="460" @close="picking = null">
    <div style="display: flex; flex-direction: column; gap: 10px">
      <label style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 12px; border-radius: 12px; border: 2px solid var(--border); font-weight: 600">
        <input v-model="picking.all" type="checkbox" style="width: 20px; height: 20px" />
        Semua karyawan outlet (termasuk karyawan baru nanti)
      </label>
      <template v-if="!picking.all">
        <label v-for="x in pinStaff" :key="x.id" style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--border)">
          <input type="checkbox" :checked="picking.ids.has(x.id)" style="width: 20px; height: 20px" @change="toggleStaff(x.id)" />
          <span style="flex: 1; font-weight: 600">{{ x.name }}</span>
          <span style="font-size: 13px; color: var(--muted)">{{ roleLabel(x.role) }}</span>
        </label>
        <p v-if="!picking.ids.size" style="margin: 0; font-size: 13px; color: var(--warn); font-weight: 600">Tidak ada yang dipilih: layar PIN kosong dan hanya pemilik yang bisa masuk (dengan email).</p>
      </template>
      <p style="margin: 0; font-size: 13px; color: var(--muted)">Karyawan yang tidak dipilih juga tidak bisa masuk di perangkat ini walau tahu PIN-nya.</p>
    </div>
    <template #footer>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
        <button class="btn" @click="picking = null">Batal</button>
        <button class="btn btn-primary" @click="saveStaff">Simpan</button>
      </div>
    </template>
  </Sheet>

  <Sheet v-if="shown" :title="'Link aktivasi ' + shown.name" :width="440" @close="shown = null">
    <div style="display: flex; flex-direction: column; gap: 14px; align-items: center; text-align: center">
      <img :src="shown.qr" alt="Kode QR link aktivasi" style="width: 240px; height: 240px; border-radius: 12px; background: #fff; padding: 8px" />
      <p style="margin: 0; font-size: 14px; color: var(--muted)">Pindai kode QR dengan kamera perangkat tujuan, atau ketik link di bawah pada browser-nya.</p>
      <div class="num" style="width: 100%; padding: 12px; border-radius: 12px; background: var(--surface-2); font-size: 14px; font-weight: 600; word-break: break-all; user-select: all">{{ shown.url }}</div>
      <p style="margin: 0; font-size: 13px; color: var(--muted)">Hanya bisa dipakai satu perangkat{{ shown.expiresAt ? ', berlaku sampai ' + since(shown.expiresAt) : '' }}.</p>
    </div>
    <template #footer>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
        <button class="btn" @click="copy(shown.url)"><Icon name="copy" :size="18" />Salin link</button>
        <button class="btn btn-primary" @click="shown = null">Selesai</button>
      </div>
    </template>
  </Sheet>
</template>
