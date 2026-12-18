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
/** Hitung pajak dan total; aturan sama dengan server. */
export function calcTotals(lines: { unit: number; qty: number }[], taxRate: number) {
  const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  const tax = Math.round((subtotal * taxRate) / 100);
  return { subtotal, tax, total: subtotal + tax };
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
