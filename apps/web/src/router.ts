import { createRouter, createWebHistory } from 'vue-router';
import { tokens } from './lib/api';
import { useSession } from './stores/session';

// meta.menu = id menu navigasi; halaman hanya bisa dibuka jika menu itu ada di navigasi pengguna.
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { public: true } },
    { path: '/aktivasi/:code', name: 'activate', component: () => import('./views/ActivateView.vue'), meta: { public: true } },
    // tanpa login: layar pelanggan (layar kedua) dan menu pelanggan dari QR meja
    { path: '/layar/:token', name: 'display', component: () => import('./views/CustomerDisplayView.vue'), meta: { public: true } },
    { path: '/m/:token', name: 'guest', component: () => import('./views/GuestView.vue'), meta: { public: true } },
    { path: '/platform', name: 'platform', component: () => import('./views/PlatformView.vue') },
    {
      path: '/',
      component: () => import('./layouts/AppShell.vue'),
      children: [
        { path: '', name: 'home', component: { render: () => null } },
        { path: 'kasir', name: 'pos', component: () => import('./views/PosView.vue'), meta: { menu: 'pos' } },
        { path: 'pesanan', name: 'orders', component: () => import('./views/OrdersView.vue'), meta: { menu: 'orders' } },
        { path: 'ringkasan', name: 'summary', component: () => import('./views/SummaryView.vue'), meta: { menu: 'summary' } },
        { path: 'menu', name: 'products', component: () => import('./views/ProductsView.vue'), meta: { menu: 'products' } },
        { path: 'opsi-menu', name: 'optset', component: () => import('./views/OptionsView.vue'), meta: { menu: 'optset' } },
        { path: 'pengaturan/navigasi', name: 'navset', component: () => import('./views/NavSettingsView.vue'), meta: { menu: 'navset' } },
        { path: 'pengaturan/outlet', name: 'outlet', component: () => import('./views/OutletView.vue'), meta: { menu: 'outlet' } },
        { path: 'pengaturan/tampilan', name: 'theme', component: () => import('./views/ThemeView.vue'), meta: { menu: 'theme' } },
        { path: 'pengaturan/struk', name: 'receipt', component: () => import('./views/ReceiptDesignView.vue'), meta: { menu: 'receipt' } },
        { path: 'pengaturan/akun', name: 'accounts', component: () => import('./views/AccountsView.vue'), meta: { menu: 'accounts' } },
        { path: 'pengaturan/perangkat', name: 'devices', component: () => import('./views/DevicesView.vue'), meta: { menu: 'devices' } },
        { path: 'pengaturan/profil', name: 'profile', component: () => import('./views/ProfileView.vue'), meta: { menu: 'profile' } },
        { path: 'pengaturan/keamanan', name: 'security', component: () => import('./views/SecurityView.vue'), meta: { menu: 'security' } },
        { path: 'inventori/bahan', name: 'ingredients', component: () => import('./views/IngredientsView.vue'), meta: { menu: 'ingredients' } },
        { path: 'meja', name: 'tables', component: () => import('./views/TablesView.vue'), meta: { menu: 'tables' } },
        { path: 'stok', name: 'stock', component: () => import('./views/StockView.vue'), meta: { menu: 'stock' } },
        { path: 'dapur', name: 'kitchen', component: () => import('./views/KitchenView.vue'), meta: { menu: 'kitchen' } },
        { path: 'kas', name: 'shift', component: () => import('./views/ShiftView.vue'), meta: { menu: 'shift' } },
        { path: 'laporan', name: 'reports', component: () => import('./views/ReportsView.vue'), meta: { menu: 'reports' } },
        { path: 'jejak-aktivitas', name: 'audit', component: () => import('./views/AuditView.vue'), meta: { menu: 'audit' } },
        { path: 'member', name: 'members', component: () => import('./views/MembersView.vue'), meta: { menu: 'members' } },
        { path: 'pesan-meja', name: 'selforder', component: () => import('./views/SelfOrderView.vue'), meta: { menu: 'selforder' } },
        { path: 'pengaturan/pajak', name: 'billing', component: () => import('./views/BillingView.vue'), meta: { menu: 'billing' } },
        { path: 'segera/:id', name: 'soon', component: () => import('./views/ComingSoonView.vue') },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

export const ROUTE_OF: Record<string, string> = {
  pos: 'pos', orders: 'orders', summary: 'summary', products: 'products', optset: 'optset', navset: 'navset', outlet: 'outlet',
  theme: 'theme', receipt: 'receipt', accounts: 'accounts', devices: 'devices', profile: 'profile', security: 'security', ingredients: 'ingredients', stock: 'stock', kitchen: 'kitchen', tables: 'tables',
  shift: 'shift', reports: 'reports', audit: 'audit', billing: 'billing', members: 'members', selforder: 'selforder',
};

router.beforeEach(async (to) => {
  if (to.meta.public) return true;
  if (!tokens.session) return { name: 'login' };
  const s = useSession();
  if (!s.me) {
    try {
      await s.loadMe();
    } catch {
      s.logout();
      return { name: 'login' };
    }
  }
  if (s.me!.user.role === 'SUPER_ADMIN') return to.name === 'platform' ? true : { name: 'platform' };
  if (to.name === 'platform') return { name: 'home' };
  const menu = to.meta.menu as string | undefined;
  if (to.name === 'home' || (menu && !s.canOpen(menu))) {
    const first = s.firstScreen;
    return ROUTE_OF[first] ? { name: ROUTE_OF[first] } : { name: 'soon', params: { id: first } };
  }
  return true;
});

export default router;
