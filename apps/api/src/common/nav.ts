/**
 * Daftar menu navigasi aplikasi dan kode fitur (feature flag) yang menyalakannya.
 * Menu hanya tampil jika fiturnya aktif di paket outlet DAN peran pengguna boleh membukanya.
 */
export interface NavNode {
  id: string;
  label: string;
  icon: string;
  feature?: string; // kode fitur; kosong = selalu ada (selama salah satu anaknya ada)
  lock?: boolean; // wajib tampil, tidak bisa disembunyikan
  ownerOnly?: boolean; // hanya pemilik
  kasirDefault?: boolean; // akses kasir bawaan
  kids?: NavNode[];
}

export const NAV: NavNode[] = [
  { id: 'pos', label: 'Kasir', icon: 'pos', feature: 'POS', lock: true, kasirDefault: true },
  { id: 'orders', label: 'Pesanan', icon: 'orders', feature: 'ORDERS', kasirDefault: true },
  { id: 'kitchen', label: 'Dapur', icon: 'kitchen', feature: 'KDS' },
  {
    id: 'inventory',
    label: 'Inventori',
    icon: 'inventory',
    kids: [
      { id: 'stock', label: 'Stok menu', icon: 'stock', feature: 'INVENTORY', kasirDefault: true },
      { id: 'ingredients', label: 'Bahan baku', icon: 'box', feature: 'INGREDIENTS', kasirDefault: true },
      { id: 'supplier', label: 'Supplier', icon: 'supplier', feature: 'SUPPLIER' },
      { id: 'opname', label: 'Stok opname', icon: 'opname', feature: 'STOCK_OPNAME' },
    ],
  },
  { id: 'tables', label: 'Meja', icon: 'tables', feature: 'TABLE_ORDER' },
  { id: 'members', label: 'Member', icon: 'members', feature: 'MEMBER', kasirDefault: true },
  { id: 'promo', label: 'Promo', icon: 'promo', feature: 'PROMO' },
  { id: 'summary', label: 'Ringkasan', icon: 'summary', feature: 'REPORT_BASIC', kasirDefault: true },
  { id: 'reports', label: 'Laporan', icon: 'reports', feature: 'REPORT' },
  { id: 'staff', label: 'Karyawan', icon: 'staff', feature: 'STAFF' },
  {
    id: 'catalog',
    label: 'Menu & harga',
    icon: 'catalog',
    ownerOnly: true,
    kids: [
      { id: 'products', label: 'Daftar menu', icon: 'products', feature: 'MENU' },
      { id: 'optset', label: 'Opsi menu', icon: 'optset', feature: 'MENU_MODIFIER' },
    ],
  },
  {
    id: 'settings',
    label: 'Pengaturan',
    icon: 'settings',
    lock: true,
    ownerOnly: true,
    kids: [
      { id: 'theme', label: 'Tampilan & tema', icon: 'theme', feature: 'THEME', lock: true },
      { id: 'navset', label: 'Menu navigasi', icon: 'menuset', feature: 'NAV_CONFIG', lock: true },
      { id: 'outlet', label: 'Info outlet', icon: 'outlet', feature: 'OUTLET_SETTINGS', lock: true },
      { id: 'receipt', label: 'Desain struk', icon: 'printer', feature: 'RECEIPT_DESIGN', lock: true },
      { id: 'accounts', label: 'Akun karyawan', icon: 'staff', feature: 'ACCOUNTS', lock: true },
      { id: 'devices', label: 'Perangkat', icon: 'device', feature: 'DEVICES', lock: true },
      { id: 'security', label: 'Keamanan', icon: 'shield', feature: 'SECURITY', lock: true },
      { id: 'profile', label: 'Profil saya', icon: 'user', feature: 'PROFILE', lock: true },
    ],
  },
];

