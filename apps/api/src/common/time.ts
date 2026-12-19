/** Zona waktu outlet untuk batas "hari ini" dan nomor transaksi. Default WIB. */
export const APP_TZ = process.env.APP_TZ ?? 'Asia/Jakarta';

function parts(d: Date, tz = APP_TZ) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return o;
}

/** Selisih zona waktu (ms) pada saat tertentu. */
function offsetMs(d: Date, tz = APP_TZ) {
  const p = parts(d, tz);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** "YYYY-MM-DD" di zona outlet. */
export function localDate(d = new Date(), tz = APP_TZ) {
  const p = parts(d, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Rentang [awal, akhir) satu hari lokal dalam UTC. */
export function dayRange(date: string = localDate(), tz = APP_TZ) {
  const [y, m, dd] = date.split('-').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, dd));
  const start = new Date(guess.getTime() - offsetMs(guess, tz));
  const nextGuess = new Date(Date.UTC(y, m - 1, dd + 1));
  const end = new Date(nextGuess.getTime() - offsetMs(nextGuess, tz));
  return { start, end };
}

export function addDays(date: string, n: number) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Jam lokal (0-23) di zona outlet. */
export function localHour(d: Date, tz = APP_TZ) {
  return +parts(d, tz).hour;
}
