// Membuat ilustrasi foto menu contoh (SVG persegi 400x400) ke apps/web/public/menu.
// Jalankan: node scripts/gen-menu-art.mjs
// Gambar ini buatan sendiri (bebas lisensi), dipakai sebagai foto bawaan menu contoh.
// Pemilik tetap bisa menggantinya dengan foto asli lewat menu Produk.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web', 'public', 'menu');
mkdirSync(OUT, { recursive: true });

export const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Angka acak yang selalu sama per gambar, supaya hasilnya stabil setiap dibuat ulang.
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const r = (a, b) => a + rnd() * (b - a);

// ---------- dasar ----------
const svg = (bg, body, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient>
<radialGradient id="glow" cx="0.5" cy="0.42" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
${defs}
</defs>
<rect width="400" height="400" fill="url(#bg)"/>
<circle cx="200" cy="175" r="190" fill="url(#glow)"/>
<rect y="318" width="400" height="82" fill="#000" opacity="0.05"/>
<g transform="translate(200 215) scale(1.14) translate(-200 -215)">${body}</g>
</svg>
`;
const shadow = (cx = 200, cy = 330, rx = 120, ry = 14, o = 0.18) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#3b2a1a" opacity="${o}"/>`;
const leaf = (x, y, rot = 0, s = 1, c = '#5fa04e') =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0 0 C8 -10 22 -10 30 0 C22 10 8 10 0 0Z" fill="${c}"/><path d="M2 0 L27 0" stroke="#3f7a33" stroke-width="1.2"/></g>`;

// ---------- gelas tinggi (minuman dingin) ----------
// layers: [porsi, warna] dari bawah ke atas
function tallGlass({ layers, top = 128, ice = 0, straw, garnish = '', foam, drizzle, swirl }) {
  seed = 7;
  const G = 'M128 96 L272 96 L256 318 Q255 326 247 326 L153 326 Q145 326 144 318 Z';
  const total = layers.reduce((s, l) => s + l[0], 0);
  let y = 326;
  const h = 326 - top;
  let body = '';
  for (const [p, c] of layers) {
    const lh = (h * p) / total;
    body += `<rect x="100" y="${y - lh - 6}" width="200" height="${lh + 6}" fill="${c}"/>`;
    y -= lh;
  }
  if (swirl) body += `<path d="M130 ${top + 70} C170 ${top + 40} 200 ${top + 110} 270 ${top + 60} L270 ${top + 90} C210 ${top + 140} 170 ${top + 70} 130 ${top + 110}Z" fill="${swirl}" opacity="0.8"/>`;
  if (drizzle) body += `<path d="M140 ${top + 4} C160 ${top + 60} 150 ${top + 120} 175 ${top + 190} M262 ${top + 4} C240 ${top + 50} 255 ${top + 110} 230 ${top + 170}" stroke="${drizzle}" stroke-width="7" fill="none" stroke-linecap="round" opacity="0.85"/>`;
  if (foam) body += `<rect x="100" y="${top - 2}" width="200" height="22" fill="${foam}"/><path d="M128 ${top + 20} q12 8 24 0 q12 8 24 0 q12 8 24 0 q12 8 24 0 q12 8 24 0 q12 8 24 0" fill="${foam}"/>`;
  let cubes = '';
  for (let i = 0; i < ice; i++) {
    const cx = 150 + (i % 3) * 38 + r(-6, 6);
    const cy = top + 8 + Math.floor(i / 3) * 40 + r(-4, 8);
    cubes += `<rect x="${cx}" y="${cy}" width="36" height="34" rx="7" transform="rotate(${r(-18, 18)} ${cx + 18} ${cy + 17})" fill="#fff" opacity="0.32" stroke="#fff" stroke-opacity="0.6"/>`;
  }
  const strawSvg = straw ? `<path d="M222 40 L236 40 L222 300 L210 300 Z" fill="${straw}"/><path d="M222 40 L229 40 L216 300 L210 300Z" fill="#fff" opacity="0.25"/>` : '';
  return (
    shadow(200, 330, 95) +
    strawSvg +
    `<clipPath id="gl"><path d="${G}"/></clipPath>` +
    `<g clip-path="url(#gl)"><rect x="100" y="90" width="200" height="240" fill="#fff" opacity="0.18"/>${body}${cubes}<path d="M${top > 0 ? 128 : 128} ${top} L272 ${top}" stroke="#fff" stroke-opacity="0.35" stroke-width="2"/></g>` +
    `<path d="${G}" fill="none" stroke="#fff" stroke-width="4" opacity="0.85"/>` +
    `<path d="M142 110 L156 300" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity="0.45"/>` +
    `<ellipse cx="200" cy="96" rx="72" ry="6" fill="none" stroke="#fff" stroke-width="3" opacity="0.8"/>` +
    garnish
  );
}
const citrus = (x, y, c1, c2, rr = 34) =>
  `<g transform="translate(${x} ${y})"><circle r="${rr}" fill="${c1}"/><circle r="${rr - 5}" fill="${c2}"/>${Array.from({ length: 8 }, (_, i) => `<path d="M0 0 L${(Math.cos((i * Math.PI) / 4) * (rr - 8)).toFixed(1)} ${(Math.sin((i * Math.PI) / 4) * (rr - 8)).toFixed(1)}" stroke="${c1}" stroke-width="2.5" opacity="0.7"/>`).join('')}<circle r="4" fill="${c1}"/></g>`;

// ---------- cangkir panas + tatakan ----------
function cup({ coffee = '#6b3e1f', crema = '#c58a52', art = 'heart', cupColor = '#fbf7f1', small = false, toppings = '' }) {
  const s = small ? 0.78 : 1;
  const art_ =
    art === 'heart'
      ? `<path d="M200 205 C176 190 176 170 192 168 C198 168 200 174 200 176 C200 174 202 168 208 168 C224 170 224 190 200 205Z" fill="#fbefe0"/>`
      : art === 'leaf'
        ? `<path d="M200 206 L200 166" stroke="#fbefe0" stroke-width="3"/>${[0, 1, 2, 3, 4].map((i) => `<path d="M${180 + i * 2} ${172 + i * 7} Q200 ${166 + i * 7} ${220 - i * 2} ${172 + i * 7}" stroke="#fbefe0" stroke-width="5" fill="none" stroke-linecap="round"/>`).join('')}`
        : art === 'ring'
          ? `<ellipse cx="200" cy="186" rx="44" ry="11" fill="none" stroke="#d9a46a" stroke-width="4" opacity="0.8"/>`
          : '';
  return (
    `<g transform="translate(200 300) scale(${s}) translate(-200 -300)">` +
    shadow(200, 318, 140, 16, 0.2) +
    `<ellipse cx="200" cy="300" rx="138" ry="26" fill="#e9e2d8"/><ellipse cx="200" cy="296" rx="138" ry="24" fill="${cupColor}"/><ellipse cx="200" cy="296" rx="70" ry="11" fill="#000" opacity="0.06"/>` +
    `<path d="M276 210 C330 200 334 262 270 262" stroke="${cupColor}" stroke-width="18" fill="none"/><path d="M276 210 C330 200 334 262 270 262" stroke="#000" stroke-opacity="0.07" stroke-width="18" fill="none"/>` +
    `<path d="M112 186 L288 186 C286 250 262 292 200 294 C138 292 114 250 112 186Z" fill="${cupColor}"/>` +
    `<path d="M240 190 C238 250 222 286 196 293 C262 292 286 250 288 186Z" fill="#000" opacity="0.06"/>` +
    `<path d="M128 200 C130 240 144 268 164 282" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round" opacity="0.8"/>` +
    `<ellipse cx="200" cy="186" rx="88" ry="22" fill="${cupColor}"/><ellipse cx="200" cy="187" rx="80" ry="18" fill="${coffee}"/><ellipse cx="200" cy="187" rx="72" ry="15" fill="${crema}"/>` +
    `<g transform="translate(200 187) scale(1 0.42) translate(-200 -187)">${art_}</g>${toppings}</g>`
  );
}

// ---------- piring 3/4 ----------
const plate = (c = '#fbf8f3', rim = '#ece4d8', cy = 252, rx = 165, ry = 74) =>
  shadow(200, cy + 24, rx - 5, 20, 0.2) +
  `<ellipse cx="200" cy="${cy + 6}" rx="${rx}" ry="${ry}" fill="${rim}"/><ellipse cx="200" cy="${cy}" rx="${rx}" ry="${ry}" fill="${c}"/><ellipse cx="200" cy="${cy + 4}" rx="${rx - 34}" ry="${ry - 18}" fill="#000" opacity="0.04"/>`;
// ---------- mangkuk ----------
const bowl = (inside, c = '#fbf8f3', band = '#c9573f', rx = 118, y = 205) =>
  shadow(200, 322, 100, 15, 0.22) +
  `<ellipse cx="200" cy="${y}" rx="${rx}" ry="30" fill="${c}"/>${inside}` +
  `<path d="M${200 - rx} ${y} C${200 - rx + 6} 290 ${200 - 40} 312 200 312 C${200 + 40} 312 ${200 + rx - 6} 290 ${200 + rx} ${y} C${200 + rx - 40} ${y + 36} ${200 - rx + 40} ${y + 36} ${200 - rx} ${y}Z" fill="${c}"/>` +
  `<path d="M${200 - rx + 6} ${y + 26} C${200 - rx + 60} ${y + 56} ${200 + rx - 60} ${y + 56} ${200 + rx - 6} ${y + 26}" stroke="${band}" stroke-width="6" fill="none"/>` +
  `<path d="M${200 - rx + 18} ${y + 30} C${200 - rx + 26} ${y + 70} 150 300 182 306" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round" opacity="0.7"/>` +
  `<path d="M${200 + rx - 20} ${y + 30} C${200 + rx - 30} ${y + 72} 250 302 214 310 C252 306 ${200 + rx - 8} 280 ${200 + rx} ${y}Z" fill="#000" opacity="0.07"/>` +
  `<rect x="168" y="306" width="64" height="12" rx="4" fill="${c}"/>`;

function grains(cx, cy, rx, ry, n, c, len = 6) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = r(0, Math.PI * 2);
    const d = Math.sqrt(rnd());
    const x = cx + Math.cos(a) * rx * d;
    const y = cy + Math.sin(a) * ry * d;
    s += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${len / 2}" ry="${len / 5}" transform="rotate(${r(0, 180).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${c}"/>`;
  }
  return s;
}
function bits(cx, cy, rx, ry, n, colors, size = [3, 6]) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = r(0, Math.PI * 2);
    const d = Math.sqrt(rnd());
    const x = cx + Math.cos(a) * rx * d;
    const y = cy + Math.sin(a) * ry * d;
    const z = r(size[0], size[1]);
    s += `<rect x="${(x - z / 2).toFixed(1)}" y="${(y - z / 2).toFixed(1)}" width="${z.toFixed(1)}" height="${(z * 0.7).toFixed(1)}" rx="1.5" transform="rotate(${r(0, 90).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${colors[i % colors.length]}"/>`;
  }
  return s;
}
const riceMound = (cx, cy, w, h, base, grain, extra = '') =>
  `<path d="M${cx - w} ${cy} C${cx - w} ${cy - h * 1.3} ${cx + w} ${cy - h * 1.3} ${cx + w} ${cy} C${cx + w * 0.6} ${cy + h * 0.35} ${cx - w * 0.6} ${cy + h * 0.35} ${cx - w} ${cy}Z" fill="${base}"/>` +
  `<path d="M${cx + w * 0.2} ${cy - h * 0.9} C${cx + w * 0.8} ${cy - h * 0.7} ${cx + w} ${cy - h * 0.2} ${cx + w} ${cy} C${cx + w * 0.6} ${cy + h * 0.35} ${cx} ${cy + h * 0.3} ${cx - w * 0.2} ${cy + h * 0.25}Z" fill="#000" opacity="0.06"/>` +
  grains(cx, cy - h * 0.45, w * 0.9, h * 0.6, Math.round(w * 1.4), grain) +
  extra;
