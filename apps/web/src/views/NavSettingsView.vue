<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Icon from '../components/Icon.vue';
import Toggle from '../components/Toggle.vue';
import { api } from '../lib/api';
import type { NavItem } from '../lib/types';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

interface Node { id: string; label: string; icon: string; lock: boolean; ownerOnly: boolean; kids?: { id: string; label: string; icon: string; lock: boolean }[] }
interface Cfg { order: string[]; hidden: Record<string, boolean>; roleAllow: Record<string, Record<string, boolean>>; bottomPick: string[] }
interface Payload { nodes: Node[]; config: Cfg; roles: { id: string; label: string }[]; preview: Record<string, { tree: NavItem[]; bottom: string[] }> }

const s = useSession();
const toast = useToast();
const data = ref<Payload | null>(null);
const previewRole = ref('kasir');
/** peran karyawan yang hak aksesnya sedang diatur */
const role = ref('kasir');
const roleName = computed(() => data.value?.roles.find((r) => r.id === role.value)?.label ?? 'Kasir');
const allow = computed(() => cfg.value.roleAllow[role.value] ?? {});
const pickMsg = ref('');

async function load() {
  data.value = await api<Payload>('/settings/navigation');
}
onMounted(() => load().catch((e) => toast.err(e.message)));

async function save(cfg: Cfg) {
  const prev = data.value!.config;
  data.value!.config = cfg;
  try {
    data.value = await api<Payload>('/settings/navigation', { method: 'PUT', body: cfg });
    await s.loadMe(); // menu samping ikut berubah
  } catch (e) {
    data.value!.config = prev;
    toast.err((e as Error).message);
  }
}

const nodes = computed(() => {
  const d = data.value;
  if (!d) return [];
  return d.config.order.map((id) => d.nodes.find((n) => n.id === id)).filter((n): n is Node => !!n);
});
const cfg = computed(() => data.value!.config);
function toggleHidden(id: string) {
  save({ ...cfg.value, hidden: { ...cfg.value.hidden, [id]: !cfg.value.hidden[id] } });
}
function toggleRole(id: string) {
  save({ ...cfg.value, roleAllow: { ...cfg.value.roleAllow, [role.value]: { ...allow.value, [id]: !allow.value[id] } } });
}
function move(id: string, dir: number) {
  const visibleIds = nodes.value.map((n) => n.id);
  const i = visibleIds.indexOf(id);
  const j = i + dir;
  if (j < 0 || j >= visibleIds.length) return;
  const order = [...cfg.value.order];
  const a = order.indexOf(visibleIds[i]);
  const b = order.indexOf(visibleIds[j]);
  [order[a], order[b]] = [order[b], order[a]];
  save({ ...cfg.value, order });
}

const candidates = computed(() => nodes.value.flatMap((n) => (n.kids ? n.kids : [n])).filter((l) => l.id !== 'theme'));
function pick(id: string) {
  const cur = cfg.value.bottomPick;
  pickMsg.value = '';
  if (cur.includes(id)) {
    if (cur.length > 1) save({ ...cfg.value, bottomPick: cur.filter((x) => x !== id) });
  } else if (cur.length >= 4) pickMsg.value = 'Maksimal 4 menu. Lepas salah satu dulu.';
  else save({ ...cfg.value, bottomPick: [...cur, id] });
}
const preview = computed(() => {
  const p = data.value?.preview[previewRole.value];
  if (!p) return [];
  const leaves = p.tree.flatMap((m) => (m.kids ? m.kids : [m]));
  return p.bottom.map((id) => leaves.find((l) => l.id === id)).filter((x): x is NavItem => !!x);
});
const previewNote = computed(() => {
  const missing = cfg.value.bottomPick.filter((id) => !preview.value.some((l) => l.id === id)).map((id) => candidates.value.find((c) => c.id === id)?.label ?? id);
  return missing.length ? `${previewRole.value === 'owner' ? 'Pemilik' : (data.value?.roles.find((r) => r.id === previewRole.value)?.label ?? '')} tidak punya akses ke ${missing.join(', ')}, jadi tempatnya diisi menu berikutnya.` : 'Menu lain yang boleh dibuka ada di Lainnya.';
});
</script>

