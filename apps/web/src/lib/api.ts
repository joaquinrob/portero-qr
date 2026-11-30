// Cliente HTTP de la web. Agrega el JWT guardado, desenvuelve `{ msg, code, data }`
// y traduce los errores a mensajes legibles.

const BASE = process.env.NEXT_PUBLIC_API_URL ?? '';
const TOKEN_KEY = 'portero.token';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** Motivo legible por código que agregan algunos errores (ej. `FUERA_DE_RADIO`). */
    public reason?: string,
  ) {
    super(message);
  }
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* modo privado: la sesión dura lo que dure la pestaña */
  }
}

export async function api<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<T> {
  const token = options.token === undefined ? getToken() : options.token;
  const res = await fetch(`${BASE}/api${path}`, {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);

  if (!res.ok) throw toApiError(res.status, body, token);
  return (body && typeof body === 'object' && 'data' in body ? body.data : body) as T;
}

/** Baja un archivo de la API (exportaciones PDF/XLSX) y lo guarda con el nombre que manda el servidor. */
export async function download(path: string, fallbackName: string) {
  const token = getToken();
  const res = await fetch(`${BASE}/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw toApiError(res.status, await res.json().catch(() => null), token);

  const disposition = res.headers.get('Content-Disposition') ?? '';
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function toApiError(status: number, body: { msg?: unknown; message?: unknown; reason?: unknown } | null, token: string | null) {
  const raw = body?.msg ?? body?.message;
  const message = Array.isArray(raw) ? raw.join('. ') : typeof raw === 'string' && raw ? raw : 'Ocurrió un error inesperado';
  if (status === 401 && token) setToken(null);
  return new ApiError(message, status, typeof body?.reason === 'string' ? body.reason : undefined);
}
