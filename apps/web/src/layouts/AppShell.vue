<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Icon from '../components/Icon.vue';
import { clock, longDate, rp } from '../lib/format';
import { ROLE_LABEL, type NavItem } from '../lib/types';
import { ROUTE_OF } from '../router';
import { useSession } from '../stores/session';
import { useCart } from '../stores/cart';
import { useNotif } from '../stores/notif';
import { useToast } from '../stores/toast';
import { api } from '../lib/api';
import { connectRealtime, disconnectRealtime, live, useLive } from '../lib/realtime';

const s = useSession();
const cart = useCart();
const route = useRoute();
const router = useRouter();

const wide = ref(localStorage.getItem('fnb.railWide') === '1');
watch(wide, (v) => localStorage.setItem('fnb.railWide', v ? '1' : '0'));
const openGroups = ref<Record<string, boolean>>({ settings: true, catalog: true, inventory: true });
const showMore = ref(false);
const showNotif = ref(false);
const now = ref(new Date());
const timer = setInterval(() => (now.value = new Date()), 30000);
onBeforeUnmount(() => clearInterval(timer));

const current = computed(() => (route.meta.menu as string | undefined) ?? (route.params.id as string | undefined) ?? '');
const first = computed(() => s.me!.user.name.split(' ')[0]);
const roleLabel = computed(() => ROLE_LABEL[s.me!.user.role] ?? s.me!.user.role);
const brand = computed(() => (s.me?.outlet?.name ?? 'Kasir').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());

function go(id: string) {
  showMore.value = false;
  showNotif.value = false;
  router.push(ROUTE_OF[id] ? { name: ROUTE_OF[id] } : { name: 'soon', params: { id } });
}
function clickTop(m: NavItem) {
  if (m.kids) {
    if (!wide.value) {
      wide.value = true;
      openGroups.value[m.id] = true;
    } else openGroups.value[m.id] = !openGroups.value[m.id];
  } else go(m.id);
}
const act = (on: boolean) => ({ background: on ? 'var(--accent-soft)' : 'transparent', color: on ? 'var(--accent-text)' : 'var(--muted)' });

const bottomItems = computed(() => s.me!.bottom.map((id) => s.leaves.find((l) => l.id === id)).filter((x): x is NavItem => !!x));
const sheetSections = computed(() => {
  const inBottom = (id: string) => s.me!.bottom.includes(id);
  const loose: NavItem[] = [];
  const out: { title: string; items: NavItem[] }[] = [];
  for (const m of s.me!.nav) {
    if (m.kids) {
      const items = m.kids.filter((k) => !inBottom(k.id));
      if (items.length) out.push({ title: m.label, items });
    } else if (!inBottom(m.id)) loose.push(m);
  }
  if (loose.length) out.unshift({ title: 'Menu', items: loose });
  return out;
});
const moreOn = computed(() => showMore.value || !s.me!.bottom.includes(current.value));

// Notifikasi: pesanan belum dibayar hari ini + akun terkunci (pemilik). Diperbarui langsung setelah transaksi.
const notif = useNotif();
const toast = useToast();
const showBell = computed(() => s.canOpen('orders') || s.canOpen('accounts') || s.canOpen('pos') || s.canOpen('ingredients'));
const notifCount = computed(() => notif.openOrders.length + notif.lockedStaff.length + notif.readyOrders.length + notif.lowIngredients.length + notif.tableRequests.length);
watch(() => route.fullPath, () => showBell.value && notif.refresh(), { immediate: true });
// realtime: lonceng diperbarui begitu ada kabar dari perangkat lain; polling 20 dtk sebagai cadangan
connectRealtime();
useLive(['notif', 'orders', 'ingredients', 'requests'], () => showBell.value && notif.refresh());
async function markServed(id: string) {
  try {
    await api(`/orders/${id}/served`, { body: {} });
    notif.refresh();
  } catch (e) {
    toast.err((e as Error).message);
  }
}
const minsLeft = (iso: string) => Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 60000));

function logout() {
  disconnectRealtime();
  cart.clear();
  notif.clear();
  s.logout();
  router.replace({ name: 'login' });
}

