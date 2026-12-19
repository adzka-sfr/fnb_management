<script setup lang="ts">
import { ROLE_LABEL } from '../lib/types';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, ApiError, tokens } from '../lib/api';
import { clock, longDate } from '../lib/format';
import type { Theme } from '../lib/theme';
import { useSession } from '../stores/session';

interface Staff { id: string; name: string; role: string; initials: string }
interface DeviceInfo { outlet: { id: string; name: string; code: string; address: string | null }; device: { id: string; name: string }; staff: Staff[]; theme: Theme }

const router = useRouter();
const session = useSession();
const device = ref<DeviceInfo | null>(null);
const mode = ref<'loading' | 'pin' | 'email' | 'offline'>('loading');
let retry: ReturnType<typeof setTimeout> | null = null;
const now = ref(new Date());
const timer = setInterval(() => (now.value = new Date()), 30000);

// PIN
const staffId = ref('');
const pin = ref('');
const pinMsg = ref('');
const busy = ref(false);
// Email
const email = ref('');
const password = ref('');
const emailMsg = ref('');

const roleLabel = (r: string) => ROLE_LABEL[r] ?? r;
const outletName = computed(() => device.value?.outlet.name ?? 'Kasir F&B');
const outletSub = computed(() => device.value?.outlet.address ?? 'Aplikasi kasir dan manajemen outlet');
const brandInitials = computed(() =>
  outletName.value.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(),
);

async function loadDevice() {
  if (!tokens.device) {
    mode.value = 'email';
    return;
  }
  try {
    device.value = await api<DeviceInfo>('/auth/device', { auth: false });
    session.setTheme(device.value.theme);
    staffId.value = device.value.staff.find((s) => s.role === 'CASHIER')?.id ?? device.value.staff[0]?.id ?? '';
    mode.value = device.value.staff.length ? 'pin' : 'email';
  } catch (e) {
    // Hanya lupakan perangkat kalau server memastikan token tidak berlaku (dicabut/kedaluwarsa).
    // Gangguan jaringan sesaat (mis. laptop baru bangun dari tidur saat keluar otomatis) tidak boleh
    // menghapus pendaftaran perangkat, karena itu yang dulu membuat layar jatuh ke login pemilik.
    if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
      tokens.device = null;
      mode.value = 'email';
    } else {
      mode.value = 'offline';
      if (retry) clearTimeout(retry);
      retry = setTimeout(loadDevice, 5000);
    }
  }
}

async function enter() {
  const me = await session.loadMe();
  router.replace(me.user.role === 'SUPER_ADMIN' ? { name: 'platform' } : { name: 'home' });
}

async function submitPin(p: string) {
  busy.value = true;
  try {
    const r = await api<{ token: string }>('/auth/pin', { body: { userId: staffId.value, pin: p }, auth: false });
    tokens.session = r.token;
    await enter();
  } catch (e) {
    pinMsg.value = (e as Error).message;
    pin.value = '';
  } finally {
    busy.value = false;
  }
}

