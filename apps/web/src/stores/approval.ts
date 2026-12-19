import { defineStore } from 'pinia';
import { ref } from 'vue';
import { ApiError } from '../lib/api';
import type { Approval } from '../lib/types';

interface Pending {
  what: string;
  error: string;
  busy: boolean;
  submit: (a: Approval) => void;
  cancel: () => void;
}

/**
 * Tindakan yang butuh persetujuan manajer (void, diskon, batal, kas keluar).
 * `run` mencoba tanpa PIN dulu; bila server menjawab APPROVAL_REQUIRED, dialog PIN manajer muncul
 * dan permintaan dikirim ulang dengan PIN tersebut. Pemilik/manajer tidak pernah ditanya.
 */
export const useApproval = defineStore('approval', () => {
  const pending = ref<Pending | null>(null);

  async function run<T>(what: string, call: (a?: Approval) => Promise<T>): Promise<T | null> {
    try {
      return await call();
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'APPROVAL_REQUIRED') throw e;
    }
    return new Promise<T | null>((resolve, reject) => {
      pending.value = {
        what,
        error: '',
        busy: false,
        cancel: () => {
          pending.value = null;
          resolve(null);
        },
        submit: async (a: Approval) => {
          const p = pending.value!;
          p.busy = true;
          p.error = '';
          try {
            const r = await call(a);
            pending.value = null;
            resolve(r);
          } catch (err) {
            p.busy = false;
            if (err instanceof ApiError && (err.code === 'APPROVAL_INVALID' || err.code === 'APPROVAL_LOCKED')) p.error = err.message;
            else {
              pending.value = null;
              reject(err);
            }
          }
        },
      };
    });
  }
  return { pending, run };
});
