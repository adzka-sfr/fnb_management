<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import { api } from '../lib/api';
import { clock, num, rp, shortDate } from '../lib/format';
import { useLive } from '../lib/realtime';
import type { Member, MemberSetting } from '../lib/types';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

interface Detail extends Member {
  orders: { id: string; no: string; status: string; total: number; pointsEarned: number; pointsUsed: number; createdAt: string; items: string }[];
  log: { summary: string; userName: string; createdAt: string }[];
}

const s = useSession();
const toast = useToast();
const canManage = computed(() => ['OWNER', 'MANAGER'].includes(s.me?.user.role ?? ''));
const list = ref<Member[]>([]);
const total = ref(0);
const q = ref('');
const loaded = ref(false);
const cfg = ref<MemberSetting | null>(null);
const cfgEdit = ref<MemberSetting | null>(null);
const form = ref<{ id?: string; name: string; phone: string; email: string; birthday: string; note: string } | null>(null);
const detail = ref<Detail | null>(null);
const adjust = ref<{ delta: string; note: string } | null>(null);
const busy = ref(false);

async function load() {
  try {
    const r = await api<{ total: number; members: Member[] }>(`/members?take=200&q=${encodeURIComponent(q.value.trim())}`);
    list.value = r.members;
    total.value = r.total;
    loaded.value = true;
  } catch (e) {
    toast.err((e as Error).message);
  }
}
let t: ReturnType<typeof setTimeout> | null = null;
watch(q, () => {
  if (t) clearTimeout(t);
  t = setTimeout(load, 250);
});
onMounted(async () => {
  load();
  try {
    cfg.value = await api<MemberSetting>('/members/settings');
  } catch {
    /* abaikan */
  }
});
useLive(['members'], () => {
  load();
  if (detail.value) open(detail.value.id);
});

