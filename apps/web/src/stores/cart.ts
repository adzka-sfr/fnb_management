import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { calcTotals } from '../lib/format';
import { useSession } from './session';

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

export const useCart = defineStore('cart', () => {
  const lines = ref<CartLine[]>([]);
  const orderType = ref<'DINE_IN' | 'TAKE_AWAY'>('DINE_IN');
  const tableNo = ref('');

  const session = useSession();
  const taxRate = computed(() => session.me?.outlet?.taxRate ?? 0);
  const totals = computed(() => calcTotals(lines.value, taxRate.value));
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
  }
  return { lines, orderType, tableNo, taxRate, totals, itemCount, qtyOf, add, setQty, clear };
});
