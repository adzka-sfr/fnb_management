/**
 * Aturan hitung harga. Salinan yang sama ada di apps/web/src/lib/pricing.ts supaya kasir bisa
 * menampilkan total sebelum dikirim; server tetap menghitung ulang dan hasil server yang dipakai.
 *
 * Urutan: subtotal − diskon = dasar; service = dasar × service%; pajak (PBJT/PB1) = (dasar + service) × pajak%;
 * lalu total dibulatkan sesuai pengaturan outlet (selisihnya disimpan sebagai "pembulatan").
 */
export interface PriceRules {
  taxRate: number;
  serviceRate?: number;
  roundTo?: number; // 0 = tanpa pembulatan
  roundMode?: string; // nearest | down | up
}
export interface Discount {
  rate?: number; // persen
  amount?: number; // nominal
}

export function roundTotal(value: number, roundTo = 0, mode = 'nearest') {
  if (!roundTo || roundTo <= 1) return value;
  const f = mode === 'up' ? Math.ceil : mode === 'down' ? Math.floor : Math.round;
  return f(value / roundTo) * roundTo;
}

export function calcTotals(lines: { unitPrice: number; qty: number }[], rules: PriceRules | number, disc: Discount = {}) {
  const r: PriceRules = typeof rules === 'number' ? { taxRate: rules } : rules;
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const discountRate = Math.max(0, Math.min(100, Math.round(disc.rate ?? 0)));
  const rawDiscount = discountRate ? Math.round((subtotal * discountRate) / 100) : Math.round(disc.amount ?? 0);
  const discount = Math.max(0, Math.min(subtotal, rawDiscount));
  const base = subtotal - discount;
  const serviceRate = r.serviceRate ?? 0;
  const service = Math.round((base * serviceRate) / 100);
  const tax = Math.round(((base + service) * r.taxRate) / 100);
  const pre = base + service + tax;
  const total = roundTotal(pre, r.roundTo, r.roundMode);
  return { subtotal, discount, discountRate, serviceRate, service, tax, rounding: total - pre, total };
}