function add() {
  form.value = { name: '', phone: '', email: '', birthday: '', note: '' };
}
function edit(m: Member) {
  form.value = { id: m.id, name: m.name, phone: m.phone, email: m.email ?? '', birthday: m.birthday ?? '', note: m.note ?? '' };
}
async function save() {
  const f = form.value!;
  busy.value = true;
  try {
    const body = { name: f.name, phone: f.phone, email: f.email || undefined, birthday: f.birthday || undefined, note: f.note || undefined };
    await api(f.id ? `/members/${f.id}` : '/members', { method: f.id ? 'PUT' : 'POST', body });
    toast.ok(f.id ? 'Member diperbarui' : 'Member ditambahkan');
    form.value = null;
    await load();
    if (detail.value && f.id === detail.value.id) open(f.id);
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = false;
  }
}
async function open(id: string) {
  try {
    detail.value = await api<Detail>(`/members/${id}`);
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function remove(m: Member) {
  if (!window.confirm(`Hapus member ${m.name}? Poinnya ikut hilang. Riwayat pesanan tetap tersimpan.`)) return;
  try {
    await api(`/members/${m.id}`, { method: 'DELETE' });
    detail.value = null;
    toast.ok('Member dihapus');
    load();
  } catch (e) {
    toast.err((e as Error).message);
  }
}
async function saveAdjust() {
  const d = detail.value!;
  const a = adjust.value!;
  busy.value = true;
  try {
    await api(`/members/${d.id}/points`, { body: { delta: parseInt(a.delta, 10) || 0, note: a.note } });
    adjust.value = null;
    toast.ok('Poin diperbarui');
    open(d.id);
    load();
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = false;
  }
}
async function saveCfg() {
  busy.value = true;
  try {
    cfg.value = await api<MemberSetting>('/members/settings', { method: 'PUT', body: cfgEdit.value });
    cfgEdit.value = null;
    toast.ok('Aturan poin disimpan');
  } catch (e) {
    toast.err((e as Error).message);
  } finally {
    busy.value = false;
  }
}
const totalPoints = computed(() => list.value.reduce((a, m) => a + m.points, 0));
</script>

<template>
  <div class="page" style="max-width: 1000px">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Member</h1>
        <p class="page-sub">Pelanggan tetap dengan poin. Kasir memasang member di keranjang, poin bertambah saat pesanan lunas, dan bisa ditukar sebagai pembayaran.</p>
      </div>
      <button class="btn btn-primary" @click="add"><Icon name="plus" :size="18" />Member</button>
    </div>

    <section v-if="cfg" class="card" style="padding: 14px 16px; display: flex; align-items: center; gap: 14px; flex-wrap: wrap">
      <span style="width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-text); flex: none"><Icon name="gift" /></span>
      <div class="num" style="flex: 1; min-width: 220px; font-size: 14px">
        <b>Aturan poin:</b>
        <template v-if="cfg.earnPer">setiap belanja {{ rp(cfg.earnPer) }} = 1 poin</template><template v-else>poin tidak diberikan</template>
        · 1 poin = {{ rp(cfg.pointValue) }} saat ditukar<template v-if="cfg.minRedeem"> · minimal tukar {{ cfg.minRedeem }} poin</template>
        <div style="font-size: 13px; color: var(--muted)">{{ num(total) }} member · {{ num(totalPoints) }} poin beredar (≈ {{ rp(totalPoints * cfg.pointValue) }})</div>
      </div>
      <button v-if="s.isOwner" class="btn" @click="cfgEdit = { ...cfg }"><Icon name="settings" :size="16" />Ubah aturan</button>
    </section>

    <label style="display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface)">
      <span style="color: var(--muted); display: inline-flex"><Icon name="search" :size="18" /></span>
      <span class="sr-only">Cari member</span>
      <input v-model="q" placeholder="Cari nama atau nomor HP…" style="flex: 1; border: 0; outline: 0; background: transparent; font-size: 15px; min-width: 0" />
    </label>

    <section class="card" style="overflow: hidden">
      <button v-for="m in list" :key="m.id" class="hov" style="width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 16px; border: 0; border-bottom: 1px solid var(--border); background: transparent; text-align: left" @click="open(m.id)">
        <span style="width: 44px; height: 44px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-text); display: grid; place-items: center; font-weight: 800; flex: none">{{ m.name.slice(0, 1).toUpperCase() }}</span>
        <span style="flex: 1; min-width: 0">
          <b style="display: block">{{ m.name }}</b>
          <span class="num" style="font-size: 13px; color: var(--muted)">{{ m.phone }} · {{ m.visits }}× datang · {{ rp(m.totalSpent) }}<template v-if="m.lastVisit"> · terakhir {{ shortDate(m.lastVisit) }}</template></span>
        </span>
        <span class="num" style="text-align: right"><b style="font-size: 20px">{{ num(m.points) }}</b><span style="display: block; font-size: 12px; color: var(--muted)">poin</span></span>
      </button>
      <p v-if="loaded && !list.length" style="margin: 0; padding: 32px 16px; text-align: center; color: var(--muted)">{{ q ? 'Member tidak ditemukan.' : 'Belum ada member. Tambahkan di sini atau langsung dari layar kasir.' }}</p>
    </section>
  </div>

  <Sheet v-if="form" :title="form.id ? 'Ubah member' : 'Member baru'" :width="440" @close="form = null">
    <form id="m-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="save">
      <label class="field">Nama<input v-model="form.name" class="input" required minlength="2" maxlength="120" /></label>
      <label class="field">Nomor HP (WhatsApp)<input v-model="form.phone" class="input num" required inputmode="tel" maxlength="20" placeholder="0812xxxxxxx" /></label>
      <label class="field">Email (opsional)<input v-model="form.email" class="input" type="email" maxlength="190" /></label>
      <label class="field">Tanggal lahir (opsional)<input v-model="form.birthday" class="input" type="date" style="max-width: 220px" /></label>
      <label class="field">Catatan (opsional)<input v-model="form.note" class="input" maxlength="255" placeholder="Mis. alergi kacang, suka less sugar" /></label>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px">
        <button class="btn" style="flex: 1" @click="form = null">Batal</button>
        <button class="btn btn-primary" form="m-form" style="flex: 2" :disabled="busy">{{ busy ? 'Menyimpan…' : 'Simpan' }}</button>
      </div>
    </template>
  </Sheet>

  <Sheet v-if="detail && !form" :title="detail.name" :subtitle="detail.phone + (detail.email ? ' · ' + detail.email : '')" :width="560" @close="detail = null">
    <div style="display: flex; flex-direction: column; gap: 14px">
      <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px">
        <div class="stat"><span>Poin</span><b class="num">{{ num(detail.points) }}</b></div>
        <div class="stat"><span>Kunjungan</span><b class="num">{{ detail.visits }}×</b></div>
        <div class="stat"><span>Total belanja</span><b class="num">{{ rp(detail.totalSpent) }}</b></div>
      </div>
      <p v-if="detail.note || detail.birthday" style="margin: 0; font-size: 14px; color: var(--muted)"><template v-if="detail.birthday">Ulang tahun {{ shortDate(detail.birthday) }}. </template>{{ detail.note }}</p>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button class="btn" @click="edit(detail)"><Icon name="edit" :size="16" />Ubah data</button>
        <button v-if="canManage" class="btn" @click="adjust = { delta: '', note: '' }"><Icon name="gift" :size="16" />Koreksi poin</button>
        <button v-if="canManage" class="btn" style="color: var(--danger)" @click="remove(detail)"><Icon name="trash" :size="16" />Hapus</button>
      </div>
      <form v-if="adjust" style="display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 12px; background: var(--surface-2)" @submit.prevent="saveAdjust">
        <label class="field">Tambah / kurangi poin (pakai minus untuk mengurangi)<input v-model="adjust.delta" class="input num" required inputmode="numeric" placeholder="Contoh: 20 atau -10" style="max-width: 200px" /></label>
        <label class="field">Alasan<input v-model="adjust.note" class="input" required minlength="3" maxlength="120" placeholder="Mis. kompensasi pesanan terlambat" /></label>
        <div style="display: flex; gap: 8px"><button type="button" class="btn" @click="adjust = null">Batal</button><button class="btn btn-primary" :disabled="busy">Simpan</button></div>
      </form>
      <h3 style="margin: 0; font-size: 14px">Riwayat pesanan</h3>
      <div v-for="o in detail.orders" :key="o.id" style="display: flex; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--border); font-size: 14px">
        <span style="flex: 1; min-width: 0">
          <b class="num">{{ o.no.slice(-4) }}</b> <span class="num" style="color: var(--muted)">{{ shortDate(o.createdAt) }} {{ clock(o.createdAt) }}</span>
          <span v-if="o.status !== 'PAID'" class="chip" style="margin-left: 6px; background: var(--surface-2); font-size: 11px">{{ o.status === 'OPEN' ? 'Belum bayar' : 'Batal' }}</span>
          <span style="display: block; font-size: 13px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ o.items }}</span>
        </span>
        <span class="num" style="text-align: right">
          <b>{{ rp(o.total) }}</b>
          <span style="display: block; font-size: 12px"><span v-if="o.pointsEarned" style="color: var(--success)">+{{ o.pointsEarned }}</span><span v-if="o.pointsUsed" style="color: var(--danger)"> −{{ o.pointsUsed }}</span></span>
        </span>
      </div>
      <p v-if="!detail.orders.length" style="margin: 0; color: var(--muted); font-size: 14px">Belum ada pesanan.</p>
      <template v-if="detail.log.length">
        <h3 style="margin: 0; font-size: 14px">Koreksi poin</h3>
        <div v-for="(l, i) in detail.log" :key="i" style="font-size: 13px; color: var(--muted)">{{ shortDate(l.createdAt) }} · {{ l.summary }} · {{ l.userName }}</div>
      </template>
    </div>
  </Sheet>

  <Sheet v-if="cfgEdit" title="Aturan poin member" :width="440" @close="cfgEdit = null">
    <form id="mc-form" style="display: flex; flex-direction: column; gap: 14px" @submit.prevent="saveCfg">
      <label class="field">Belanja berapa rupiah untuk 1 poin<input v-model.number="cfgEdit.earnPer" class="input num" type="number" min="0" step="1000" required /><span style="font-weight: 400; font-size: 13px; color: var(--muted)">Dihitung dari total yang dibayar (tidak termasuk bagian yang dibayar dengan poin). Isi 0 bila tidak memberi poin.</span></label>
      <label class="field">Nilai 1 poin saat ditukar (Rp)<input v-model.number="cfgEdit.pointValue" class="input num" type="number" min="1" required /></label>
      <label class="field">Poin minimal untuk ditukar<input v-model.number="cfgEdit.minRedeem" class="input num" type="number" min="0" required /></label>
      <p class="num" style="margin: 0; font-size: 13px; color: var(--muted)">Contoh: belanja {{ rp(100000) }} dapat {{ cfgEdit.earnPer ? Math.floor(100000 / cfgEdit.earnPer) : 0 }} poin, senilai {{ rp((cfgEdit.earnPer ? Math.floor(100000 / cfgEdit.earnPer) : 0) * (cfgEdit.pointValue || 0)) }} ({{ cfgEdit.earnPer ? (((cfgEdit.pointValue || 0) / cfgEdit.earnPer) * 100).toFixed(1) : 0 }}% kembali ke pelanggan).</p>
    </form>
    <template #footer>
      <div style="display: flex; gap: 8px">
        <button class="btn" style="flex: 1" @click="cfgEdit = null">Batal</button>
        <button class="btn btn-primary" form="mc-form" style="flex: 2" :disabled="busy">Simpan</button>
      </div>
    </template>
  </Sheet>
</template>

<style scoped>
.stat { padding: 10px 12px; border-radius: 12px; background: var(--surface-2); display: flex; flex-direction: column; gap: 2px; }
.stat span { font-size: 12px; color: var(--muted); font-weight: 700; }
.stat b { font-size: 18px; }
</style>
