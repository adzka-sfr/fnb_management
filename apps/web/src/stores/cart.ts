import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { calcTotals } from '../lib/format';
import type { Order, OrderMember } from '../lib/types';
import { usePosConfig } from './posConfig';

export interface CartLine {
  key: string; // produk + opsi + catatan; item sama digabung
  productId: string;
  name: string;
  qty: number;
  unit: number;
  desc: string; // ringkasan opsi, mis. "Large · Less sugar"
  note: string;
  options: { groupId: string; optionIds: string[] }[];
}
export interface CartDiscount {
  rate: number; // persen; 0 = pakai nominal
  amount: number;
  note: string;
}

export const useCart = defineStore('cart', () => {
  const lines = ref<CartLine[]>([]);
  const orderType = ref<'DINE_IN' | 'TAKE_AWAY'>('DINE_IN');
  const tableNo = ref('');
  const discount = ref<CartDiscount | null>(null);
  /** Open bill: pesanan belum dibayar yang sedang dilanjutkan (item baru ditambahkan ke sini). */
  const target = ref<Order | null>(null);
  /** Member untuk pesanan baru; untuk open bill, member ikut pesanan (target.member). */
  const newMember = ref<OrderMember | null>(null);
  const member = computed(() => (target.value ? (target.value.member ?? null) : newMember.value));

  const pos = usePosConfig();
  const rules = computed(() => ({
    taxRate: target.value?.taxRate ?? pos.cfg?.taxRate ?? 0,
    serviceRate: target.value?.serviceRate ?? pos.cfg?.serviceRate ?? 0,
    roundTo: pos.cfg?.roundTo ?? 0,
    roundMode: pos.cfg?.roundMode ?? 'nearest',
  }));
  const taxRate = computed(() => rules.value.taxRate);
  /** Untuk open bill: item lama + item baru dihitung bersama, diskon ikut pesanan. */
  const totals = computed(() => {
    const old = (target.value?.items ?? []).map((i) => ({ unit: i.unitPrice, qty: i.qty }));
    const disc = target.value ? { rate: target.value.discountRate ?? 0, amount: target.value.discountRate ? 0 : (target.value.discount ?? 0) } : discount.value ? { rate: discount.value.rate, amount: discount.value.amount } : {};
    return calcTotals([...old, ...lines.value], rules.value, disc);
  });
  const itemCount = computed(() => lines.value.reduce((a, l) => a + l.qty, 0));
  const qtyOf = (productId: string) => lines.value.filter((l) => l.productId === productId).reduce((a, l) => a + l.qty, 0);

  function add(line: CartLine) {
    const i = lines.value.findIndex((l) => l.key === line.key);
    if (i >= 0) lines.value[i] = { ...lines.value[i], qty: lines.value[i].qty + line.qty };
    else lines.value.push(line);
  }
  function setQty(key: string, qty: number) {
    lines.value = lines.value.map((l) => (l.key === key ? { ...l, qty } : l)).filter((l) => l.qty > 0);
  }
  function clear() {
    lines.value = [];
    tableNo.value = '';
    discount.value = null;
    target.value = null;
    newMember.value = null;
  }
  function continueOrder(o: Order) {
    lines.value = [];
    discount.value = null;
    newMember.value = null;
    target.value = o;
    orderType.value = o.type;
    tableNo.value = o.tableNo ?? '';
  }
  return { lines, orderType, tableNo, discount, target, newMember, member, rules, taxRate, totals, itemCount, qtyOf, add, setQty, clear, continueOrder };
});