const egg = (x, y, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-46 4 C-56 -20 -30 -34 -8 -30 C12 -40 44 -30 46 -8 C58 10 34 30 8 26 C-14 34 -44 26 -46 4Z" fill="#fffdf6"/><path d="M-46 4 C-50 14 -40 24 -26 26 C-44 20 -50 10 -46 4Z" fill="#e9b97a" opacity="0.6"/><ellipse cx="2" cy="-4" rx="18" ry="14" fill="#f7a51c"/><ellipse cx="-4" cy="-9" rx="6" ry="4" fill="#fff" opacity="0.6"/></g>`;
const cucumber = (x, y) => `<g transform="translate(${x} ${y})"><ellipse rx="16" ry="9" fill="#3f8a3a"/><ellipse rx="13" ry="7" fill="#cfe8a5"/><ellipse rx="6" ry="3" fill="#b5d686"/></g>`;
const cracker = (x, y, s = 1, c = '#f6e3b0') => {
  let p = '';
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = 30 + r(-5, 5);
    p += `${i ? 'L' : 'M'}${(Math.cos(a) * rr).toFixed(1)} ${(Math.sin(a) * rr * 0.6).toFixed(1)} `;
  }
  return `<g transform="translate(${x} ${y}) scale(${s}) rotate(${r(-15, 15).toFixed(0)})"><path d="${p}Z" fill="${c}" stroke="#e2c27a" stroke-width="1.5"/>${bits(0, 0, 22, 12, 7, ['#e9cf8e'], [2, 4])}</g>`;
};
const chili = (x, y, rot = 0, c = '#d62f1f') => `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M0 0 C14 -6 34 -4 46 8 C30 4 14 6 0 6Z" fill="${c}"/><path d="M0 0 C-6 -2 -10 -8 -12 -12" stroke="#3f7a33" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
const noodles = (cx, cy, w, h, c, dark, n = 16) => {
  let s = '';
  for (let i = 0; i < n; i++) {
    const y = cy - h / 2 + (i / n) * h + r(-4, 4);
    const x0 = cx - w * (0.7 + r(0, 0.3)) * Math.sqrt(1 - Math.pow((y - cy) / (h / 1.6), 2));
    const x1 = cx + (cx - x0);
    let d = `M${x0.toFixed(1)} ${y.toFixed(1)}`;
    const seg = 6;
    for (let k = 1; k <= seg; k++) {
      const x = x0 + ((x1 - x0) * k) / seg;
      d += ` Q${(x - (x1 - x0) / seg / 2).toFixed(1)} ${(y + (k % 2 ? -9 : 9)).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    s += `<path d="${d}" stroke="${i % 3 ? c : dark}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  }
  return s;
};
const steam = (x, y) =>
  `<g opacity="0.55" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"><path d="M${x - 24} ${y} c-10 -14 10 -22 0 -40"/><path d="M${x} ${y - 6} c-10 -14 10 -22 0 -40"/><path d="M${x + 24} ${y} c-10 -14 10 -22 0 -40"/></g>`;

// ---------- botol ----------
function bottle({ liquid, cap = '#2b2b2b', label = '#f6efe2', labelText = '', big = false, line = '#6b3e1f' }) {
  const w = big ? 64 : 48;
  const top = big ? 70 : 100;
  const B = `M${200 - 18} ${top} L${200 + 18} ${top} L${200 + 18} ${top + 34} C${200 + 18} ${top + 54} ${200 + w} ${top + 60} ${200 + w} ${top + 96} L${200 + w} 312 Q${200 + w} 326 ${200 + w - 14} 326 L${200 - w + 14} 326 Q${200 - w} 326 ${200 - w} 312 L${200 - w} ${top + 96} C${200 - w} ${top + 60} ${200 - 18} ${top + 54} ${200 - 18} ${top + 34}Z`;
  return (
    shadow(200, 330, w + 26, 12) +
    `<clipPath id="bt"><path d="${B}"/></clipPath><g clip-path="url(#bt)"><rect x="100" y="${top}" width="200" height="300" fill="#fff" opacity="0.25"/><rect x="100" y="${top + 70}" width="200" height="300" fill="${liquid}"/></g>` +
    `<path d="${B}" fill="none" stroke="#fff" stroke-width="3" opacity="0.8"/>` +
    `<rect x="${200 - 22}" y="${top - 26}" width="44" height="30" rx="5" fill="${cap}"/>` +
    `<rect x="${200 - w}" y="${top + 140}" width="${w * 2}" height="${big ? 96 : 80}" fill="${label}"/>` +
    `<rect x="${200 - w}" y="${top + 140}" width="${w * 2}" height="8" fill="${line}"/><rect x="${200 - w}" y="${top + (big ? 228 : 212)}" width="${w * 2}" height="8" fill="${line}"/>` +
    `<text x="200" y="${top + (big ? 200 : 188)}" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="${big ? 30 : 22}" fill="${line}">${labelText}</text>` +
    `<path d="M${200 - w + 10} ${top + 100} L${200 - w + 10} 312" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity="0.45"/>`
  );
}

// ---------- nampan ----------
const tray = () =>
  shadow(200, 316, 175, 18, 0.2) + `<path d="M30 250 L80 170 L320 170 L370 250 Z" fill="#b9814f"/><path d="M30 250 L370 250 L370 262 L30 262Z" fill="#8f5f36"/><path d="M48 244 L88 178 L312 178 L352 244Z" fill="#cf9963"/>`;

const toast = (x, y, s = 1, top = '') =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-50 -10 L44 -26 L56 18 L-38 34Z" fill="#a8652d"/><path d="M-44 -10 L42 -22 L50 14 L-34 28Z" fill="#e9b66e"/>${top}</g>`;

// ================= daftar menu =================
const BG = {
  kopi: ['#f3e3cf', '#e2c6a5'],
  nonkopi: ['#eaf1df', '#d3e2c1'],
  teh: ['#f6ecc9', '#e8d79d'],
  jus: ['#fde3cf', '#f6c7a4'],
  nasi: ['#fbeedd', '#f0d6b6'],
  mie: ['#fde6d8', '#f1c6ad'],
  camilan: ['#fff1cf', '#f5dc9c'],
  roti: ['#f6e7d6', '#e7cdb1'],
  dessert: ['#f7e3ea', '#ebc6d3'],
  paket: ['#e6efe9', '#c9ddd0'],
  tambahan: ['#f1ede6', '#ddd5c8'],
  botol: ['#e5e9f1', '#c9d1df'],
};

const ART = {
  Espresso: [BG.kopi, () => cup({ small: true, coffee: '#4a2812', crema: '#b9773f', art: 'ring' })],
  Americano: [BG.kopi, () => tallGlass({ layers: [[1, '#3a1f0e'], [1, '#4d2a12']], ice: 6, straw: '#2f2f2f', top: 120 })],
  'Kopi Susu Gula Aren': [BG.kopi, () => tallGlass({ layers: [[1.1, '#7a4a1e'], [2, '#e8d6bd'], [1, '#a46a3a']], ice: 5, straw: '#c9824a', swirl: '#c69a6b', top: 118 })],
  Cappuccino: [BG.kopi, () => cup({ coffee: '#6b3e1f', crema: '#e9d2b2', art: 'heart' }) + steam(200, 120)],
  'Caffe Latte': [BG.kopi, () => cup({ coffee: '#7b4a26', crema: '#c78f58', art: 'leaf', cupColor: '#e8f0f2' }) + steam(200, 120)],
  'V60 Single Origin': [
    BG.kopi,
    () =>
      shadow(200, 330, 90) +
      `<clipPath id="sv"><path d="M130 220 C120 270 140 326 200 326 C260 326 280 270 270 220Z"/></clipPath>` +
      `<g clip-path="url(#sv)"><rect x="100" y="200" width="200" height="140" fill="#fff" opacity="0.3"/><rect x="100" y="262" width="200" height="80" fill="#6e2f12"/><rect x="100" y="262" width="200" height="6" fill="#a7552a"/></g>` +
      `<path d="M130 220 C120 270 140 326 200 326 C260 326 280 270 270 220Z" fill="none" stroke="#fff" stroke-width="4" opacity="0.85"/>` +
      `<path d="M262 236 C300 240 300 290 262 296" stroke="#fff" stroke-width="7" fill="none" opacity="0.7"/>` +
      `<rect x="120" y="206" width="160" height="16" rx="6" fill="#f4f1ec"/>` +
      `<path d="M112 92 L288 92 L226 206 L174 206Z" fill="#f4f1ec"/><path d="M112 92 L288 92 L226 206 L210 206Z" fill="#000" opacity="0.06"/>` +
      `<path d="M124 96 L276 96 L222 190 L178 190Z" fill="#fff" opacity="0.6"/><ellipse cx="200" cy="96" rx="72" ry="10" fill="#8a5330"/>` +
      `<path d="M200 206 L200 262" stroke="#7a3514" stroke-width="4"/>` +
      `<path d="M150 112 L170 190 M200 112 L200 190 M250 112 L230 190" stroke="#e8e1d6" stroke-width="3"/>`,
  ],
  'Matcha Latte': [BG.nonkopi, () => tallGlass({ layers: [[2, '#f3efe3'], [1.3, '#7fae4e']], ice: 5, straw: '#3e7a3a', swirl: '#a7c779', top: 118 })],
  'Coklat Panas': [
    BG.nonkopi,
    () =>
      cup({ coffee: '#4a2714', crema: '#6b3a1f', art: '', cupColor: '#f2d2c9' }) +
      `<g>${[[176, 182], [204, 178], [228, 186], [192, 192]].map(([x, y]) => `<rect x="${x - 10}" y="${y - 8}" width="22" height="16" rx="5" fill="#fff7f2" stroke="#f0d9cf"/>`).join('')}</g>` +
      steam(200, 120),
  ],
  'Red Velvet Latte': [BG.nonkopi, () => tallGlass({ layers: [[1.8, '#f4ece6'], [1.4, '#b52a3a']], ice: 5, straw: '#e9e2dc', swirl: '#d36677', foam: '#fbf3ee', top: 120 })],
  'Teh Tarik': [BG.teh, () => tallGlass({ layers: [[1, '#b9824c'], [1, '#c9955e']], foam: '#f2ddbf', top: 126 })],
  'Lemon Tea': [BG.teh, () => tallGlass({ layers: [[1, '#b85a12'], [1, '#d6801f']], ice: 6, straw: '#f3d34a', top: 120, garnish: citrus(266, 104, '#e9c21c', '#fbf0a4') + leaf(150, 92, -20, 1) })],
  'Teh Melati': [
    BG.teh,
    () =>
      shadow(200, 318, 140, 16, 0.2) +
      `<ellipse cx="200" cy="300" rx="138" ry="26" fill="#e9e2d8"/><ellipse cx="200" cy="296" rx="138" ry="24" fill="#fbf7f1"/>` +
      `<path d="M276 214 C324 206 326 258 270 260" stroke="#fff" stroke-width="10" fill="none" opacity="0.8"/>` +
      `<path d="M112 186 L288 186 C286 250 262 292 200 294 C138 292 114 250 112 186Z" fill="#e7c45a" opacity="0.85"/>` +
      `<path d="M112 186 L288 186 C286 250 262 292 200 294 C138 292 114 250 112 186Z" fill="none" stroke="#fff" stroke-width="4" opacity="0.8"/>` +
      `<ellipse cx="200" cy="186" rx="88" ry="20" fill="#f1d77a"/><ellipse cx="200" cy="186" rx="88" ry="20" fill="none" stroke="#fff" stroke-width="3" opacity="0.8"/>` +
      [[170, 184], [214, 180], [236, 190]].map(([x, y]) => `<g transform="translate(${x} ${y}) scale(1 0.5)">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-8" rx="5" ry="9" transform="rotate(${a})" fill="#fffdf5"/>`).join('')}<circle r="3" fill="#f2c94c"/></g>`).join('') +
      `<path d="M132 200 C134 240 146 266 164 280" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" opacity="0.6"/>` +
      steam(200, 140),
  ],
  'Thai Tea': [BG.teh, () => tallGlass({ layers: [[1.4, '#e0741f'], [1, '#f0a35a']], ice: 5, straw: '#f2e4d2', swirl: '#f7e1c6', top: 118 })],
  'Jus Alpukat': [BG.jus, () => tallGlass({ layers: [[1, '#b9cf6a'], [1, '#a7c25a']], straw: '#4b8a3e', drizzle: '#4a2510', top: 112, garnish: `<path d="M136 104 C160 90 240 90 264 104 C240 116 160 116 136 104Z" fill="#c6d97c"/>` })],
  'Mango Smoothie': [BG.jus, () => tallGlass({ layers: [[1, '#f6a623'], [1, '#f8b84a']], straw: '#e44b4b', foam: '#fbd27a', top: 112, garnish: `<g transform="translate(262 106) rotate(20)"><rect x="-22" y="-16" width="44" height="32" rx="10" fill="#f8a21b"/><path d="M-22 -4 L22 -4 M-22 6 L22 6 M-8 -16 L-8 16 M6 -16 L6 16" stroke="#e08a0c" stroke-width="2"/></g>` + leaf(140, 98, -30, 1.1) })],
  'Jus Jeruk': [BG.jus, () => tallGlass({ layers: [[1, '#f68b1f'], [1, '#f9a23b']], ice: 3, straw: '#ffffff', top: 116, garnish: citrus(266, 104, '#f2840f', '#ffbf5a') })],
  'Nasi Goreng Kampung': [
    BG.nasi,
    () => {
      seed = 11;
      return (
        plate() +
        riceMound(180, 268, 92, 78, '#c88745', '#e0a868', bits(180, 236, 80, 36, 22, ['#d62f1f', '#3f8a3a', '#8a4b20'], [4, 7])) +
        egg(212, 198, 0.95) +
        cucumber(300, 262) +
        cucumber(318, 238) +
        cracker(108, 210, 0.9) +
        `<path d="M290 214 l10 -6 l8 8 l-10 6z" fill="#3f8a3a"/>`
      );
    },
  ],
  'Chicken Katsu Rice': [
    BG.nasi,
    () => {
      seed = 12;
      return (
        plate() +
        riceMound(140, 270, 70, 70, '#fbf8f0', '#e9e2d2') +
        [0, 1, 2, 3].map((i) => `<g transform="translate(${212 + i * 26} ${250 - i * 6}) rotate(-12)"><rect x="-14" y="-38" width="30" height="76" rx="8" fill="#d98a32"/><rect x="-10" y="-34" width="22" height="68" rx="6" fill="#e9a54b"/>${bits(1, 0, 10, 30, 10, ['#c47422', '#f5c77a'], [2, 4])}<rect x="14" y="-36" width="4" height="72" fill="#fbf1de"/></g>`).join('') +
        `<path d="M206 236 C220 226 236 246 250 232 C264 220 278 240 292 226" stroke="#4a2410" stroke-width="5" fill="none" stroke-linecap="round"/>` +
        bits(250, 300, 50, 10, 26, ['#a6cf68', '#d6eaa3'], [5, 9])
      );
    },
  ],
  'Nasi Ayam Sambal Matah': [
    BG.nasi,
    () => {
      seed = 13;
      return (
        plate() +
        riceMound(140, 268, 70, 70, '#fbf8f0', '#e9e2d2') +
        `<path d="M196 236 C200 200 270 190 300 214 C322 232 314 274 280 280 C246 288 200 272 196 236Z" fill="#a8521f"/><path d="M206 236 C214 212 266 204 290 220 C304 232 300 262 276 266 C244 272 210 260 206 236Z" fill="#c8682a"/>` +
        `<path d="M226 224 l40 -4 M224 244 l52 -2 M236 260 l36 -2" stroke="#6b2e10" stroke-width="4" stroke-linecap="round" opacity="0.7"/>` +
        bits(250, 232, 46, 22, 40, ['#e2342a', '#f3a7a0', '#f6d9e6', '#5fa04e', '#ff7a3d'], [4, 8]) +
        leaf(94, 276, 20, 1.2) +
        cucumber(300, 290)
      );
    },
  ],
  'Mie Goreng Jawa': [
    BG.mie,
    () => {
      seed = 21;
      return plate() + `<ellipse cx="200" cy="246" rx="112" ry="48" fill="#a35f2a"/>` + noodles(200, 236, 110, 70, '#c98443', '#8a4b20', 18) + bits(200, 226, 90, 34, 26, ['#3f8a3a', '#d62f1f', '#f3e1b6'], [4, 8]) + egg(230, 214, 0.6) + cracker(110, 214, 0.7);
    },
  ],
  'Mie Kuah Pedas': [
    BG.mie,
    () => {
      seed = 22;
      return bowl(`<ellipse cx="200" cy="206" rx="108" ry="25" fill="#c8361d"/><ellipse cx="190" cy="200" rx="70" ry="12" fill="#e0552f" opacity="0.7"/>` + noodles(196, 200, 70, 28, '#f3d27a', '#e6b850', 8) + bits(200, 204, 90, 18, 26, ['#3f8a3a', '#7a1a10', '#fff2d6'], [4, 7]) + chili(218, 192, -10) + leaf(150, 196, 10, 0.9), '#2b2b2b', '#d6a04a') + steam(200, 150);
    },
  ],
  'Kentang Goreng': [
    BG.camilan,
    () => {
      seed = 31;
      let fries = '';
      for (let i = 0; i < 14; i++) {
        const x = 140 + i * 9 + r(-4, 4);
        const h = r(90, 140);
        fries += `<rect x="${x}" y="${230 - h}" width="15" height="${h + 20}" rx="3" fill="${i % 3 ? '#f6c544' : '#eab03a'}" transform="rotate(${r(-14, 14).toFixed(0)} ${x} 230)"/>`;
      }
      return shadow(200, 330, 100) + fries + `<path d="M126 200 L274 200 L254 324 L146 324Z" fill="#d93a2f"/><path d="M126 200 L274 200 L270 224 L130 224Z" fill="#b82c23"/><path d="M200 240 c-20 0 -30 30 0 50 c30 -20 20 -50 0 -50z" fill="#fff" opacity="0.9"/><path d="M190 256 c6 -6 14 -6 20 0" stroke="#d93a2f" stroke-width="4" fill="none"/>`;
    },
  ],
  'Pisang Goreng Madu': [
    BG.camilan,
    () => {
      seed = 32;
      const banana = (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M-62 0 C-52 -26 52 -26 62 0 C52 22 -52 22 -62 0Z" fill="#c9822f"/><path d="M-54 -2 C-42 -20 42 -20 54 -2 C42 14 -42 14 -54 -2Z" fill="#e7a84a"/>${bits(0, -2, 46, 10, 14, ['#f6cf7a', '#b56f22'], [3, 5])}</g>`;
      return plate() + banana(160, 260, -14) + banana(236, 250, 12) + banana(196, 214, -4) + `<path d="M130 230 C170 200 200 260 240 220 C260 200 280 240 296 226" stroke="#e08a0c" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.85"/><path d="M150 252 C180 240 210 280 250 250" stroke="#f2a31c" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.8"/>`;
    },
  ],
  'Cireng Rujak': [
    BG.camilan,
    () => {
      seed = 33;
      const c = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><ellipse rx="44" ry="22" fill="#e9d9b8"/><ellipse rx="38" ry="17" cy="-3" fill="#f6ecd6"/>${bits(0, -3, 30, 12, 8, ['#e6d3a8'], [3, 5])}</g>`;
      return plate() + c(130, 262, 1) + c(196, 282, 1) + c(170, 222, 0.95) + c(240, 240, 0.9) + `<g transform="translate(296 226)"><ellipse rx="42" ry="20" cy="6" fill="#e6ded2"/><ellipse rx="42" ry="18" fill="#fbf8f3"/><ellipse rx="32" ry="12" fill="#8b2c14"/>${bits(0, 0, 24, 8, 10, ['#e2342a', '#c76a2a'], [3, 5])}</g>`;
    },
  ],
  'Tahu Cabai Garam': [
    BG.camilan,
    () => {
      seed = 34;
      const cube = (x, y) => `<g transform="translate(${x} ${y})"><path d="M-22 -10 L0 -20 L22 -10 L0 0Z" fill="#f1c26a"/><path d="M-22 -10 L0 0 L0 24 L-22 14Z" fill="#d8962f"/><path d="M22 -10 L0 0 L0 24 L22 14Z" fill="#c4801f"/></g>`;
      const pos = [[150, 240], [196, 226], [242, 240], [126, 272], [172, 264], [218, 268], [264, 270], [196, 296], [150, 300], [242, 300]];
      return plate() + pos.map(([x, y]) => cube(x, y)).join('') + bits(196, 260, 110, 46, 46, ['#d62f1f', '#3f8a3a', '#f3e9c9', '#ff7a3d'], [4, 7]);
    },
  ],
  'Roti Bakar Coklat Keju': [
    BG.roti,
    () => {
      seed = 41;
      const top = `<path d="M-40 -8 C-20 -2 0 -14 20 -6 C30 -2 40 -10 44 -4" stroke="#4a2410" stroke-width="7" fill="none" stroke-linecap="round"/>${bits(0, 2, 36, 14, 26, ['#f7d64a', '#f2c02a'], [4, 9])}`;
      return plate() + toast(170, 270, 1.1, top) + toast(226, 224, 1.05, top);
    },
  ],
  'Croissant Butter': [
    BG.roti,
    () => {
      const seg = (x, y, w, h, rot, c) => `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" transform="rotate(${rot} ${x} ${y})" fill="${c}"/>`;
      return (
        plate() +
        seg(112, 262, 34, 18, -35, '#b8692a') +
        seg(288, 262, 34, 18, 35, '#b8692a') +
        seg(144, 240, 38, 28, -20, '#d18a3c') +
        seg(256, 240, 38, 28, 20, '#d18a3c') +
        seg(200, 228, 46, 38, 0, '#e3a04e') +
        `<path d="M166 210 C176 250 178 250 172 270 M232 210 C222 250 222 250 228 270" stroke="#b8692a" stroke-width="4" fill="none" opacity="0.7"/>` +
        `<ellipse cx="190" cy="210" rx="26" ry="10" fill="#fff" opacity="0.25"/>`
      );
    },
  ],
  'Banana Bread': [
    BG.roti,
    () => {
      seed = 43;
      const slice = (x, y) => `<g transform="translate(${x} ${y})"><path d="M-60 -50 C-62 -78 62 -78 60 -50 L60 40 L-60 40Z" fill="#7a4319"/><path d="M-52 -46 C-52 -66 52 -66 52 -46 L52 34 L-52 34Z" fill="#c98a4e"/>${bits(0, -6, 44, 34, 22, ['#8a4b20', '#e8b37a'], [3, 6])}<path d="M-60 40 L60 40 L72 48 L-48 48Z" fill="#5e3414"/></g>`;
      return plate() + slice(150, 240) + slice(236, 226) + `<g transform="translate(266 168)"><ellipse rx="20" ry="9" fill="#f6e7a6"/><ellipse rx="14" ry="6" fill="#fbf2c9"/></g>`;
    },
  ],
  Affogato: [
    BG.dessert,
    () =>
      shadow(200, 330, 100) +
      `<path d="M116 170 L284 170 C280 260 252 318 200 320 C148 318 120 260 116 170Z" fill="#fff" opacity="0.3"/>` +
      `<clipPath id="af"><path d="M116 170 L284 170 C280 260 252 318 200 320 C148 318 120 260 116 170Z"/></clipPath><g clip-path="url(#af)"><rect x="100" y="250" width="200" height="80" fill="#5a2e12"/><rect x="100" y="246" width="200" height="8" fill="#a9662f"/></g>` +
      `<path d="M136 182 C120 140 160 110 200 112 C240 110 280 140 264 182 C250 196 150 196 136 182Z" fill="#fbf4e3"/><path d="M150 176 C142 150 160 128 186 124" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round"/>` +
      `<path d="M190 112 C186 140 214 150 206 190 C220 160 196 140 214 114Z" fill="#6b3a17"/><path d="M226 150 C232 170 246 176 240 210" stroke="#6b3a17" stroke-width="7" fill="none" stroke-linecap="round"/>` +
      `<path d="M116 170 L284 170 C280 260 252 318 200 320 C148 318 120 260 116 170Z" fill="none" stroke="#fff" stroke-width="4" opacity="0.85"/>`,
  ],
  'Puding Coklat': [
    BG.dessert,
    () =>
      plate('#fbf8f3', '#ece4d8', 270, 150, 56) +
      `<path d="M126 266 C122 200 150 140 200 138 C250 140 278 200 274 266 C250 286 150 286 126 266Z" fill="#5b2d14"/><path d="M220 146 C252 160 270 210 268 262 C258 274 236 280 220 282Z" fill="#000" opacity="0.15"/>` +
      `<path d="M150 170 C176 154 224 154 250 170 C252 190 240 194 240 210 C238 222 230 222 230 206 C226 190 214 200 214 214 C212 230 200 230 200 214 C198 196 186 196 184 212 C182 226 170 222 170 206 C168 192 156 196 150 186Z" fill="#3a1a09"/>` +
      `<path d="M160 168 C170 158 182 154 192 152" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.45"/>` +
      leaf(196, 136, -60, 0.9) +
      leaf(204, 140, -120, 0.9),
  ],
  'Es Krim Vanila': [
    BG.dessert,
    () => {
      const scoop = (x, y, c) => `<g transform="translate(${x} ${y})"><path d="M-46 10 C-56 -30 -24 -52 0 -52 C24 -52 56 -30 46 10 C40 4 34 14 26 8 C18 16 10 6 0 12 C-10 6 -18 16 -26 8 C-34 14 -40 4 -46 10Z" fill="${c}"/><path d="M-30 -20 C-26 -36 -12 -44 2 -44" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.8"/></g>`;
      return bowl(scoop(166, 196, '#fbf1d2') + scoop(234, 196, '#fdf5df') + scoop(200, 162, '#fbf0cc') + `<rect x="248" y="110" width="18" height="70" rx="4" transform="rotate(20 257 145)" fill="#e2a55a"/><path d="M250 120 L268 126 M247 132 L265 138 M244 144 L262 150" stroke="#c98a3e" stroke-width="2" transform="rotate(20 257 145)"/>` + `<circle cx="200" cy="112" r="10" fill="#c8102e"/><path d="M200 102 C204 90 212 86 218 84" stroke="#5a7a2a" stroke-width="3" fill="none"/>`, '#fbf8f3', '#e7a3b6', 112, 208);
    },
  ],
  'Paket Sarapan': [
    BG.paket,
    () => {
      seed = 51;
      return tray() + `<g transform="translate(112 206) scale(0.8)">${toast(0, 0, 1, bits(0, 2, 36, 14, 16, ['#f7d64a'], [4, 8]))}</g>` + `<g transform="translate(204 222) scale(0.72)">${egg(0, 0)}</g>` + `<g transform="translate(286 208) scale(0.52) translate(-200 -260)">${cup({ coffee: '#6b3e1f', crema: '#e9d2b2', art: 'heart' })}</g>`;
    },
  ],
  'Paket Makan Siang': [
    BG.paket,
    () => {
      seed = 52;
      return (
        tray() +
        riceMound(120, 232, 46, 44, '#fbf8f0', '#e9e2d2') +
        `<path d="M168 218 C172 190 226 186 246 204 C262 218 254 246 230 248 C204 252 168 242 168 218Z" fill="#c8682a"/><path d="M188 212 l36 -4 M186 228 l44 -2" stroke="#6b2e10" stroke-width="3" stroke-linecap="round" opacity="0.7"/>` +
        bits(206, 214, 28, 12, 18, ['#e2342a', '#5fa04e', '#f3a7a0'], [3, 6]) +
        cucumber(176, 240) +
        `<g transform="translate(300 214) scale(0.42) translate(-200 -326)">${tallGlass({ layers: [[1, '#b85a12'], [1, '#d6801f']], ice: 3, top: 130 }).replace(shadow(200, 330, 95), '')}</g>`
      );
    },
  ],
  'Nasi Putih': [BG.tambahan, () => (seed = 61, bowl(riceMound(200, 214, 100, 70, '#fdfbf5', '#ebe5d6'), '#fbf8f3', '#6a8fb3'))],
  'Telur Ceplok': [BG.tambahan, () => plate() + egg(200, 244, 1.7)],
  Kerupuk: [
    BG.tambahan,
    () => {
      seed = 63;
      return bowl(cracker(160, 190, 1.1) + cracker(236, 186, 1.1) + cracker(196, 160, 1.2) + cracker(200, 206, 1.1) + cracker(150, 150, 0.9) + cracker(250, 146, 0.95), '#d9b77e', '#a97a3c');
    },
  ],
  'Kopi Susu 1 Liter': [BG.botol, () => bottle({ liquid: '#b88457', big: true, labelText: '1 L', cap: '#3a2414', line: '#6b3e1f' })],
  'Cold Brew Botol': [BG.botol, () => bottle({ liquid: '#3a1c0b', labelText: 'COLD', cap: '#1f1f1f', line: '#2a5d8f', label: '#eef3f8' })],
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const [name, [bg, draw]] of Object.entries(ART)) {
    seed = 1 + name.length;
    writeFileSync(join(OUT, `${slug(name)}.svg`), svg(bg, draw()));
  }
  console.log(`${Object.keys(ART).length} gambar dibuat di ${OUT}`);
}
