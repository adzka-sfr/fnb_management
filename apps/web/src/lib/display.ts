import { ref } from 'vue';
import { api } from './api';

/**
 * Layar pelanggan yang dipakai kasir ini (disimpan per perangkat).
 * Isi keranjang dikirim ke server lalu diteruskan ke layar lewat WebSocket.
 * Pengiriman digabung (maks. 4x per detik) supaya tidak membanjiri server saat kasir mengetik cepat.
 */
const KEY = 'fnb.display';
export const displayId = ref<string | null>(localStorage.getItem(KEY));
export const displayName = ref<string>(localStorage.getItem(KEY + '.name') ?? '');
export const displayError = ref('');

export function useDisplayTarget(id: string | null, name = '') {
  displayId.value = id;
  displayName.value = name;
  if (id) {
    localStorage.setItem(KEY, id);
    localStorage.setItem(KEY + '.name', name);
  } else {
    localStorage.removeItem(KEY);
    localStorage.removeItem(KEY + '.name');
  }
  displayError.value = '';
}

let timer: ReturnType<typeof setTimeout> | null = null;
let pending: Record<string, unknown> | null = null;
let lastSent = 0;

export function pushDisplay(state: Record<string, unknown>) {
  if (!displayId.value) return;
  pending = state;
  const wait = Math.max(0, 250 - (Date.now() - lastSent));
  if (timer) return;
  timer = setTimeout(flush, wait);
}

async function flush() {
  timer = null;
  const id = displayId.value;
  const body = pending;
  pending = null;
  if (!id || !body) return;
  lastSent = Date.now();
  try {
    await api(`/displays/${id}/state`, { body });
    displayError.value = '';
  } catch (e) {
    displayError.value = (e as Error).message;
    if (/tidak ditemukan|dicabut/i.test(displayError.value)) useDisplayTarget(null);
  }
}
