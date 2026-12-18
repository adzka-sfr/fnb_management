import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../lib/api';

export interface OpenOrderNote { id: string; no: string; type: 'DINE_IN' | 'TAKE_AWAY'; tableNo: string | null; total: number; createdAt: string }
export interface LockedNote { id: string; name: string; pinLockedUntil: string }

/** Isi lonceng notifikasi. refresh() dipanggil setiap ada pesanan dibuat/dibayar/dibatalkan, jadi langsung muncul. */
export const useNotif = defineStore('notif', () => {
  const openOrders = ref<OpenOrderNote[]>([]);
  const lockedStaff = ref<LockedNote[]>([]);
  async function refresh() {
    try {
      const r = await api<{ openOrders: OpenOrderNote[]; lockedStaff: LockedNote[] }>('/notifications');
      openOrders.value = r.openOrders;
      lockedStaff.value = r.lockedStaff;
    } catch {
      /* abaikan: lonceng tidak boleh mengganggu kasir */
    }
  }
  function clear() {
    openOrders.value = [];
    lockedStaff.value = [];
  }
  return { openOrders, lockedStaff, refresh, clear };
});
