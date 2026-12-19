<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api } from '../lib/api';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';
import { ROLE_LABEL } from '../lib/types';

interface Account { id: string; name: string; role: string; idleMinutes: number | null }
interface Sec { owner: number; cashier: number; kitchen: number; manager: number; waiter: number; warehouse: number; accounts: Account[] }

const s = useSession();
const toast = useToast();
const f = ref<Sec | null>(null);
const saving = ref(false);
// pengaturan khusus akun: '' = ikut peran
const custom = ref<Record<string, string>>({});
const QUICK = [0, 5, 15, 30, 60, 120];

const ROLES = [
  { key: 'cashier', role: 'CASHIER', label: 'Kasir', hint: 'Disarankan 5 sampai 15 menit supaya laci kasir tidak dipakai orang lain.' },
  { key: 'owner', role: 'OWNER', label: 'Pemilik', hint: 'Berlaku saat kamu masuk dengan email di perangkat mana pun.' },
  { key: 'manager', role: 'MANAGER', label: 'Manajer', hint: 'Manajer bisa menyetujui void dan diskon, jadi jangan dibiarkan terbuka terlalu lama.' },
  { key: 'waiter', role: 'WAITER', label: 'Pelayan', hint: 'Pelayan berpindah-pindah perangkat; 5 sampai 15 menit cukup.' },
  { key: 'kitchen', role: 'KITCHEN', label: 'Dapur', hint: 'Layar dapur biasanya dibiarkan menyala, jadi bawaannya Tidak pernah.' },
  { key: 'warehouse', role: 'WAREHOUSE', label: 'Gudang', hint: 'Untuk pencatatan stok dan bahan baku.' },
] as const;
const roleLabel = (r: string) => ROLE_LABEL[r] ?? r;
const KEY_OF: Record<string, (typeof ROLES)[number]['key']> = { OWNER: 'owner', CASHIER: 'cashier', KITCHEN: 'kitchen', MANAGER: 'manager', WAITER: 'waiter', WAREHOUSE: 'warehouse' };

function load(r: Sec) {
  f.value = r;
  custom.value = Object.fromEntries(r.accounts.map((a) => [a.id, a.idleMinutes == null ? '' : String(a.idleMinutes)]));
}
onMounted(async () => {
  try {
    load(await api<Sec>('/settings/security'));
  } catch (e) {
    toast.err((e as Error).message);
  }
});

const label = (m: number) => (m === 0 ? 'Tidak pernah' : m < 60 || m % 60 ? `${m} menit` : `${m / 60} jam`);
function roleMinutes(role: string) {
  if (!f.value) return 0;
  return f.value[KEY_OF[role] ?? 'cashier'];
}
const valid = (v: number) => Number.isInteger(v) && v >= 0 && v <= 720;
const errors = computed(() => {
  if (!f.value) return [];
  const out: string[] = [];
  for (const r of ROLES) if (!valid(Number(f.value[r.key]))) out.push(`Menit ${r.label} harus 0 sampai 720`);
  for (const a of f.value.accounts) {
    const v = custom.value[a.id];
    if (v !== '' && !valid(Number(v))) out.push(`Menit khusus ${a.name} harus 0 sampai 720`);
  }
  return out;
});

async function save() {
  if (!f.value || errors.value.length) return;
  saving.value = true;
  try {
    const overrides = Object.fromEntries(Object.entries(custom.value).map(([id, v]) => [id, v === '' ? null : Number(v)]));
    load(await api<Sec>('/settings/security', { method: 'PUT', body: { ...Object.fromEntries(ROLES.map((r) => [r.key, Number(f.value![r.key])])), overrides } }));
    await s.loadMe();
    toast.ok('Pengaturan keamanan disimpan. Berlaku saat akun masuk berikutnya atau saat layar dimuat ulang.');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page" style="max-width: 860px">
    <div>
      <h1 class="page-title">Keamanan</h1>
      <p class="page-sub">Keluar otomatis saat perangkat tidak disentuh. Atur per peran, lalu kalau perlu atur khusus untuk akun tertentu. 30 detik sebelum keluar muncul peringatan.</p>
    </div>

    <form v-if="f" style="display: flex; flex-direction: column; gap: 16px" @submit.prevent="save">
      <section class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 18px">
        <h2 style="margin: 0; font-size: 16px; font-weight: 700">Per peran</h2>
        <div v-for="r in ROLES" :key="r.key" style="display: flex; flex-direction: column; gap: 8px; padding-bottom: 16px; border-bottom: 1px solid var(--border)">
          <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px">
            <div>
              <div style="font-weight: 700">{{ r.label }}</div>
              <div style="font-size: 13px; color: var(--muted)">{{ r.hint }}</div>
            </div>
            <label style="display: inline-flex; align-items: center; gap: 8px; font-weight: 600">
              <input v-model.number="f[r.key]" class="input num" type="number" min="0" max="720" step="1" inputmode="numeric" style="width: 96px; text-align: right" :aria-label="'Menit keluar otomatis ' + r.label" />
              menit
            </label>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 8px">
            <button v-for="m in QUICK" :key="m" type="button" class="press" :aria-pressed="f[r.key] === m" :style="{ minHeight: '40px', padding: '0 12px', borderRadius: '10px', border: '2px solid ' + (f[r.key] === m ? 'var(--accent)' : 'var(--border)'), background: f[r.key] === m ? 'var(--accent-soft)' : 'var(--surface)', fontWeight: 600, fontSize: '13px' }" @click="f[r.key] = m">{{ label(m) }}</button>
          </div>
        </div>
        <p style="margin: 0; font-size: 13px; color: var(--muted)">Isi 0 untuk tidak pernah keluar otomatis. Maksimal 720 menit (12 jam).</p>
      </section>

      <section class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 12px">
        <div>
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Khusus per akun</h2>
          <p style="margin: 4px 0 0; font-size: 13px; color: var(--muted)">Kosongkan untuk ikut pengaturan peran. Contoh: kasir senior boleh 60 menit, kasir baru 5 menit.</p>
        </div>
        <div v-for="a in f.accounts" :key="a.id" style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 0; border-top: 1px solid var(--border)">
          <div>
            <div style="font-weight: 600">{{ a.name }}</div>
            <div style="font-size: 13px; color: var(--muted)">
              {{ roleLabel(a.role) }} · berlaku:
              <b>{{ label(custom[a.id] === '' ? roleMinutes(a.role) : Number(custom[a.id])) }}</b>
              <template v-if="custom[a.id] === ''"> (ikut peran)</template>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 8px">
            <input v-model="custom[a.id]" class="input num" type="number" min="0" max="720" step="1" inputmode="numeric" placeholder="Ikut peran" style="width: 120px; text-align: right" :aria-label="'Menit khusus ' + a.name" />
            <span style="font-weight: 600">menit</span>
            <button v-if="custom[a.id] !== ''" type="button" class="btn" style="min-height: 40px; padding: 0 10px; font-size: 13px" @click="custom[a.id] = ''">Ikut peran</button>
          </div>
        </div>
      </section>

      <div v-if="errors.length" role="alert" style="color: var(--danger); font-weight: 600; font-size: 14px">{{ errors[0] }}</div>
      <div style="display: flex; justify-content: flex-end"><button class="btn btn-primary" :disabled="saving || errors.length > 0">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button></div>
    </form>
  </div>
</template>
