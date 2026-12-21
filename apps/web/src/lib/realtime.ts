import { io, type Socket } from 'socket.io-client';
import { onMounted, onUnmounted, ref } from 'vue';
import { tokens } from './api';

/**
 * Kabar realtime dari server lewat WebSocket. Server hanya memberi tahu "topik X berubah",
 * lalu layar yang peduli memuat ulang datanya. Kalau koneksi putus, layar tetap memuat ulang
 * berkala (polling) sebagai cadangan, jadi kasir tidak pernah tertinggal.
 */
export type Topic = 'orders' | 'tables' | 'notif' | 'stock' | 'catalog' | 'ingredients' | 'kitchen-settings' | 'shift' | 'members' | 'requests';

export const live = ref(false);
let socket: Socket | null = null;
let currentToken: string | null = null;
const listeners = new Map<Topic, Set<() => void>>();

export function connectRealtime() {
  const token = tokens.session;
  if (!token) return disconnectRealtime();
  if (socket && currentToken === token) return;
  disconnectRealtime();
  currentToken = token;
  socket = io({ path: '/api/socket.io', auth: { token }, transports: ['websocket', 'polling'], reconnectionDelayMax: 10_000 });
  socket.on('ready', () => (live.value = true));
  socket.on('disconnect', () => (live.value = false));
  socket.on('denied', () => (live.value = false));
  socket.on('connect', () => {
    // setelah tersambung ulang, muat ulang semua layar yang aktif supaya tidak ada kabar yang terlewat
    for (const set of listeners.values()) for (const fn of set) fn();
  });
  socket.on('changed', (msg: { topic: Topic }) => {
    for (const fn of listeners.get(msg.topic) ?? []) fn();
  });
  socket.on('display-confirm', (msg: DisplayConfirm) => {
    for (const fn of confirmListeners) fn(msg);
  });
}

export interface DisplayConfirm { displayId: string; name: string; at: number }
const confirmListeners = new Set<(m: DisplayConfirm) => void>();
/** Pelanggan menekan "Pesanan sudah benar" di layar pelanggan. */
export function onDisplayConfirm(fn: (m: DisplayConfirm) => void) {
  confirmListeners.add(fn);
  return () => confirmListeners.delete(fn);
}

export function disconnectRealtime() {
  socket?.disconnect();
  socket = null;
  currentToken = null;
  live.value = false;
}

export function onTopic(topics: Topic[], fn: () => void) {
  for (const t of topics) {
    if (!listeners.has(t)) listeners.set(t, new Set());
    listeners.get(t)!.add(fn);
  }
  return () => topics.forEach((t) => listeners.get(t)?.delete(fn));
}

/**
 * Dipakai di komponen: panggil fn setiap topik berubah. Cadangan polling: tiap fallbackMs
 * saat WebSocket tidak tersambung (dan tiap 4x fallbackMs saat tersambung, untuk jaga-jaga).
 * Panggilan beruntun digabung (debounce) supaya tidak memuat ulang berkali-kali.
 */
export function useLive(topics: Topic[], fn: () => void, fallbackMs = 20_000) {
  let t: ReturnType<typeof setTimeout> | null = null;
  const run = () => {
    if (t) clearTimeout(t);
    t = setTimeout(() => {
      t = null;
      fn();
    }, 150);
  };
  let off: (() => void) | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let tick = 0;
  onMounted(() => {
    off = onTopic(topics, run);
    timer = setInterval(() => {
      tick++;
      if (!live.value || tick % 4 === 0) run();
    }, fallbackMs);
  });
  onUnmounted(() => {
    off?.();
    if (timer) clearInterval(timer);
    if (t) clearTimeout(t);
  });
}