/** Katalog fitur. stage = tahap roadmap; core = selalu aktif apa pun paketnya. */
export const FEATURES: { code: string; name: string; stage: number; core?: boolean; description?: string }[] = [
  { code: 'POS', name: 'Kasir (POS)', stage: 1, description: 'Keranjang, dine-in/take away, bayar tunai, struk' },
  { code: 'ORDERS', name: 'Daftar pesanan', stage: 1 },
  { code: 'MENU', name: 'Kelola menu, kategori, harga', stage: 1 },
  { code: 'MENU_MODIFIER', name: 'Opsi menu (ukuran, gula, topping)', stage: 1 },
  { code: 'REPORT_BASIC', name: 'Ringkasan penjualan hari ini', stage: 1 },
  { code: 'THEME', name: 'Pengaturan tampilan', stage: 1, core: true },
  { code: 'NAV_CONFIG', name: 'Pengaturan menu navigasi', stage: 1, core: true },
  { code: 'OUTLET_SETTINGS', name: 'Info outlet', stage: 1, core: true },
  { code: 'RECEIPT_DESIGN', name: 'Desain struk', stage: 1, core: true },
  { code: 'ACCOUNTS', name: 'Akun karyawan (PIN, buka kunci)', stage: 1, core: true },
  { code: 'DEVICES', name: 'Perangkat terdaftar', stage: 1, core: true },
  { code: 'SECURITY', name: 'Keamanan (keluar otomatis per peran)', stage: 1, core: true },
  { code: 'PROFILE', name: 'Profil pemilik (nama, email, sandi)', stage: 1, core: true },
  { code: 'KDS', name: 'Layar dapur', stage: 1, description: 'Akun dapur melihat antrean pesanan dan menandai selesai' },
  { code: 'INVENTORY', name: 'Stok menu', stage: 1, description: 'Jumlah stok per menu, berkurang otomatis saat terjual' },
  { code: 'INGREDIENTS', name: 'Bahan baku', stage: 1, description: 'Stok bahan (gas, beras, es batu): masuk, pakai, penyesuaian, riwayat' },
  { code: 'SUPPLIER', name: 'Supplier dan pembelian', stage: 5 },
  { code: 'STOCK_OPNAME', name: 'Stok opname', stage: 5 },
  { code: 'TABLE_ORDER', name: 'Meja dan denah', stage: 1, description: 'Pemilik membuat daftar meja dan denah; kasir memilih meja untuk dine-in' },
  { code: 'MEMBER', name: 'Member', stage: 6 },
  { code: 'PROMO', name: 'Promo dan voucher', stage: 6 },
  { code: 'REPORT', name: 'Laporan lanjut', stage: 7 },
  { code: 'STAFF', name: 'Karyawan', stage: 7 },
];

export const NAV_INDEX: Record<string, NavNode & { parent?: string }> = {};
for (const n of NAV) {
  NAV_INDEX[n.id] = n;
  for (const k of n.kids ?? []) NAV_INDEX[k.id] = { ...k, parent: n.id };
}

/** Menu yang bisa dibuka akun dapur (tetap harus aktif di paket dan tidak disembunyikan). */
export const DAPUR_MENUS = ['kitchen', 'stock', 'ingredients'];

export interface NavConfig {
  order: string[]; // urutan menu tingkat atas
  hidden: Record<string, boolean>;
  kasirAllow: Record<string, boolean>;
  bottomPick: string[]; // 4 menu bar bawah HP
}

export function defaultNavConfig(): NavConfig {
  const kasirAllow: Record<string, boolean> = {};
  for (const id of Object.keys(NAV_INDEX)) {
    const n = NAV_INDEX[id];
    const parent = n.parent ? NAV_INDEX[n.parent] : undefined;
    kasirAllow[id] = !n.ownerOnly && !parent?.ownerOnly && (n.kasirDefault ?? !!n.kids);
  }
  return {
    order: NAV.map((n) => n.id),
    hidden: {},
    kasirAllow,
    bottomPick: ['pos', 'orders', 'summary', 'products'],
  };
}

export function normalizeNavConfig(raw: Partial<NavConfig> | null | undefined): NavConfig {
  const def = defaultNavConfig();
  if (!raw) return def;
  const known = new Set(NAV.map((n) => n.id));
  const order = (raw.order ?? []).filter((id) => known.has(id));
  for (const id of def.order) if (!order.includes(id)) order.push(id);
  const hidden: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw.hidden ?? {})) if (NAV_INDEX[k] && !NAV_INDEX[k].lock) hidden[k] = !!v;
  const kasirAllow = { ...def.kasirAllow };
  for (const [k, v] of Object.entries(raw.kasirAllow ?? {})) if (NAV_INDEX[k]) kasirAllow[k] = !!v;
  const bottomPick = (raw.bottomPick ?? def.bottomPick).filter((id) => NAV_INDEX[id] && !NAV_INDEX[id].kids).slice(0, 4);
  return { order, hidden, kasirAllow, bottomPick: bottomPick.length ? bottomPick : def.bottomPick };
}
