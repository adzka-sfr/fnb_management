export interface NavItem { id: string; label: string; icon: string; kids?: NavItem[] }
export interface Me {
  user: { id: string; name: string; role: 'SUPER_ADMIN' | 'OWNER' | 'CASHIER' | 'KITCHEN'; initials: string };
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
export interface OrderItem { id: string; productId: string; name: string; qty: number; basePrice: number; unitPrice: number; total: number; note: string | null; modifiers: { groupName: string; name: string; price: number }[] }
export interface Order {
  id: string; no: string; type: 'DINE_IN' | 'TAKE_AWAY'; tableNo: string | null; status: 'OPEN' | 'PAID' | 'CANCELLED';
  subtotal: number; tax: number; taxRate: number; total: number; createdAt: string; paidAt: string | null; cancelledAt: string | null; cancelReason: string | null; kitchenDoneAt: string | null; servedAt?: string | null; tableReleasedAt?: string | null;
  cashier: string; outlet: { name: string; address: string | null; phone: string | null; receiptFooter: string | null; code: string };
  payment: { method: string; received: number; change: number } | null; itemCount: number; items: OrderItem[];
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
