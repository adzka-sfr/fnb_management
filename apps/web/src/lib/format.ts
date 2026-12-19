export const rp = (n: number) => 'Rp ' + Math.round(n).toLocaleString('id-ID');
export const num = (n: number) => Math.round(n).toLocaleString('id-ID');
export const pad = (n: number, w = 2) => String(n).padStart(w, '0');
export const clock = (d: Date | string) => {
  const x = typeof d === 'string' ? new Date(d) : d;
  return pad(x.getHours()) + '.' + pad(x.getMinutes());
};
export const longDate = (d: Date = new Date()) =>
  d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = (d: Date | string) =>
  (typeof d === 'string' ? new Date(d) : d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
export const initials = (name: string) =>
  name.split(/\s+/).filter((w) => /[A-Za-z]/.test(w[0] ?? '')).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export interface PriceRules { taxRate: number; serviceRate?: number; roundTo?: number; roundMode?: string }
export interface Discount { rate?: number; amount?: number }
export function roundTotal(value: number, roundTo = 0, mode = 'nearest') {
  if (!roundTo || roundTo <= 1) return value;
  const f = mode === 'up' ? Math.ceil : mode === 'down' ? Math.floor : Math.round;
  return f(value / roundTo) * roundTo;
}
/**
 * Hitung diskon, service, pajak, pembulatan, total. Aturan sama persis dengan server (apps/api/src/common/pricing.ts):
 * subtotal − diskon = dasar; service = dasar × service%; pajak = (dasar + service) × pajak%; total dibulatkan.
 */
export function calcTotals(lines: { unit: number; qty: number }[], rules: PriceRules | number, disc: Discount = {}) {
  const r: PriceRules = typeof rules === 'number' ? { taxRate: rules } : rules;
  const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  const discountRate = Math.max(0, Math.min(100, Math.round(disc.rate ?? 0)));
  const raw = discountRate ? Math.round((subtotal * discountRate) / 100) : Math.round(disc.amount ?? 0);
  const discount = Math.max(0, Math.min(subtotal, raw));
  const base = subtotal - discount;
  const service = Math.round((base * (r.serviceRate ?? 0)) / 100);
  const tax = Math.round(((base + service) * r.taxRate) / 100);
  const pre = base + service + tax;
  const total = roundTotal(pre, r.roundTo, r.roundMode);
  return { subtotal, discount, discountRate, service, tax, rounding: total - pre, total };
}
/** ID berurutan waktu (UUID v7) untuk kunci idempoten transaksi. */
export function uuidv7() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  const ts = Date.now();
  for (let i = 0; i < 6; i++) b[i] = Math.floor(ts / 2 ** (8 * (5 - i))) & 0xff;
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
