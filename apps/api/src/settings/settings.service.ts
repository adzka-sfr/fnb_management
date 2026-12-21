import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface Theme {
  mode: 'light' | 'dark';
  accent: string;
  font: 'jakarta' | 'inter' | 'dmsans';
}

export const DEFAULT_THEME: Theme = { mode: 'light', accent: '#C2410C', font: 'jakarta' };

export function normalizeTheme(raw: Partial<Theme> | null | undefined): Theme {
  const t = { ...DEFAULT_THEME, ...(raw ?? {}) };
  return {
    mode: t.mode === 'dark' ? 'dark' : 'light',
    accent: /^#[0-9a-fA-F]{6}$/.test(t.accent) ? t.accent.toUpperCase() : DEFAULT_THEME.accent,
    font: ['jakarta', 'inter', 'dmsans'].includes(t.font) ? t.font : DEFAULT_THEME.font,
  };
}

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async get<T>(tenantId: string, key: string): Promise<T | undefined> {
    const row = await this.prisma.tenantSetting.findUnique({ where: { tenantId_key: { tenantId, key } } });
    return row?.value as T | undefined;
  }

  async set(tenantId: string, key: string, value: object) {
    await this.prisma.tenantSetting.upsert({
      where: { tenantId_key: { tenantId, key } },
      create: { tenantId, key, value },
      update: { value },
    });
  }

  async getTheme(tenantId: string): Promise<Theme> {
    return normalizeTheme(await this.get<Theme>(tenantId, 'theme'));
  }

  async getSecurity(tenantId: string): Promise<Security> {
    return normalizeSecurity(await this.get<Security>(tenantId, 'security'));
  }

  async getKitchen(tenantId: string): Promise<KitchenSetting> {
    return normalizeKitchen(await this.get<KitchenSetting>(tenantId, 'kitchen'));
  }

  async getPayments(tenantId: string): Promise<PaymentSetting> {
    return normalizePayments(await this.get<PaymentSetting>(tenantId, 'payments'));
  }

  async getMembers(tenantId: string): Promise<MemberSetting> {
    return normalizeMembers(await this.get<MemberSetting>(tenantId, 'members'));
  }

  async getTableOrder(tenantId: string): Promise<TableOrderSetting> {
    return normalizeTableOrder(await this.get<TableOrderSetting>(tenantId, 'tableOrder'));
  }

  async getReceipt(tenantId: string): Promise<ReceiptDesign> {
    const saved = await this.get<ReceiptDesign>(tenantId, 'receipt');
    if (saved) return normalizeReceipt(saved);
    // belum pernah didesain: pakai pesan struk lama dari Info outlet
    const outlet = await this.prisma.outlet.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' }, select: { receiptFooter: true } });
    return normalizeReceipt(null, outlet?.receiptFooter);
  }
}

// ===== Keamanan: keluar otomatis saat perangkat tidak dipakai, per peran =====
export interface Security {
  owner: number; // menit; 0 = mati
  cashier: number;
  kitchen: number;
  manager: number;
  waiter: number;
  warehouse: number;
}
export const DEFAULT_SECURITY: Security = { owner: 30, cashier: 15, kitchen: 0, manager: 30, waiter: 15, warehouse: 30 };
const mins = (v: unknown, def: number) => {
  const n = Number(v ?? def);
  return Number.isFinite(n) ? Math.min(720, Math.max(0, Math.round(n))) : def;
};
export function normalizeSecurity(raw: (Partial<Security> & { idleMinutes?: number }) | null | undefined): Security {
  // format lama: satu angka untuk semua (dapur tetap tidak keluar)
  const legacy = raw?.idleMinutes;
  return {
    owner: mins(raw?.owner ?? legacy, DEFAULT_SECURITY.owner),
    cashier: mins(raw?.cashier ?? legacy, DEFAULT_SECURITY.cashier),
    kitchen: mins(raw?.kitchen, DEFAULT_SECURITY.kitchen),
    manager: mins(raw?.manager, DEFAULT_SECURITY.manager),
    waiter: mins(raw?.waiter, DEFAULT_SECURITY.waiter),
    warehouse: mins(raw?.warehouse, DEFAULT_SECURITY.warehouse),
  };
}
/** Menit keluar otomatis untuk satu akun: pengaturan akun menang, lalu pengaturan peran. */
export function idleFor(sec: Security, role: string, override: number | null | undefined): number {
  if (override != null) return mins(override, 0);
  if (role === 'OWNER') return sec.owner;
  if (role === 'KITCHEN') return sec.kitchen;
  if (role === 'MANAGER') return sec.manager;
  if (role === 'WAITER') return sec.waiter;
  if (role === 'WAREHOUSE') return sec.warehouse;
  return sec.cashier;
}

