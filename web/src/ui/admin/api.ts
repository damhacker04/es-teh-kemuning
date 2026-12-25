import { requireAccess, writeToken } from './session'

export class AdminError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message)
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  idempotencyKey?: string
}

// Semua penulisan admin menggunakan token dari sesi yang sedang tampil.
// Jangan ulangi mutasi otomatis, termasuk saat respons hilang di jaringan.
export async function adminRequest<T>(path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, signal } = options
  const url = new URL(path, location.origin)
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/'))
    throw new AdminError(400, 'Alamat permintaan tidak sesuai.')
  const headers = new Headers()
  const binary = body instanceof Blob
  if (method !== 'GET') {
    headers.set('X-CSRF-Token', writeToken())
    if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey)
    headers.set('Content-Type', binary ? body.type : 'application/json')
  }
  const deadline = AbortSignal.timeout(binary ? 60000 : 20000)
  const active = signal ? AbortSignal.any([signal, deadline]) : deadline
  let response: Response
  const unavailable = () =>
    new AdminError(
      0,
      method === 'GET'
        ? 'Data belum bisa dimuat. Periksa koneksi lalu coba lagi.'
        : 'Hasil penyimpanan belum diketahui. Periksa daftar sebelum mencoba lagi.',
    )
  try {
    response = await fetch(url, {
      method,
      headers,
      signal: active,
      body: binary ? body : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'manual',
    })
  } catch {
    signal?.throwIfAborted()
    throw unavailable()
  }
  signal?.throwIfAborted()
  requireAccess(response)
  const data = await response.json().catch(() => null)
  signal?.throwIfAborted()
  if (!response.ok) {
    const message =
      typeof data?.error === 'string' ? data.error : 'Permintaan gagal. Coba lagi nanti.'
    throw new AdminError(
      response.status,
      message,
      typeof data?.code === 'string' ? data.code : undefined,
    )
  }
  if (!data) throw unavailable()
  return data as T
}

export function protectDraft(dirty: () => boolean, signal: AbortSignal) {
  window.addEventListener(
    'beforeunload',
    (event) => {
      if (dirty()) {
        event.preventDefault()
      }
    },
    { signal },
  )
  document.getElementById('logout')?.addEventListener(
    'click',
    (event) => {
      if (dirty() && !window.confirm('Keluar dan tinggalkan perubahan yang belum disimpan?')) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    },
    { signal, capture: true },
  )
}
