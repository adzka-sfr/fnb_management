/** Aturan hitung harga yang sama dipakai di kasir (frontend) dan server. */
export function calcTotals(lines: { unitPrice: number; qty: number }[], taxRate: number) {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const tax = Math.round((subtotal * taxRate) / 100);
  return { subtotal, tax, total: subtotal + tax };
}