// ===== Dapur =====
export interface KitchenSetting {
  warnMinutes: number; // kartu berubah kuning
  dangerMinutes: number; // kartu berubah merah
}
export const DEFAULT_KITCHEN: KitchenSetting = { warnMinutes: 10, dangerMinutes: 20 };
export function normalizeKitchen(raw: Partial<KitchenSetting> | null | undefined): KitchenSetting {
  const warn = mins(raw?.warnMinutes, DEFAULT_KITCHEN.warnMinutes) || DEFAULT_KITCHEN.warnMinutes;
  const danger = mins(raw?.dangerMinutes, DEFAULT_KITCHEN.dangerMinutes);
  return { warnMinutes: warn, dangerMinutes: danger > warn ? danger : warn + 5 };
}

// ===== Desain struk =====
export interface ReceiptDesign {
  paper: '58' | '80';
  font: 'mono' | 'sans';
  fontSize: 'sm' | 'md' | 'lg';
  align: 'center' | 'left';
  showLogo: boolean;
  logoUrl: string | null;
  showName: boolean;
  headerNote: string; // baris tambahan di bawah nama, mis. Instagram atau WiFi
  showAddress: boolean;
  showPhone: boolean;
  showOrderNo: boolean;
  showDateTime: boolean;
  showCashier: boolean;
  showOrderType: boolean;
  showModifiers: boolean;
  showNotes: boolean;
  showPayment: boolean;
  footer: string;
}
export const DEFAULT_RECEIPT: ReceiptDesign = {
  paper: '58',
  font: 'mono',
  fontSize: 'md',
  align: 'center',
  showLogo: false,
  logoUrl: null,
  showName: true,
  headerNote: '',
  showAddress: true,
  showPhone: true,
  showOrderNo: true,
  showDateTime: true,
  showCashier: true,
  showOrderType: true,
  showModifiers: true,
  showNotes: true,
  showPayment: true,
  footer: 'Terima kasih, sampai jumpa lagi!',
};
export function normalizeReceipt(raw: Partial<ReceiptDesign> | null | undefined, fallbackFooter?: string | null): ReceiptDesign {
  const r = { ...DEFAULT_RECEIPT, ...(fallbackFooter ? { footer: fallbackFooter } : {}), ...(raw ?? {}) };
  const bool = (k: keyof ReceiptDesign) => (typeof r[k] === 'boolean' ? (r[k] as boolean) : (DEFAULT_RECEIPT[k] as boolean));
  return {
    paper: r.paper === '80' ? '80' : '58',
    font: r.font === 'sans' ? 'sans' : 'mono',
    fontSize: ['sm', 'md', 'lg'].includes(r.fontSize) ? r.fontSize : 'md',
    align: r.align === 'left' ? 'left' : 'center',
    showLogo: bool('showLogo'),
    logoUrl: typeof r.logoUrl === 'string' && r.logoUrl.startsWith('/uploads/') ? r.logoUrl : null,
    showName: bool('showName'),
    headerNote: String(r.headerNote ?? '').slice(0, 200),
    showAddress: bool('showAddress'),
    showPhone: bool('showPhone'),
    showOrderNo: bool('showOrderNo'),
    showDateTime: bool('showDateTime'),
    showCashier: bool('showCashier'),
    showOrderType: bool('showOrderType'),
    showModifiers: bool('showModifiers'),
    showNotes: bool('showNotes'),
    showPayment: bool('showPayment'),
    footer: String(r.footer ?? '').slice(0, 255),
  };
}

