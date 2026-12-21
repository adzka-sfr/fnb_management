export type Role = 'SUPER_ADMIN' | 'OWNER' | 'CASHIER' | 'KITCHEN' | 'MANAGER' | 'WAITER' | 'WAREHOUSE';
export const ROLE_LABEL: Record<string, string> = { OWNER: 'Pemilik', CASHIER: 'Kasir', KITCHEN: 'Dapur', MANAGER: 'Manajer', WAITER: 'Pelayan', WAREHOUSE: 'Gudang', SUPER_ADMIN: 'Super admin' };
export interface NavItem { id: string; label: string; icon: string; kids?: NavItem[] }
export interface Me {
  user: { id: string; name: string; role: Role; initials: string };
  outlet: { id: string; name: string; code: string; address: string | null; taxRate: number; receiptFooter: string | null } | null;
  features: string[];
  nav: NavItem[];
  bottom: string[];
  theme: import('./theme').Theme | null;
  security: { idleMinutes: number } | null;
  receipt: ReceiptDesign | null;
}
export interface ReceiptDesign {
  paper: '58' | '80'; font: 'mono' | 'sans'; fontSize: 'sm' | 'md' | 'lg'; align: 'center' | 'left';
  showLogo: boolean; logoUrl: string | null; showName: boolean; headerNote: string;
  showAddress: boolean; showPhone: boolean; showOrderNo: boolean; showDateTime: boolean; showCashier: boolean;
  showOrderType: boolean; showModifiers: boolean; showNotes: boolean; showPayment: boolean; footer: string;
}
export interface Category { id: string; name: string; icon: string; sortOrder: number; count: number }
export interface Product { id: string; categoryId: string; name: string; price: number; imageUrl: string | null; isSignature: boolean; soldOut: boolean; stock: number | null; lowStockAt: number | null; sortOrder: number; groupIds: string[] }
export interface ModOption { id: string; name: string; price: number }
export interface ModGroup { id: string; name: string; multi: boolean; sortOrder: number; options: ModOption[]; usedBy: number }
export interface Catalog { topToday: string[]; categories: Category[]; products: Product[]; modifierGroups: ModGroup[] }
export interface OrderItem { id: string; productId: string; name: string; qty: number; basePrice: number; unitPrice: number; total: number; note: string | null; batch?: number; voidQty?: number; modifiers: { groupName: string; name: string; price: number }[] }
export interface Order {
  id: string; no: string; type: 'DINE_IN' | 'TAKE_AWAY'; tableNo: string | null; status: 'OPEN' | 'PAID' | 'CANCELLED';
  subtotal: number; tax: number; taxRate: number; total: number;
  discount?: number; discountRate?: number; discountNote?: string | null; serviceRate?: number; service?: number; rounding?: number; lastBatch?: number;
  payments?: PaymentLine[]; createdAt: string; paidAt: string | null; cancelledAt: string | null; cancelReason: string | null; kitchenDoneAt: string | null; servedAt?: string | null; tableReleasedAt?: string | null;
  cashier: string; outlet: { name: string; address: string | null; phone: string | null; receiptFooter: string | null; code: string };
  payment: { method: string; received: number; change: number } | null; itemCount: number; items: OrderItem[];
  member?: OrderMember | null; pointsEarned?: number; pointsUsed?: number; source?: 'POS' | 'TABLE';
}
export interface DiningTable {
  id: string;
  name: string;
  area: string | null;
  seats: number | null;
  active: boolean;
  sortOrder: number;
  // posisi di denah; null = belum ditaruh
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  shape: 'rect' | 'round';
  rotation: number;
  // status: terisi sampai dikosongkan (walau sudah lunas)
  occupied: boolean;
  since: string | null;
  orderNos: string[];
  openOrders: number;
  openTotal: number;
  paidOrders: number;
}
export interface FloorObject { id?: string; area: string; type: FloorObjectType; x: number; y: number; w: number; h: number; rotation: number; label: string | null }
export type FloorObjectType = 'wall' | 'zone' | 'door' | 'window' | 'bar' | 'plant' | 'label' | 'toilet' | 'stairs';

export type PayMethod = 'CASH' | 'QRIS' | 'DEBIT' | 'CREDIT' | 'TRANSFER' | 'OTHER' | 'POINTS';
export type BaseMethod = Exclude<PayMethod, 'POINTS'>;
export interface PaymentLine { method: PayMethod; label: string; amount: number; received: number; change: number; tip?: number; ref: string | null }
export interface PayInput { method: PayMethod; amount?: number; received?: number; ref?: string; overpay?: 'tip' | 'change' }
export interface MemberSetting { earnPer: number; pointValue: number; minRedeem: number }
export interface Member { id: string; name: string; phone: string; email: string | null; birthday: string | null; note: string | null; points: number; totalSpent: number; visits: number; lastVisit: string | null; createdAt: string }
export interface OrderMember { id: string; name: string; phone: string; points: number }
export interface Approval { pin?: string; password?: string }
export interface PosConfig {
  taxRate: number; serviceRate: number; roundTo: number; roundMode: string; requireShift: boolean;
  payments: { methods: Record<BaseMethod, boolean>; transferInfo: string; qrisImage: string | null; requireRef: boolean; overpay: 'ask' | 'tip' | 'change' | 'off'; overpayMax: number; labels: Record<PayMethod, string> };
  members: MemberSetting | null;
  display: boolean;
  shift: { id: string; openedAt: string; openedByName: string } | null;
  canApprove: boolean;
}
export interface ShiftReport {
  kind: 'X' | 'Z';
  shift: { id: string; openedAt: string; openedByName: string; closedAt: string | null; closedByName: string | null; openingCash: number; countedCash: number | null; note: string | null };
  sales: { orders: number; items: number; subtotal: number; discount: number; service: number; tax: number; rounding: number; total: number };
  byMethod: { method: string; label: string; count: number; amount: number }[];
  perCashier: { name: string; count: number; total: number }[];
  cash: { opening: number; sales: number; in: number; out: number; overpayChange?: number; expected: number; counted: number | null; difference: number | null };
  tips?: { method: string; label: string; count: number; amount: number }[];
  moves: { id: string; type: 'IN' | 'OUT'; amount: number; note: string; userName: string; createdAt: string }[];
  cancelled: { no: string; total: number; reason: string | null }[];
  activity: { action: string; summary: string; userName: string; approvedByName: string | null; createdAt: string }[];
  openOrders?: number;
}