<template>
  <div class="page" style="max-width: 1200px">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Menu & hak akses</h1>
        <p class="page-sub">Atur menu yang tampil, urutannya, menu di bar bawah HP, dan menu yang boleh dibuka tiap peran (kasir, manajer, pelayan, dapur, gudang).</p>
      </div>
      <span class="badge-soft">Khusus pemilik</span>
    </div>
    <div v-if="data" class="sum-cols">
      <section class="card" style="overflow: hidden">
        <div style="padding: 16px 16px 10px">
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Menu dan hak akses</h2>
          <p style="margin: 4px 0 0; font-size: 13px; color: var(--muted)">Pemilik selalu bisa membuka semua menu yang tampil. Hanya menu yang aktif di paket outlet yang muncul di sini. Perubahan langsung tersimpan.</p>
          <div role="radiogroup" aria-label="Atur akses untuk peran" style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px">
            <span style="font-size: 13px; font-weight: 700; align-self: center; margin-right: 4px">Atur akses untuk</span>
            <button v-for="r in data.roles" :key="r.id" role="radio" :aria-checked="role === r.id" class="press" :style="{ minHeight: '40px', padding: '0 14px', borderRadius: '999px', border: '1.5px solid ' + (role === r.id ? 'var(--accent)' : 'var(--border)'), background: role === r.id ? 'var(--accent)' : 'var(--surface)', color: role === r.id ? 'var(--on-accent)' : 'var(--text)', fontWeight: 700, fontSize: '13px' }" @click="role = r.id; previewRole = r.id">{{ r.label }}</button>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 10px; padding: 8px 16px; font-size: 12px; font-weight: 600; color: var(--muted); border-top: 1px solid var(--border)">
          <span style="flex: 1">Menu</span><span style="width: 52px; text-align: center">Tampil</span><span style="width: 60px; text-align: center; color: var(--accent-text)">{{ roleName }}</span><span style="width: 84px; text-align: center">Urutan</span>
        </div>
        <template v-for="(n, i) in nodes" :key="n.id">
          <div style="display: flex; align-items: center; gap: 10px; padding: 4px 16px; border-top: 1px solid var(--border)">
            <span class="hide-mobile" style="display: inline-flex; color: var(--muted)"><Icon :name="n.icon" /></span>
            <div style="flex: 1; min-width: 0; padding: 6px 0">
              <div style="font-weight: 700; font-size: 14px">{{ n.label }}</div>
              <div style="font-size: 12px; color: var(--muted)">{{ n.ownerOnly && n.lock ? 'Khusus pemilik · wajib tampil' : n.ownerOnly ? 'Khusus pemilik' : n.lock ? 'Wajib tampil' : n.kids ? 'Grup: ' + n.kids.map((k) => k.label).join(', ') : '' }}</div>
            </div>
            <Toggle :model-value="!cfg.hidden[n.id]" :disabled="n.lock" :label="'Tampilkan ' + n.label" @update:model-value="toggleHidden(n.id)" />
            <span style="width: 60px; display: flex; justify-content: center"><Toggle :model-value="!n.ownerOnly && !!allow[n.id]" :disabled="n.ownerOnly || (n.lock && n.id !== 'pos')" :label="roleName + ' boleh membuka ' + n.label" @update:model-value="toggleRole(n.id)" /></span>
            <span style="width: 84px; display: flex; gap: 4px; justify-content: center; flex: none">
              <button class="icon-btn hov" style="width: 40px; height: 40px; border-radius: 10px" :disabled="i === 0" :style="{ opacity: i === 0 ? 0.35 : 1 }" :aria-label="'Naikkan ' + n.label" @click="move(n.id, -1)"><Icon name="up" :size="18" /></button>
              <button class="icon-btn hov" style="width: 40px; height: 40px; border-radius: 10px" :disabled="i === nodes.length - 1" :style="{ opacity: i === nodes.length - 1 ? 0.35 : 1 }" :aria-label="'Turunkan ' + n.label" @click="move(n.id, 1)"><Icon name="down" :size="18" /></button>
            </span>
          </div>
          <div v-for="k in n.kids ?? []" :key="k.id" style="display: flex; align-items: center; gap: 10px; padding: 4px 16px 4px 40px; border-top: 1px solid var(--border); background: var(--surface-2)">
            <span class="hide-mobile" style="display: inline-flex; color: var(--muted)"><Icon :name="k.icon" /></span>
            <div style="flex: 1; min-width: 0; padding: 6px 0">
              <div style="font-weight: 500; font-size: 14px">{{ k.label }}</div>
              <div style="font-size: 12px; color: var(--muted)">{{ n.ownerOnly ? 'Khusus pemilik' : '' }}</div>
            </div>
            <Toggle :model-value="!cfg.hidden[k.id]" :disabled="k.lock" :label="'Tampilkan ' + k.label" @update:model-value="toggleHidden(k.id)" />
            <span style="width: 60px; display: flex; justify-content: center"><Toggle :model-value="!n.ownerOnly && !!allow[k.id]" :disabled="n.ownerOnly" :label="roleName + ' boleh membuka ' + k.label" @update:model-value="toggleRole(k.id)" /></span>
            <span style="width: 84px; flex: none" />
          </div>
        </template>
      </section>

      <section class="card" style="padding: 16px; display: flex; flex-direction: column; gap: 14px">
        <div>
          <h2 style="margin: 0; font-size: 16px; font-weight: 700">Bar bawah di HP</h2>
          <p style="margin: 4px 0 0; font-size: 13px; color: var(--muted)">Pilih 4 menu yang paling sering dipakai. Menu lain tetap ada di tombol Lainnya.</p>
        </div>
        <div class="num" style="font-size: 13px; font-weight: 700">{{ cfg.bottomPick.length }} dari 4 dipilih</div>
        <div style="display: flex; flex-wrap: wrap; gap: 8px">
          <button v-for="c in candidates" :key="c.id" class="press" :aria-pressed="cfg.bottomPick.includes(c.id)" :style="{ minHeight: '40px', padding: '0 14px', borderRadius: '999px', border: '2px solid ' + (cfg.bottomPick.includes(c.id) ? 'var(--accent)' : 'var(--border)'), background: cfg.bottomPick.includes(c.id) ? 'var(--accent-soft)' : 'var(--surface)', color: cfg.bottomPick.includes(c.id) ? 'var(--accent-text)' : 'var(--text)', fontWeight: 600, fontSize: '13px' }" @click="pick(c.id)">{{ c.label }}</button>
        </div>
        <div role="alert" style="min-height: 18px; font-size: 13px; font-weight: 600; color: var(--danger)">{{ pickMsg }}</div>
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap">
          <span style="font-size: 13px; font-weight: 700">Pratinjau sebagai</span>
          <select v-model="previewRole" class="input" aria-label="Pratinjau sebagai" style="width: auto; min-height: 40px">
            <option value="owner">Pemilik</option>
            <option v-for="r in data.roles" :key="r.id" :value="r.id">{{ r.label }}</option>
          </select>
        </div>
        <div aria-label="Pratinjau layar HP" style="align-self: center; width: 280px; border-radius: 32px; border: 8px solid var(--text); background: var(--bg); overflow: hidden; display: flex; flex-direction: column">
          <div style="padding: 14px 14px 10px; display: flex; flex-direction: column; gap: 8px">
            <div style="height: 14px; width: 55%; border-radius: 6px; background: var(--border)" />
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
              <div v-for="i in 4" :key="i" style="height: 70px; border-radius: 12px; background: var(--surface)" />
            </div>
          </div>
          <div style="display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 2px; padding: 6px 4px 10px; background: var(--surface); border-top: 1px solid var(--border)">
            <span v-for="(b, i) in preview" :key="b.id" :style="{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', padding: '6px 0', borderRadius: '10px', fontSize: '10px', fontWeight: 600, color: i === 0 ? 'var(--accent-text)' : 'var(--muted)', background: i === 0 ? 'var(--accent-soft)' : 'transparent', minWidth: 0 }"><Icon :name="b.icon" :size="18" /><span style="max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ b.label }}</span></span>
            <span style="display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 6px 0; font-size: 10px; font-weight: 600; color: var(--muted)"><Icon name="more" :size="18" />Lainnya</span>
          </div>
        </div>
        <p style="margin: 0; font-size: 12px; color: var(--muted); text-align: center">{{ previewNote }}</p>
      </section>
    </div>
  </div>
</template>
