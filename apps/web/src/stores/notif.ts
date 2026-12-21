import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../lib/api';

export interface OpenOrderNote { id: string; no: string; type: 'DINE_IN' | 'TAKE_AWAY'; tableNo: string | null; total: number; createdAt: string }
export interface LockedNote { id: string; name: string; pinLockedUntil: string }
export interface ReadyNote { id: string; no: string; type: 'DINE_IN' | 'TAKE_AWAY'; tableNo: string | null; kitchenDoneAt: string }
export interface TableRequestNote { id: string; type: 'ORDER' | 'CALL' | 'PAYMENT'; tableName: string; note: string | null; total: number | null; createdAt: string }
export interface LowIngredientNote { id: string; name: string; unit: string; stock: number; lowStockAt: number | null }

/** Isi lonceng notifikasi. refresh() dipanggil setiap ada pesanan dibuat/dibayar/dibatalkan, jadi langsung muncul. */
export const useNotif = defineStore('notif', () => {
  const openOrders = ref<OpenOrderNote[]>([]);
  const lockedStaff = ref<LockedNote[]>([]);
  const readyOrders = ref<ReadyNote[]>([]);
  const lowIngredients = ref<LowIngredientNote[]>([]);
  const tableRequests = ref<TableRequestNote[]>([]);
  async function refresh() {
    try {
      const r = await api<{ openOrders: OpenOrderNote[]; lockedStaff: LockedNote[]; readyOrders: ReadyNote[]; lowIngredients: LowIngredientNote[]; tableRequests?: TableRequestNote[] }>('/notifications');
      openOrders.value = r.openOrders;
      lockedStaff.value = r.lockedStaff;
      readyOrders.value = r.readyOrders ?? [];
      lowIngredients.value = r.lowIngredients ?? [];
      tableRequests.value = r.tableRequests ?? [];
    } catch {
      /* abaikan: lonceng tidak boleh mengganggu kasir */
    }
  }
  function clear() {
    openOrders.value = [];
    lockedStaff.value = [];
    readyOrders.value = [];
    lowIngredients.value = [];
    tableRequests.value = [];
  }
  return { openOrders, lockedStaff, readyOrders, lowIngredients, tableRequests, refresh, clear };
});