// Keluar otomatis bila perangkat tidak dipakai. Menitnya diatur pemilik di Pengaturan > Keamanan,
// per peran (pemilik/kasir/dapur) atau khusus per akun; 0 = tidak pernah.
const idleMs = computed(() => (s.me?.security?.idleMinutes ?? 0) * 60000);
let lastActive = Date.now();
const idleWarn = ref(0); // detik tersisa sebelum keluar; 0 = tidak tampil
const markActive = () => {
  lastActive = Date.now();
  if (idleWarn.value) idleWarn.value = 0;
};
const ACT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'mousemove'] as const;
ACT_EVENTS.forEach((e) => window.addEventListener(e, markActive, { passive: true }));
const idleTimer = setInterval(() => {
  if (!idleMs.value) return;
  const left = idleMs.value - (Date.now() - lastActive);
  if (left <= 0) {
    toast.ok('Keluar otomatis karena perangkat tidak dipakai');
    logout();
  } else if (left <= 30000) idleWarn.value = Math.ceil(left / 1000);
}, 1000);
onBeforeUnmount(() => {
  clearInterval(idleTimer);
  ACT_EVENTS.forEach((e) => window.removeEventListener(e, markActive));
});
</script>

<template>
  <div v-if="s.me" class="shell">
    <nav class="rail" :class="{ 'is-wide': wide }" aria-label="Menu utama">
      <div class="rail-top">
        <div style="width: 44px; height: 44px; border-radius: 12px; background: var(--accent); color: var(--on-accent); display: grid; place-items: center; font-weight: 800; font-size: 15px; flex: none">{{ brand }}</div>
        <button class="hov press" :aria-label="wide ? 'Ciutkan menu' : 'Lebarkan menu'" :aria-expanded="wide" style="width: 40px; height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface); color: var(--muted); display: grid; place-items: center" @click="wide = !wide">
          <Icon :name="wide ? 'collapse' : 'expand'" :size="18" />
        </button>
      </div>
      <template v-for="m in s.me!.nav" :key="m.id">
        <button
          class="navbtn"
          :title="m.label"
          :aria-current="!m.kids && current === m.id ? 'page' : undefined"
          :style="{
            ...act(!m.kids ? current === m.id : !!m.kids.some((k) => k.id === current) && !(wide && openGroups[m.id])),
            color: (!m.kids ? current === m.id : m.kids.some((k) => k.id === current)) ? 'var(--accent-text)' : 'var(--muted)',
          }"
          @click="clickTop(m)"
        >
          <Icon :name="m.icon" :size="22" /><span>{{ m.label }}</span>
          <svg v-if="m.kids" class="navchev" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" :style="{ transform: openGroups[m.id] ? 'rotate(90deg)' : 'none' }"><path d="M9 6l6 6-6 6" /></svg>
        </button>
        <div v-if="m.kids && wide && openGroups[m.id]" style="display: flex; flex-direction: column; gap: 2px; width: 100%; flex: none">
          <button v-for="k in m.kids" :key="k.id" class="navkid" :aria-current="current === k.id ? 'page' : undefined" :style="act(current === k.id)" @click="go(k.id)">{{ k.label }}</button>
        </div>
      </template>
    </nav>

    <div class="main">
      <header style="position: sticky; top: 0; z-index: 25; display: flex; align-items: center; gap: 12px; padding: 10px 20px; background: var(--surface); border-bottom: 1px solid var(--border); min-height: 65px">
        <div class="show-mobile" style="width: 36px; height: 36px; border-radius: 10px; background: var(--accent); color: var(--on-accent); align-items: center; justify-content: center; font-weight: 800; font-size: 14px; flex: none">{{ brand }}</div>
        <div style="line-height: 1.25; min-width: 0">
          <div style="font-weight: 700; font-size: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ s.me!.outlet?.name }}</div>
          <div class="hide-mobile" style="font-size: 13px; color: var(--muted)">Kode outlet {{ s.me!.outlet?.code }}</div>
        </div>
        <div style="flex: 1" />
        <div class="hide-mobile num" style="font-size: 14px; color: var(--muted)">{{ longDate(now) }} · {{ clock(now) }}</div>
        <component :is="s.canOpen('profile') ? 'button' : 'div'" :class="{ 'hov': s.canOpen('profile') }" :aria-label="s.canOpen('profile') ? 'Profil & keamanan' : undefined" style="display: flex; align-items: center; gap: 8px; padding: 4px 12px 4px 4px; border-radius: 999px; background: var(--surface-2); min-width: 0; border: 1px solid transparent; text-align: left" @click="s.canOpen('profile') && go('profile')">
          <span style="width: 34px; height: 34px; border-radius: 999px; background: var(--accent); color: var(--on-accent); display: grid; place-items: center; font-weight: 700; font-size: 13px; flex: none">{{ s.me!.user.initials }}</span>
          <div style="line-height: 1.2; min-width: 0">
            <div class="hide-mobile" style="font-size: 11px; color: var(--muted)">Bertugas</div>
            <div style="font-weight: 600; font-size: 14px; white-space: nowrap">{{ first }} <span class="hide-mobile" style="font-weight: 500; color: var(--muted)">· {{ roleLabel }}</span></div>
          </div>
        </component>
        <div v-if="showBell" style="position: relative">
          <button class="icon-btn hov press" style="position: relative" :aria-label="'Notifikasi, ' + notifCount + ' baru'" :aria-expanded="showNotif" @click="showNotif = !showNotif; showNotif && notif.refresh()">
            <Icon name="bell" />
            <span v-if="notifCount" class="num" style="position: absolute; top: -6px; right: -6px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 999px; background: var(--danger); color: #fff; font-size: 11px; font-weight: 700; display: grid; place-items: center">{{ notifCount }}</span>
          </button>
          <div v-if="showNotif" role="dialog" aria-label="Notifikasi" style="position: absolute; top: 52px; right: 0; z-index: 45; width: 340px; max-width: calc(100vw - 32px); max-height: 70vh; overflow-y: auto; background: var(--surface); border: 1px solid var(--border); border-radius: 16px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18)">
            <div style="padding: 14px 16px; border-bottom: 1px solid var(--border); font-weight: 700; display: flex; align-items: center; justify-content: space-between; gap: 8px">
              Notifikasi
              <span :title="live ? 'Tersambung langsung: kabar dari perangkat lain muncul seketika' : 'Mencoba menyambung; sementara diperbarui tiap 20 detik'" style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: var(--muted)">
                <span :style="{ width: '8px', height: '8px', borderRadius: '999px', background: live ? 'var(--success)' : 'var(--warn)' }" />{{ live ? 'Langsung' : 'Menyambung…' }}
              </span>
            </div>
            <button v-for="t in notif.tableRequests" :key="t.id" style="width: 100%; text-align: left; display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; border: 0; border-bottom: 1px solid var(--border); background: color-mix(in srgb, var(--accent) 8%, var(--surface))" @click="go('selforder')">
              <span style="width: 10px; height: 10px; border-radius: 999px; margin-top: 6px; flex: none; background: var(--accent)" />
              <span style="display: flex; flex-direction: column; gap: 2px">
                <span style="font-weight: 600; font-size: 14px">Meja {{ t.tableName }}: {{ t.type === 'ORDER' ? 'pesanan baru' : t.type === 'PAYMENT' ? 'bukti bayar' : (t.note ?? 'panggil pelayan') }}</span>
                <span class="num" style="font-size: 13px; color: var(--muted)">{{ clock(new Date(t.createdAt)) }}<template v-if="t.total"> · {{ rp(t.total) }}</template> · ketuk untuk menangani</span>
              </span>
            </button>
            <div v-for="o in notif.readyOrders" :key="o.id" style="display: flex; gap: 12px; align-items: center; padding: 12px 16px; border-bottom: 1px solid var(--border); background: color-mix(in srgb, var(--success) 8%, var(--surface))">
              <span style="width: 10px; height: 10px; border-radius: 999px; flex: none; background: var(--success)" />
              <span style="display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0">
                <span style="font-weight: 600; font-size: 14px">{{ o.no }} siap diantar</span>
                <span class="num" style="font-size: 13px; color: var(--muted)">{{ o.type === 'DINE_IN' ? 'Meja ' + o.tableNo : 'Take away' }} · selesai {{ clock(new Date(o.kitchenDoneAt)) }}</span>
              </span>
              <button class="btn" style="min-height: 36px; padding: 0 12px; font-size: 13px" @click="markServed(o.id)">Sudah diantar</button>
            </div>
            <button v-for="l in notif.lockedStaff" :key="l.id" style="width: 100%; text-align: left; display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; border: 0; border-bottom: 1px solid var(--border); background: transparent" @click="go('accounts')">
              <span style="width: 10px; height: 10px; border-radius: 999px; margin-top: 6px; flex: none; background: var(--danger)" />
              <span style="display: flex; flex-direction: column; gap: 2px">
                <span style="font-weight: 600; font-size: 14px">{{ l.name }} terkunci (PIN salah)</span>
                <span class="num" style="font-size: 13px; color: var(--muted)">Terbuka sendiri {{ minsLeft(l.pinLockedUntil) }} menit lagi · ketuk untuk buka kunci</span>
              </span>
            </button>
            <button v-for="o in notif.openOrders.slice(0, 8)" :key="o.id" style="width: 100%; text-align: left; display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; border: 0; border-bottom: 1px solid var(--border); background: transparent" @click="go('orders')">
              <span style="width: 10px; height: 10px; border-radius: 999px; margin-top: 6px; flex: none; background: var(--warn)" />
              <span style="display: flex; flex-direction: column; gap: 2px">
                <span style="font-weight: 600; font-size: 14px">{{ o.no }} belum dibayar</span>
                <span class="num" style="font-size: 13px; color: var(--muted)">{{ o.type === 'DINE_IN' ? 'Meja ' + o.tableNo : 'Take away' }} · {{ rp(o.total) }}</span>
              </span>
            </button>
            <button v-for="i in notif.lowIngredients" :key="i.id" style="width: 100%; text-align: left; display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; border: 0; border-bottom: 1px solid var(--border); background: transparent" @click="go('ingredients')">
              <span :style="{ width: '10px', height: '10px', borderRadius: '999px', marginTop: '6px', flex: 'none', background: i.stock <= 0 ? 'var(--danger)' : 'var(--warn)' }" />
              <span style="display: flex; flex-direction: column; gap: 2px">
                <span style="font-weight: 600; font-size: 14px">{{ i.name }} {{ i.stock <= 0 ? 'habis' : 'menipis' }}</span>
                <span class="num" style="font-size: 13px; color: var(--muted)">Sisa {{ i.stock }} {{ i.unit }}<template v-if="i.lowStockAt != null"> · batas {{ i.lowStockAt }}</template></span>
              </span>
            </button>
            <div v-if="!notifCount" style="padding: 16px; font-size: 14px; color: var(--muted)">Belum ada notifikasi. Pesanan belum dibayar, pesanan siap diantar, dan bahan yang menipis akan muncul di sini.</div>
          </div>
        </div>
        <button class="icon-btn hov press" aria-label="Keluar" @click="logout"><Icon name="logout" /></button>
      </header>

      <RouterView />
    </div>

    <nav class="bottomnav" aria-label="Menu utama" :style="{ gridTemplateColumns: `repeat(${bottomItems.length + (sheetSections.length ? 1 : 0)}, minmax(0, 1fr))` }">
      <button v-for="b in bottomItems" :key="b.id" class="navbtn" :aria-current="current === b.id ? 'page' : undefined" :style="act(current === b.id)" @click="go(b.id)">
        <Icon :name="b.icon" :size="22" /><span style="max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ b.label }}</span>
      </button>
      <button v-if="sheetSections.length" class="navbtn" :aria-expanded="showMore" :style="act(moreOn)" @click="showMore = true"><Icon name="more" :size="22" /><span>Lainnya</span></button>
    </nav>

    <Teleport to="body">
      <div v-if="showMore" class="sheet-wrap" style="z-index: 55" @click.self="showMore = false">
        <div class="sheet" role="dialog" aria-modal="true" aria-label="Menu lainnya" style="max-width: 520px; padding: 18px 18px 24px; gap: 16px; overflow-y: auto">
          <div style="display: flex; justify-content: space-between; align-items: center">
            <h2 style="margin: 0; font-size: 18px; font-weight: 700">Menu lainnya</h2>
            <button class="icon-btn" aria-label="Tutup" @click="showMore = false"><Icon name="close" /></button>
          </div>
          <section v-for="sec in sheetSections" :key="sec.title" style="display: flex; flex-direction: column; gap: 8px">
            <h3 style="margin: 0; font-size: 13px; font-weight: 700; color: var(--muted)">{{ sec.title }}</h3>
            <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px">
              <button v-for="it in sec.items" :key="it.id" class="hov press" :style="{ minHeight: '80px', borderRadius: '14px', border: '1px solid var(--border)', background: current === it.id ? 'var(--accent-soft)' : 'var(--surface)', color: current === it.id ? 'var(--accent-text)' : 'var(--text)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, padding: '8px', textAlign: 'center' }" @click="go(it.id)">
                <Icon :name="it.icon" :size="22" />{{ it.label }}
              </button>
            </div>
          </section>
          <p v-if="!sheetSections.length" style="margin: 0; color: var(--muted); font-size: 14px">Semua menu sudah ada di bar bawah.</p>
        </div>
      </div>
    </Teleport>

    <div v-if="idleWarn" role="alert" style="position: fixed; left: 50%; transform: translateX(-50%); bottom: 96px; z-index: 80; padding: 12px 18px; border-radius: 14px; background: var(--text); color: var(--surface); font-weight: 600; font-size: 14px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25)">
      Tidak ada aktivitas. Keluar otomatis dalam <span class="num">{{ idleWarn }}</span> detik. Sentuh layar untuk tetap masuk.
    </div>
  </div>
</template>
