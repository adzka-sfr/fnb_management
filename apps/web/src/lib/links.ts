/**
 * Alamat untuk link yang dibuka dari perangkat lain (HP pelanggan, tablet, monitor kedua).
 * Kalau aplikasi dibuka lewat localhost, pakai alamat IP komputer di Wi-Fi supaya perangkat lain bisa menjangkau.
 */
const isLocal = (h: string) => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(h);

export function hostChoices(addresses: { address: string }[]) {
  const opts = new Set<string>();
  if (!isLocal(location.hostname)) opts.add(location.hostname);
  for (const a of addresses) opts.add(a.address);
  if (!opts.size) opts.add(location.hostname);
  return [...opts];
}

export function linkOn(host: string, path: string) {
  const port = location.port ? ':' + location.port : '';
  return `${location.protocol}//${host || location.hostname}${port}${path}`;
}
