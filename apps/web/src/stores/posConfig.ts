import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../lib/api';
import type { BaseMethod, PayMethod, PosConfig } from '../lib/types';

export const PAY_ORDER: BaseMethod[] = ['CASH', 'QRIS', 'DEBIT', 'CREDIT', 'TRANSFER', 'OTHER'];
export const PAY_ICON: Record<PayMethod, string> = { CASH: 'cash', QRIS: 'qr', DEBIT: 'card', CREDIT: 'card', TRANSFER: 'bank', OTHER: 'more', POINTS: 'gift' };

/** Pajak/service/pembulatan, metode bayar aktif, dan shift kas yang terbuka (dipakai layar kasir dan pesanan). */
export const usePosConfig = defineStore('posConfig', () => {
  const cfg = ref<PosConfig | null>(null);
  async function load() {
    try {
      cfg.value = await api<PosConfig>('/orders/config');
    } catch {
      /* layar tetap jalan dengan pengaturan terakhir */
    }
    return cfg.value;
  }
  const methods = () => PAY_ORDER.filter((m) => cfg.value?.payments.methods[m] ?? m === 'CASH');
  const label = (m: string) => cfg.value?.payments.labels[m as PayMethod] ?? (m === 'POINTS' ? 'Poin member' : m);
  return { cfg, load, methods, label };
});
