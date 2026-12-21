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
  ownerOnly?: boolean; // hanya pemilik, tidak bisa diberikan ke peran lain
  roles?: StaffRole[]; // peran karyawan yang boleh membuka secara bawaan (pemilik bisa mengubah)
  kids?: NavNode[];
}

/** Peran karyawan (selain pemilik) yang aksesnya diatur di Menu navigasi. */
export const STAFF_ROLES = ['kasir', 'manajer', 'pelayan', 'dapur', 'gudang'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export const STAFF_ROLE_LABEL: Record<StaffRole, string> = { kasir: 'Kasir', manajer: 'Manajer', pelayan: 'Pelayan', dapur: 'Dapur', gudang: 'Gudang' };

export const NAV: NavNode[] = [
  { id: 'pos', label: 'Kasir', icon: 'pos', feature: 'POS', lock: true, roles: ['kasir', 'manajer', 'pelayan'] },
  { id: 'orders', label: 'Pesanan', icon: 'orders', feature: 'ORDERS', roles: ['kasir', 'manajer', 'pelayan'] },
  { id: 'kitchen', label: 'Dapur', icon: 'kitchen', feature: 'KDS', roles: ['dapur', 'manajer', 'pelayan'] },
  { id: 'shift', label: 'Kas & shift', icon: 'cash', feature: 'CASH_SHIFT', roles: ['kasir', 'manajer'] },
  {
    id: 'inventory',
    label: 'Inventori',
    icon: 'inventory',
    kids: [
      { id: 'stock', label: 'Stok menu', icon: 'stock', feature: 'INVENTORY', roles: ['kasir', 'manajer', 'dapur', 'gudang'] },
      { id: 'ingredients', label: 'Bahan baku', icon: 'box', feature: 'INGREDIENTS', roles: ['kasir', 'manajer', 'dapur', 'gudang'] },
      { id: 'supplier', label: 'Supplier', icon: 'supplier', feature: 'SUPPLIER', roles: ['manajer', 'gudang'] },
      { id: 'opname', label: 'Stok opname', icon: 'opname', feature: 'STOCK_OPNAME', roles: ['manajer', 'gudang'] },
    ],
  },
  { id: 'selforder', label: 'Pesan dari meja', icon: 'qr', feature: 'SELF_ORDER', roles: ['kasir', 'manajer', 'pelayan'] },
  { id: 'tables', label: 'Meja', icon: 'tables', feature: 'TABLE_ORDER', roles: ['manajer', 'pelayan'] },
  { id: 'members', label: 'Member', icon: 'members', feature: 'MEMBER', roles: ['kasir', 'manajer'] },
  { id: 'promo', label: 'Promo', icon: 'promo', feature: 'PROMO', roles: ['manajer'] },
  { id: 'summary', label: 'Ringkasan', icon: 'summary', feature: 'REPORT_BASIC', roles: ['kasir', 'manajer'] },
  { id: 'reports', label: 'Laporan', icon: 'reports', feature: 'REPORT', roles: ['manajer'] },
  { id: 'audit', label: 'Jejak aktivitas', icon: 'shield', feature: 'AUDIT_LOG', roles: ['manajer'] },
  { id: 'staff', label: 'Karyawan', icon: 'staff', feature: 'STAFF' },
  {
    id: 'catalog',
    label: 'Menu & harga',
    icon: 'catalog',
    kids: [
      { id: 'products', label: 'Daftar menu', icon: 'products', feature: 'MENU', roles: ['manajer'] },
      { id: 'optset', label: 'Opsi menu', icon: 'optset', feature: 'MENU_MODIFIER', roles: ['manajer'] },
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
      { id: 'navset', label: 'Menu & hak akses', icon: 'menuset', feature: 'NAV_CONFIG', lock: true },
      { id: 'outlet', label: 'Info outlet', icon: 'outlet', feature: 'OUTLET_SETTINGS', lock: true },
      { id: 'billing', label: 'Pajak, service & bayar', icon: 'cash', feature: 'BILLING', lock: true },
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
  { code: 'BILLING', name: 'Pajak, service charge, pembulatan, metode bayar', stage: 1, core: true },
  { code: 'CASH_SHIFT', name: 'Kas & shift', stage: 2, description: 'Buka/tutup kas, kas masuk/keluar, selisih, laporan X/Z' },
  { code: 'AUDIT_LOG', name: 'Jejak aktivitas', stage: 2, description: 'Catatan void, diskon, batal, dan kas dengan penyetuju' },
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
  { code: 'MEMBER', name: 'Member dan poin', stage: 3, description: 'Data pelanggan, poin dari belanja, tukar poin sebagai pembayaran' },
  { code: 'CUSTOMER_DISPLAY', name: 'Layar pelanggan', stage: 3, description: 'Layar kedua menghadap pelanggan, isi keranjang tampil langsung' },
  { code: 'SELF_ORDER', name: 'Pesan dari meja (QR)', stage: 3, description: 'Pelanggan memindai QR meja, memesan, memanggil pelayan, dan mengunggah bukti bayar' },
  { code: 'PROMO', name: 'Promo dan voucher', stage: 6 },
  { code: 'REPORT', name: 'Laporan penjualan', stage: 2, description: 'Per hari, per jam, per metode bayar, menu terlaris, per kasir' },
  { code: 'STAFF', name: 'Karyawan', stage: 7 },
];

export const NAV_INDEX: Record<string, NavNode & { parent?: string }> = {};
for (const n of NAV) {
  NAV_INDEX[n.id] = n;
  for (const k of n.kids ?? []) NAV_INDEX[k.id] = { ...k, parent: n.id };
}


export interface NavConfig {
  order: string[]; // urutan menu tingkat atas
  hidden: Record<string, boolean>;
  roleAllow: Record<StaffRole, Record<string, boolean>>; // menu yang boleh dibuka tiap peran karyawan
  bottomPick: string[]; // 4 menu bar bawah HP
}

function defaultAllow(role: StaffRole): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const id of Object.keys(NAV_INDEX)) {
    const n = NAV_INDEX[id];
    const parent = n.parent ? NAV_INDEX[n.parent] : undefined;
    out[id] = !n.ownerOnly && !parent?.ownerOnly && (n.kids ? true : !!n.roles?.includes(role));
  }
  return out;
}

export function defaultNavConfig(): NavConfig {
  const roleAllow = Object.fromEntries(STAFF_ROLES.map((r) => [r, defaultAllow(r)])) as NavConfig['roleAllow'];
  return {
    order: NAV.map((n) => n.id),
    hidden: {},
    roleAllow,
    bottomPick: ['pos', 'orders', 'summary', 'products'],
  };
}

export function normalizeNavConfig(raw: (Partial<NavConfig> & { kasirAllow?: Record<string, boolean> }) | null | undefined): NavConfig {
  const def = defaultNavConfig();
  if (!raw) return def;
  const known = new Set(NAV.map((n) => n.id));
  const order = (raw.order ?? []).filter((id) => known.has(id));
  // menu baru disisipkan di posisi bawaannya, bukan selalu di akhir
  for (const [i, id] of def.order.entries()) {
    if (order.includes(id)) continue;
    const before = def.order.slice(0, i).reverse().find((x) => order.includes(x));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
  }
  const hidden: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw.hidden ?? {})) if (NAV_INDEX[k] && !NAV_INDEX[k].lock) hidden[k] = !!v;
  const roleAllow = def.roleAllow;
  // format lama: kasirAllow saja
  const saved: Partial<Record<StaffRole, Record<string, boolean>>> = { ...(raw.roleAllow ?? {}) };
  if (!saved.kasir && raw.kasirAllow) saved.kasir = raw.kasirAllow;
  for (const r of STAFF_ROLES) {
    for (const [k, v] of Object.entries(saved[r] ?? {})) {
      const n = NAV_INDEX[k];
      const parent = n?.parent ? NAV_INDEX[n.parent] : undefined;
      if (n && !n.ownerOnly && !parent?.ownerOnly) roleAllow[r][k] = !!v;
    }
  }
  const bottomPick = (raw.bottomPick ?? def.bottomPick).filter((id) => NAV_INDEX[id] && !NAV_INDEX[id].kids).slice(0, 4);
  return { order, hidden, roleAllow, bottomPick: bottomPick.length ? bottomPick : def.bottomPick };
}