function press(k: string) {
  if (busy.value) return;
  pinMsg.value = '';
  if (k === 'C') pin.value = '';
  else if (k === '⌫') pin.value = pin.value.slice(0, -1);
  else if (pin.value.length < 4) {
    pin.value += k;
    if (pin.value.length === 4) setTimeout(() => submitPin(pin.value), 120);
  }
}
function pickStaff(id: string) {
  staffId.value = id;
  pin.value = '';
  pinMsg.value = '';
}
const onKey = (e: KeyboardEvent) => {
  if (mode.value !== 'pin' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
  if (/^\d$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('⌫');
};

async function submitEmail() {
  emailMsg.value = '';
  busy.value = true;
  try {
    const r = await api<{ token: string; deviceToken: string | null; superAdmin: boolean }>('/auth/login', {
      body: { email: email.value, password: password.value, deviceToken: tokens.device ?? undefined },
      auth: false,
    });
    tokens.session = r.token;
    if (r.deviceToken) tokens.device = r.deviceToken;
    await enter();
  } catch (e) {
    emailMsg.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];
onMounted(() => {
  loadDevice();
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  if (retry) clearTimeout(retry);
  document.removeEventListener('keydown', onKey);
});
</script>

<template>
  <main class="login">
    <section class="login-brand">
      <div style="display: flex; align-items: center; gap: 12px">
        <div style="width: 44px; height: 44px; border-radius: 12px; background: var(--on-accent); color: var(--accent); display: grid; place-items: center; font-weight: 800; font-size: 18px">{{ brandInitials }}</div>
        <div>
          <div style="font-weight: 700; font-size: 18px">{{ outletName }}</div>
          <div style="font-size: 13px; opacity: 0.85">{{ outletSub }}</div>
        </div>
      </div>
      <div class="login-hero" style="display: flex; flex-direction: column; gap: 16px; max-width: 460px">
        <h1 style="margin: 0; font-size: 44px; line-height: 1.1; font-weight: 800; letter-spacing: -0.02em">Selamat datang, siap melayani hari ini?</h1>
        <p style="margin: 0; font-size: 17px; opacity: 0.9">
          {{ mode === 'email' ? 'Pemilik masuk dengan email dan kata sandi. Kasir dan dapur masuk dengan PIN di perangkat yang sudah terdaftar.' : 'Pilih nama kamu lalu masukkan PIN 4 angka.' }}
        </p>
      </div>
      <div class="login-hero">
        <div class="num" style="font-size: 40px; font-weight: 700; line-height: 1">{{ clock(now) }}</div>
        <div style="font-size: 14px; opacity: 0.9; margin-top: 6px">{{ longDate(now) }}</div>
      </div>
    </section>

    <section style="display: flex; align-items: center; justify-content: center; padding: 32px 20px">
      <div v-if="mode === 'pin' && device" style="width: 100%; max-width: 400px; display: flex; flex-direction: column; gap: 24px">
        <div>
          <h2 style="margin: 0 0 4px; font-size: 22px; font-weight: 700">Masuk kasir & dapur</h2>
          <p style="margin: 0; color: var(--muted); font-size: 14px">Pilih nama, lalu ketik PIN. <span style="white-space: nowrap">Perangkat: {{ device.device.name }}</span></p>
        </div>
        <div role="radiogroup" aria-label="Pilih karyawan" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px">
          <button
            v-for="s in device.staff"
            :key="s.id"
            role="radio"
            :aria-checked="s.id === staffId"
            class="hov press"
            :style="{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', padding: '14px 8px', borderRadius: '14px', border: '2px solid ' + (s.id === staffId ? 'var(--accent)' : 'var(--border)'), background: 'var(--surface)' }"
            @click="pickStaff(s.id)"
          >
            <span :style="{ width: '44px', height: '44px', borderRadius: '999px', display: 'grid', placeItems: 'center', fontWeight: 700, background: s.id === staffId ? 'var(--accent)' : 'var(--surface-2)', color: s.id === staffId ? 'var(--on-accent)' : 'var(--text)' }">{{ s.initials }}</span>
            <span style="font-weight: 600; font-size: 14px; line-height: 1.2; text-align: center">{{ s.name.split(' ')[0] }}</span>
            <span style="font-size: 12px; color: var(--muted)">{{ roleLabel(s.role) }}</span>
          </button>
        </div>
        <div style="display: flex; flex-direction: column; align-items: center; gap: 10px">
          <div aria-label="PIN" style="display: flex; gap: 14px">
            <span
              v-for="i in 4"
              :key="i"
              :style="{ width: '16px', height: '16px', borderRadius: '999px', border: '2px solid ' + (pinMsg ? 'var(--danger)' : i <= pin.length ? 'var(--accent)' : 'var(--border)'), background: i <= pin.length ? 'var(--accent)' : 'transparent' }"
            />
          </div>
          <div role="alert" style="min-height: 20px; font-size: 13px; font-weight: 600; color: var(--danger); text-align: center">{{ pinMsg }}</div>
        </div>
        <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px">
          <button
            v-for="k in keys"
            :key="k"
            class="hov press num"
            :aria-label="k === 'C' ? 'Hapus semua' : k === '⌫' ? 'Hapus satu angka' : 'Angka ' + k"
            :style="{ height: '60px', borderRadius: '14px', border: '1px solid var(--border)', background: /\d/.test(k) ? 'var(--surface)' : 'var(--surface-2)', fontSize: k === 'C' ? '14px' : '22px', fontWeight: 600 }"
            @click="press(k)"
          >
            {{ k === 'C' ? 'Hapus' : k }}
          </button>
        </div>
        <button style="border: 0; background: transparent; color: var(--accent-text); font-weight: 600; font-size: 14px; min-height: 44px" @click="mode = 'email'">Pemilik? Masuk dengan email dan kata sandi</button>
      </div>

      <div v-else-if="mode === 'offline'" role="alert" style="width: 100%; max-width: 400px; display: flex; flex-direction: column; gap: 14px; text-align: center">
        <h2 style="margin: 0; font-size: 22px; font-weight: 700">Server belum terjangkau</h2>
        <p style="margin: 0; color: var(--muted); font-size: 14px">Perangkat ini tetap terdaftar. Layar PIN muncul lagi otomatis begitu koneksi pulih.</p>
        <button class="btn btn-primary" style="min-height: 48px" @click="loadDevice">Coba lagi sekarang</button>
        <button style="border: 0; background: transparent; color: var(--accent-text); font-weight: 600; font-size: 14px; min-height: 44px" @click="mode = 'email'">Pemilik? Masuk dengan email</button>
      </div>

      <form v-else-if="mode === 'email'" style="width: 100%; max-width: 400px; display: flex; flex-direction: column; gap: 18px" @submit.prevent="submitEmail">
        <div>
          <h2 style="margin: 0 0 4px; font-size: 22px; font-weight: 700">Masuk pemilik</h2>
          <p style="margin: 0; color: var(--muted); font-size: 14px">Khusus pemilik. Kalau perangkat ini belum terdaftar, setelah masuk perangkat ini otomatis terdaftar ke outlet kamu.</p>
        </div>
        <label class="field">Email<input v-model="email" class="input" type="email" autocomplete="username" required /></label>
        <label class="field">Kata sandi<input v-model="password" class="input" type="password" autocomplete="current-password" required /></label>
        <div role="alert" style="min-height: 20px; font-size: 13px; font-weight: 600; color: var(--danger)">{{ emailMsg }}</div>
        <button class="btn btn-primary" style="min-height: 52px; font-size: 16px" :disabled="busy">{{ busy ? 'Memeriksa…' : 'Masuk' }}</button>
        <button v-if="device && device.staff.length" type="button" style="border: 0; background: transparent; color: var(--accent-text); font-weight: 600; font-size: 14px; min-height: 44px" @click="mode = 'pin'">Kembali ke PIN kasir & dapur</button>
        <p v-else style="margin: 0; padding: 12px 14px; border-radius: 12px; background: var(--surface-2); font-size: 13px; color: var(--muted)">Kasir atau dapur? Minta pemilik membuat link aktivasi di <b>Pengaturan › Perangkat</b>, lalu buka link itu di perangkat ini.</p>
      </form>
    </section>
  </main>
</template>

<style scoped>
.login { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); min-height: 100vh; }
.login-brand { background: var(--accent); color: var(--on-accent); padding: 48px; display: flex; flex-direction: column; justify-content: space-between; gap: 32px; min-height: 100vh; }
@media (max-width: 860px) {
  .login { grid-template-columns: 1fr; }
  .login-brand { min-height: auto; padding: 28px 24px; }
  .login-hero { display: none !important; }
}
</style>
