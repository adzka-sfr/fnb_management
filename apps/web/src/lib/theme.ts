export interface Theme {
  mode: 'light' | 'dark';
  accent: string;
  font: 'jakarta' | 'inter' | 'dmsans';
}
export const DEFAULT_THEME: Theme = { mode: 'light', accent: '#C2410C', font: 'jakarta' };
export const PRESETS: [string, string][] = [
  ['Terakota', '#C2410C'], ['Kopi', '#8B5E34'], ['Daun', '#15803D'], ['Laut', '#2563EB'], ['Anggur', '#7C3AED'], ['Mawar', '#E11D48'],
];
export const FONTS = [
  { id: 'jakarta', label: 'Plus Jakarta Sans', note: 'Ramah, modern', family: "'Plus Jakarta Sans', sans-serif" },
  { id: 'inter', label: 'Inter', note: 'Netral, paling jelas', family: "'Inter', sans-serif" },
  { id: 'dmsans', label: 'DM Sans', note: 'Bulat, santai', family: "'DM Sans', sans-serif" },
] as const;

function lum(hex: string) {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/** Warna teks di atas warna utama: putih atau gelap, mana yang kontrasnya lebih tinggi. */
export function onColor(hex: string) {
  const L = lum(hex);
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.0607 ? '#FFFFFF' : '#141821';
}

export function applyTheme(t: Theme) {
  const root = document.documentElement;
  root.dataset.theme = t.mode;
  root.dataset.font = t.font;
  root.style.setProperty('--accent', t.accent);
  root.style.setProperty('--on-accent', onColor(t.accent));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.accent);
  localStorage.setItem('fnb.theme', JSON.stringify(t));
}

export function cachedTheme(): Theme {
  try {
    return { ...DEFAULT_THEME, ...JSON.parse(localStorage.getItem('fnb.theme') ?? '{}') };
  } catch {
    return DEFAULT_THEME;
  }
}