// ===== Metode pembayaran yang dipakai outlet =====
export const PAY_METHODS = ['CASH', 'QRIS', 'DEBIT', 'CREDIT', 'TRANSFER', 'OTHER'] as const;
/** POINTS = tukar poin member; tidak diatur di daftar metode, aktif bila fitur member menyala. */
export type BaseMethod = (typeof PAY_METHODS)[number];
export type PayMethod = BaseMethod | 'POINTS';
export const PAY_LABEL: Record<PayMethod, string> = { CASH: 'Tunai', QRIS: 'QRIS', DEBIT: 'Kartu debit', CREDIT: 'Kartu kredit', TRANSFER: 'Transfer bank', OTHER: 'Lainnya', POINTS: 'Poin member' };
/** Kelebihan bayar non-tunai: ask = kasir memilih per transaksi, tip = disimpan sebagai tip, change = dikembalikan tunai dari laci. */
export type OverpayMode = 'ask' | 'tip' | 'change' | 'off';
export interface PaymentSetting {
  methods: Record<BaseMethod, boolean>;
  transferInfo: string; // mis. "BCA 123456 a.n. Kopi Senja", tampil di layar bayar
  qrisImage: string | null; // URL gambar QRIS statis
  requireRef: boolean; // wajib isi no. referensi untuk kartu/transfer
  overpay: OverpayMode; // pelanggan membayar non-tunai lebih dari tagihan
  overpayMax: number; // batas kelebihan (Rp) tanpa PIN manajer; 0 = tanpa batas
}
export const DEFAULT_PAYMENTS: PaymentSetting = {
  methods: { CASH: true, QRIS: true, DEBIT: true, CREDIT: false, TRANSFER: true, OTHER: false },
  transferInfo: '',
  qrisImage: null,
  requireRef: false,
  overpay: 'ask',
  overpayMax: 50000,
};
export function normalizePayments(raw: Partial<PaymentSetting> | null | undefined): PaymentSetting {
  const methods = { ...DEFAULT_PAYMENTS.methods };
  for (const m of PAY_METHODS) if (raw?.methods && typeof raw.methods[m] === 'boolean') methods[m] = raw.methods[m];
  methods.CASH = true; // tunai selalu ada
  const max = Number(raw?.overpayMax ?? DEFAULT_PAYMENTS.overpayMax);
  return {
    methods,
    transferInfo: String(raw?.transferInfo ?? '').slice(0, 200),
    qrisImage: typeof raw?.qrisImage === 'string' && raw.qrisImage.startsWith('/uploads/') ? raw.qrisImage : null,
    requireRef: !!raw?.requireRef,
    overpay: (['ask', 'tip', 'change', 'off'] as const).includes(raw?.overpay as OverpayMode) ? (raw!.overpay as OverpayMode) : DEFAULT_PAYMENTS.overpay,
    overpayMax: Number.isFinite(max) ? Math.min(10_000_000, Math.max(0, Math.round(max))) : DEFAULT_PAYMENTS.overpayMax,
  };
}

// ===== Member & poin =====
export interface MemberSetting {
  earnPer: number; // belanja Rp ini = 1 poin (dari total setelah diskon); 0 = tidak dapat poin
  pointValue: number; // 1 poin = Rp ini saat ditukar
  minRedeem: number; // poin minimal untuk mulai ditukar
}
export const DEFAULT_MEMBERS: MemberSetting = { earnPer: 10000, pointValue: 100, minRedeem: 10 };
const intIn = (v: unknown, def: number, lo: number, hi: number) => {
  const n = Number(v ?? def);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : def;
};
export function normalizeMembers(raw: Partial<MemberSetting> | null | undefined): MemberSetting {
  return {
    earnPer: intIn(raw?.earnPer, DEFAULT_MEMBERS.earnPer, 0, 10_000_000),
    pointValue: intIn(raw?.pointValue, DEFAULT_MEMBERS.pointValue, 1, 1_000_000),
    minRedeem: intIn(raw?.minRedeem, DEFAULT_MEMBERS.minRedeem, 0, 1_000_000),
  };
}

// ===== Pesan dari meja (QR) =====
export interface TableOrderSetting {
  enabled: boolean; // QR meja bisa dipakai pelanggan
  mode: 'confirm' | 'auto'; // confirm = kasir/pelayan menerima dulu; auto = langsung masuk dapur
  allowCall: boolean; // tombol panggil pelayan
  allowProof: boolean; // pelanggan boleh unggah bukti bayar QRIS/transfer
  welcome: string; // sapaan di halaman menu pelanggan
}
export const DEFAULT_TABLE_ORDER: TableOrderSetting = { enabled: true, mode: 'confirm', allowCall: true, allowProof: true, welcome: 'Silakan pilih menu, pesanan dikirim langsung ke kasir.' };
export function normalizeTableOrder(raw: Partial<TableOrderSetting> | null | undefined): TableOrderSetting {
  const b = (k: 'enabled' | 'allowCall' | 'allowProof') => (typeof raw?.[k] === 'boolean' ? raw[k] : DEFAULT_TABLE_ORDER[k]);
  return {
    enabled: b('enabled'),
    mode: raw?.mode === 'auto' ? 'auto' : 'confirm',
    allowCall: b('allowCall'),
    allowProof: b('allowProof'),
    welcome: String(raw?.welcome ?? DEFAULT_TABLE_ORDER.welcome).slice(0, 200),
  };
}
