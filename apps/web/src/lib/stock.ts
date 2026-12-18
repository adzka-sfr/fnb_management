import type { Product } from './types';

/** Batas stok "menipis". */
export const LOW_STOCK = 5;

export type StockState = 'untracked' | 'ok' | 'low' | 'out';

export function stockState(p: Pick<Product, 'stock' | 'soldOut'>): StockState {
  if (p.soldOut || p.stock === 0) return 'out';
  if (p.stock === null) return 'untracked';
  return p.stock <= LOW_STOCK ? 'low' : 'ok';
}

export const stockColor: Record<StockState, string> = { untracked: 'var(--muted)', ok: 'var(--success)', low: 'var(--warn)', out: 'var(--danger)' };

export function stockText(p: Pick<Product, 'stock' | 'soldOut'>) {
  const st = stockState(p);
  if (st === 'out') return 'Stok habis';
  if (st === 'untracked') return 'Stok tidak dilacak';
  return `Stok ${p.stock}` + (st === 'low' ? ' (menipis)' : '');
}
