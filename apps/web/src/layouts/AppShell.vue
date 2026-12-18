<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Icon from '../components/Icon.vue';
import ThemePanel from '../components/ThemePanel.vue';
import { api } from '../lib/api';
import { clock, longDate, rp } from '../lib/format';
import type { NavItem, Order } from '../lib/types';
import { ROUTE_OF } from '../router';
import { useSession } from '../stores/session';
import { useCart } from '../stores/cart';

const s = useSession();
const cart = useCart();
const route = useRoute();
const router = useRouter();

const wide = ref(localStorage.getItem('fnb.railWide') === '1');
watch(wide, (v) => localStorage.setItem('fnb.railWide', v ? '1' : '0'));
const openGroups = ref<Record<string, boolean>>({ settings: true, catalog: true, inventory: true });
const showTheme = ref(false);
const showMore = ref(false);
const showNotif = ref(false);
const now = ref(new Date());
const timer = setInterval(() => (now.value = new Date()), 30000);
onBeforeUnmount(() => clearInterval(timer));

const current = computed(() => (route.meta.menu as string | undefined) ?? (route.params.id as string | undefined) ?? '');
const first = computed(() => s.me!.user.name.split(' ')[0]);
const roleLabel = computed(() => (s.me!.user.role === 'OWNER' ? 'Pemilik' : 'Kasir'));
const brand = computed(() => (s.me?.outlet?.name ?? 'Kasir').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());

function go(id: string) {
  showMore.value = false;
  showNotif.value = false;
  if (id === 'theme') {
    showTheme.value = true;
    return;
  }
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

// Notifikasi Tahap 1: pesanan yang belum dibayar hari ini
const openOrders = ref<Order[]>([]);
async function loadNotif() {
  if (!s.canOpen('orders')) return;
  try {
    openOrders.value = (await api<{ orders: Order[] }>('/orders?status=OPEN')).orders;
  } catch {
    /* abaikan */
  }
}
watch(() => route.fullPath, loadNotif, { immediate: true });
const notifTimer = setInterval(loadNotif, 60000);
onBeforeUnmount(() => clearInterval(notifTimer));

function logout() {
  cart.clear();
  s.logout();
  router.replace({ name: 'login' });
}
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
          <button v-for="k in m.kids" :key="k.id" class="navkid" :aria-current="current === k.id ? 'page' : undefined" :style="act(current === k.id || (k.id === 'theme' && showTheme))" @click="go(k.id)">{{ k.label }}</button>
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
        <div style="display: flex; align-items: center; gap: 8px; padding: 4px 12px 4px 4px; border-radius: 999px; background: var(--surface-2); min-width: 0">
          <span style="width: 34px; height: 34px; border-radius: 999px; background: var(--accent); color: var(--on-accent); display: grid; place-items: center; font-weight: 700; font-size: 13px; flex: none">{{ s.me!.user.initials }}</span>
          <div style="line-height: 1.2; min-width: 0">
            <div class="hide-mobile" style="font-size: 11px; color: var(--muted)">Bertugas</div>
            <div style="font-weight: 600; font-size: 14px; white-space: nowrap">{{ first }} <span class="hide-mobile" style="font-weight: 500; color: var(--muted)">· {{ roleLabel }}</span></div>
          </div>
        </div>
        <div v-if="s.canOpen('orders')" style="position: relative">
          <button class="icon-btn hov press" style="position: relative" :aria-label="'Notifikasi, ' + openOrders.length + ' baru'" :aria-expanded="showNotif" @click="showNotif = !showNotif">
            <Icon name="bell" />
            <span v-if="openOrders.length" class="num" style="position: absolute; top: -6px; right: -6px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 999px; background: var(--danger); color: #fff; font-size: 11px; font-weight: 700; display: grid; place-items: center">{{ openOrders.length }}</span>
          </button>
          <div v-if="showNotif" role="dialog" aria-label="Notifikasi" style="position: absolute; top: 52px; right: 0; z-index: 45; width: 340px; max-width: calc(100vw - 32px); background: var(--surface); border: 1px solid var(--border); border-radius: 16px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18); overflow: hidden">
            <div style="padding: 14px 16px; border-bottom: 1px solid var(--border); font-weight: 700">Notifikasi</div>
            <button v-for="o in openOrders.slice(0, 6)" :key="o.id" style="width: 100%; text-align: left; display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; border: 0; border-bottom: 1px solid var(--border); background: transparent" @click="go('orders')">
              <span style="width: 10px; height: 10px; border-radius: 999px; margin-top: 6px; flex: none; background: var(--warn)" />
              <span style="display: flex; flex-direction: column; gap: 2px">
                <span style="font-weight: 600; font-size: 14px">{{ o.no }} belum dibayar</span>
                <span class="num" style="font-size: 13px; color: var(--muted)">{{ o.type === 'DINE_IN' ? 'Meja ' + o.tableNo : 'Take away' }} · {{ rp(o.total) }}</span>
              </span>
            </button>
            <div v-if="!openOrders.length" style="padding: 16px; font-size: 14px; color: var(--muted)">Belum ada notifikasi. Pesanan yang belum dibayar akan muncul di sini.</div>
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

    <ThemePanel v-if="showTheme" @close="showTheme = false" />
  </div>
</template>
