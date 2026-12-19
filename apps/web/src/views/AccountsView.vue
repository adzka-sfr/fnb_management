<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import { api } from '../lib/api';
import { clock } from '../lib/format';
import { useNotif } from '../stores/notif';
import { useToast } from '../stores/toast';

type StaffRole = 'CASHIER' | 'MANAGER' | 'WAITER' | 'KITCHEN' | 'WAREHOUSE';
interface Account { id: string; name: string; initials: string; role: 'OWNER' | StaffRole; email: string | null; active: boolean; locked: boolean; lockedUntil: string | null; failedPinCount: number }
const toast = useToast();
const notif = useNotif();
const list = ref<Account[]>([]);
async function load() {
  try {
    list.value = await api<Account[]>('/accounts');
  } catch (e) {
    toast.err((e as Error).message);
  }
}
onMounted(load);
const timer = setInterval(load, 30000); // status kunci ikut berubah tanpa muat ulang
onBeforeUnmount(() => clearInterval(timer));

const roleText: Record<string, string> = { OWNER: 'Pemilik', CASHIER: 'Kasir', KITCHEN: 'Dapur', MANAGER: 'Manajer', WAITER: 'Pelayan', WAREHOUSE: 'Gudang' };
const ROLES: { id: StaffRole; hint: string }[] = [
  { id: 'CASHIER', hint: 'Kasir, pesanan, kas & shift' },
  { id: 'MANAGER', hint: 'Menyetujui void/diskon dengan PIN, laporan, menu' },
  { id: 'WAITER', hint: 'Ambil pesanan, meja, antar pesanan' },
  { id: 'KITCHEN', hint: 'Layar dapur dan stok' },
  { id: 'WAREHOUSE', hint: 'Stok menu dan bahan baku' },
];

async function unlock(a: Account) {
  try {
    await api(`/accounts/${a.id}/unlock`, { body: {} });
    toast.ok(`Kunci ${a.name} dibuka. Sekarang bisa masuk dengan PIN.`);
    await load();
    notif.refresh();
  } catch (e) {
    toast.err((e as Error).message);
  }
}

interface Form { id?: string; name: string; role: StaffRole; pin: string; active: boolean }
const form = ref<Form | null>(null);
const saving = ref(false);
function add(role: StaffRole = 'CASHIER') {
  form.value = { name: '', role, pin: '', active: true };
}
function edit(a: Account) {
  if (a.role === 'OWNER') return;
  form.value = { id: a.id, name: a.name, role: a.role, pin: '', active: a.active };
}
async function save() {
  const f = form.value!;
  if (!f.id && !/^\d{4}$/.test(f.pin)) return toast.err('PIN berupa 4 angka');
  if (f.id && f.pin && !/^\d{4}$/.test(f.pin)) return toast.err('PIN berupa 4 angka');
  saving.value = true;
  try {
    if (f.id) await api(`/accounts/${f.id}`, { method: 'PATCH', body: { name: f.name, role: f.role, active: f.active, ...(f.pin ? { pin: f.pin } : {}) } });
    else await api('/accounts', { body: { name: f.name, role: f.role, pin: f.pin } });
    toast.ok('Akun disimpan');
    form.value = null;
    await load();
    notif.refresh();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page" style="max-width: 900px">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Akun karyawan</h1>
        <p class="page-sub">Kasir, manajer, pelayan, dapur, dan gudang masuk dengan PIN. PIN manajer juga dipakai untuk menyetujui void, diskon, dan kas keluar. Buka kunci akun yang salah PIN, ganti PIN, atau nonaktifkan akun.</p>
      </div>
      <div style="display: flex; gap: 8px">
        <button class="btn btn-primary" @click="add('CASHIER')"><Icon name="plus" :size="18" />Akun karyawan</button>
      </div>
    </div>

    <section class="card" style="overflow: hidden">
      <div v-for="a in list" :key="a.id" style="display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-bottom: 1px solid var(--border); flex-wrap: wrap" :style="{ opacity: a.active ? 1 : 0.55 }">
        <span :style="{ width: '44px', height: '44px', borderRadius: '999px', display: 'grid', placeItems: 'center', fontWeight: 700, flex: 'none', background: a.locked ? 'var(--danger)' : 'var(--surface-2)', color: a.locked ? '#fff' : 'var(--text)' }">{{ a.initials }}</span>
        <div style="flex: 1; min-width: 180px">
          <div style="font-weight: 700">{{ a.name }} <span class="chip" style="background: var(--surface-2); margin-left: 4px">{{ roleText[a.role] }}</span><span v-if="!a.active" class="chip" style="background: var(--surface-2); margin-left: 4px">Nonaktif</span></div>
          <div v-if="a.role === 'OWNER'" style="font-size: 13px; color: var(--muted)">Masuk dengan email {{ a.email }} dan kata sandi</div>
          <div v-else-if="a.locked" class="num" style="font-size: 13px; font-weight: 600; color: var(--danger)">Terkunci karena PIN salah 5 kali, terbuka sendiri pukul {{ clock(a.lockedUntil!) }}</div>
          <div v-else-if="a.failedPinCount" style="font-size: 13px; color: var(--warn)">PIN salah {{ a.failedPinCount }} kali</div>
          <div v-else style="font-size: 13px; color: var(--muted)">Masuk dengan PIN 4 angka</div>
        </div>
        <div v-if="a.role !== 'OWNER'" style="display: flex; gap: 8px">
          <button v-if="a.locked" class="btn btn-primary" @click="unlock(a)"><Icon name="unlock" :size="18" />Buka kunci</button>
          <button class="btn" @click="edit(a)"><Icon name="edit" :size="18" />Ubah</button>
        </div>
      </div>
      <p v-if="!list.length" style="margin: 0; padding: 28px 16px; text-align: center; color: var(--muted)">Memuat…</p>
    </section>
  </div>

  <Sheet v-if="form" :title="form.id ? 'Ubah akun' : 'Akun karyawan baru'" :width="440" @close="form = null">
    <form id="acc-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="save">
      <label class="field">Nama<input v-model="form.name" class="input" required maxlength="120" /></label>
      <div class="field">
        Peran
        <div role="radiogroup" aria-label="Peran" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px">
          <button v-for="r in ROLES" :key="r.id" type="button" role="radio" :aria-checked="form.role === r.id" :style="{ minHeight: '56px', padding: '8px 12px', borderRadius: '12px', border: '2px solid ' + (form.role === r.id ? 'var(--accent)' : 'var(--border)'), background: form.role === r.id ? 'var(--accent-soft)' : 'var(--surface)', textAlign: 'left', fontWeight: 600, fontSize: '14px' }" @click="form.role = r.id">
            {{ roleText[r.id] }}<br /><span style="font-weight: 500; font-size: 12px; color: var(--muted)">{{ r.hint }}</span>
          </button>
        </div>
      </div>
      <label class="field">{{ form.id ? 'PIN baru (kosongkan jika tidak diganti)' : 'PIN 4 angka' }}<input v-model="form.pin" class="input num" inputmode="numeric" maxlength="4" pattern="\d{4}" :required="!form.id" autocomplete="off" /></label>
      <label v-if="form.id" style="display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 600"><input v-model="form.active" type="checkbox" style="width: 20px; height: 20px" />Akun aktif (bisa masuk)</label>
      <p v-if="form.id" style="margin: 0; font-size: 13px; color: var(--muted)">Mengganti PIN juga membuka kunci akun.</p>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <button class="btn" @click="form = null">Batal</button>
        <button class="btn btn-primary" type="submit" form="acc-form" :disabled="saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button>
      </div>
    </template>
  </Sheet>
</template>
