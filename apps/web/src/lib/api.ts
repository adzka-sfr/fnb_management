export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

const TOKEN_KEY = 'fnb.token';
const DEVICE_KEY = 'fnb.device';

export const tokens = {
  get session() { return localStorage.getItem(TOKEN_KEY); },
  set session(v: string | null) { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); },
  get device() { return localStorage.getItem(DEVICE_KEY); },
  set device(v: string | null) { v ? localStorage.setItem(DEVICE_KEY, v) : localStorage.removeItem(DEVICE_KEY); },
};

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.auth !== false && tokens.session) headers['Authorization'] = `Bearer ${tokens.session}`;
  if (tokens.device) headers['X-Device-Token'] = tokens.device;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body });
  } catch {
    throw new ApiError(0, 'Tidak bisa terhubung ke server. Cek koneksi internet.');
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const raw = data?.message;
    const msg = Array.isArray(raw) ? raw[0] : raw || `Terjadi kesalahan (${res.status})`;
    if (res.status === 401 && opts.auth !== false && tokens.session) onUnauthorized();
    throw new ApiError(res.status, msg, data?.code);
  }
  return data as T;
}
