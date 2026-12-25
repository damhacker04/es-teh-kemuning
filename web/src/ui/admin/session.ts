import { element } from '../shared/display'

interface OwnerSession {
  owner: { id: string; displayName: string; role: 'owner' }
  local: boolean
  serverTime: number
  correctionUntil?: number
  sessionExpiresAt: number
  csrfToken: string
  expiresAt: number
}

const shell = element('admin-shell')
const gate = element('session-gate')
const retry = element<HTMLButtonElement>('retry-session')
const logout = element<HTMLButtonElement>('logout')
const channel =
  typeof BroadcastChannel === 'function' ? new BroadcastChannel('admin-session') : null
const requestOptions = {
  cache: 'no-store',
  credentials: 'same-origin',
  redirect: 'manual',
} as const
let current: (OwnerSession & { checkedAt: number }) | undefined
let checking: AbortController | undefined
let expiry: number | undefined
let refresh: number | undefined
let locked = false
let cancelData: () => void

function clearPrivateView() {
  locked = true
  shell.hidden = true
  gate.hidden = false
  window.clearTimeout(expiry)
  window.clearTimeout(refresh)
  checking?.abort()
  cancelData()
  current = undefined
  shell.replaceChildren()
}

function stop(title: string, description: string, canRetry = false) {
  clearPrivateView()
  element('session-title').textContent = title
  element('session-message').textContent = description
  element('sign-in').hidden = canRetry
  retry.hidden = !canRetry
  retry.textContent = 'Periksa sesi lagi'
  retry.onclick = () => location.reload()
  element('session-title').focus()
}

function expired() {
  stop('Sesi berakhir.', 'Masuk kembali untuk membuka data toko.')
}

// Redirect Cloudflare Access pada permintaan fetch juga perlu menutup layar privat.
export function requireAccess(response: Response) {
  if (response.status === 401 || response.type === 'opaqueredirect') expired()
  else if (
    response.status === 403 &&
    response.headers.get('X-Admin-Reauth') === 'required' &&
    current
  ) {
    const session = current
    stop(
      'Masuk kembali',
      'Waktu verifikasi 10 menit telah habis. Keluar lalu masuk kembali dan periksa riwayat sebelum melanjutkan.',
      true,
    )
    retry.textContent = 'Keluar untuk masuk kembali'
    retry.onclick = () => void finishSignOut(session)
  } else if (response.status === 403) stop('Akses ditolak.', 'Gunakan akun pemilik yang terdaftar.')
  else return
  throw new Error('Akses pengelola ditolak.')
}

async function readSession(signal: AbortSignal) {
  const checkedAt = performance.now()
  const response = await fetch('/api/session', { ...requestOptions, signal })
  signal.throwIfAborted()
  requireAccess(response)
  if (!response.ok) throw new Error('Sesi belum dapat diperiksa.')
  const session: OwnerSession = await response.json()
  signal.throwIfAborted()
  if (
    !session.owner?.id ||
    session.owner.role !== 'owner' ||
    !session.owner.displayName ||
    !session.csrfToken ||
    !Number.isSafeInteger(session.serverTime) ||
    !Number.isSafeInteger(session.expiresAt) ||
    !Number.isSafeInteger(session.sessionExpiresAt) ||
    typeof session.local !== 'boolean'
  ) {
    throw new Error('Data sesi tidak lengkap.')
  }
  return { ...session, checkedAt }
}

function scheduleExpiry() {
  window.clearTimeout(expiry)
  if (!current) return
  // Jam perangkat bisa berbeda dari jam server.
  const timeLeft =
    (current.sessionExpiresAt - current.serverTime) * 1000 - (performance.now() - current.checkedAt)
  if (timeLeft <= 0) expired()
  else expiry = window.setTimeout(scheduleExpiry, Math.min(timeLeft, 2_147_483_647))
}

async function verify(onReady: (firstVisit: boolean) => void) {
  if (locked || document.hidden) return
  window.clearTimeout(refresh)
  checking?.abort()
  checking = new AbortController()
  const { signal } = checking
  try {
    const session = await readSession(AbortSignal.any([signal, AbortSignal.timeout(15000)]))
    if (signal.aborted || locked || document.hidden) return
    if (current && session.owner.id !== current.owner.id) {
      stop('Akun berubah.', 'Muat ulang untuk memeriksa akun yang sedang aktif.', true)
      return
    }
    const firstVisit = !current
    current = session
    scheduleExpiry()
    if (locked) return
    element('owner-name').textContent = session.owner.displayName
    element('session-label').textContent = session.local
      ? 'Pemilik · Sesi lokal'
      : 'Pemilik · Cloudflare Access'
    const end = new Date(session.sessionExpiresAt * 1000)
    const time = element<HTMLTimeElement>('session-end')
    time.dateTime = end.toISOString()
    time.textContent =
      'Hingga ' +
      end.toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }) +
      ' WIB'
    gate.hidden = true
    shell.hidden = false
    // Periksa juga ketika halaman dibiarkan terbuka tanpa tindakan.
    refresh = window.setTimeout(() => void verify(onReady), 60000)
    onReady(firstVisit)
  } catch {
    if (!locked && !signal.aborted)
      stop('Sesi belum dapat diperiksa.', 'Periksa koneksi lalu coba lagi.', true)
  }
}

export function serverNow() {
  if (!current) throw new Error('Sesi pengelola belum tersedia.')
  return current.serverTime + Math.floor((performance.now() - current.checkedAt) / 1000)
}

export function canCorrectPayment() {
  return !!current && !locked && serverNow() < (current.correctionUntil ?? 0)
}

export function hasLoginTime() {
  return (current?.correctionUntil ?? 0) > 0
}

export function writeToken() {
  if (locked || !current || document.hidden) throw new Error('Periksa sesi sebelum menyimpan.')
  if ((current.expiresAt - current.serverTime) * 1000 <= performance.now() - current.checkedAt) {
    throw new Error('Sesi perlu diperiksa kembali. Buka ulang halaman sebelum menyimpan.')
  }
  return current.csrfToken
}

async function finishSignOut(session: OwnerSession & { checkedAt: number }) {
  clearPrivateView()
  retry.hidden = true
  retry.onclick = null
  element('session-title').textContent = 'Keluar dari akun…'
  element('session-message').textContent = 'Menutup sesi pengelola.'
  try {
    // Segarkan hanya token yang hampir habis. Permintaan keluar dikirim sekali.
    const auth =
      (session.expiresAt - session.serverTime) * 1000 <=
      performance.now() - session.checkedAt + 5000
        ? await readSession(AbortSignal.timeout(15000))
        : session
    if (auth.owner.id !== session.owner.id) throw new Error('Akun berubah.')
    const response = await fetch('/api/auth/logout', {
      ...requestOptions,
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrfToken },
      body: '{}',
    })
    if (response.status === 401) {
      expired()
      return
    }
    if (!response.ok) throw new Error('Keluar belum berhasil.')
    const { redirect }: { redirect: string } = await response.json()
    if (redirect !== '/login' && redirect !== '/cdn-cgi/access/logout')
      throw new Error('Tujuan keluar tidak dikenal.')
    channel?.postMessage('logout')
    location.replace(redirect)
  } catch {
    stop(
      'Belum bisa memastikan sesi ditutup.',
      'Sesi mungkin masih aktif. Periksa koneksi dan sesi sebelum meninggalkan perangkat.',
      true,
    )
  }
}

export function startSession(onReady: (firstVisit: boolean) => void, onLock: () => void) {
  cancelData = onLock
  retry.onclick = () => location.reload()
  logout.onclick = () => {
    if (current && !locked) void finishSignOut(current)
  }
  if (channel)
    channel.onmessage = (event) => {
      if (event.data === 'logout') expired()
    }
  document.addEventListener('visibilitychange', () => {
    if (locked) return
    if (document.hidden) {
      checking?.abort()
      shell.hidden = true
      gate.hidden = false
    } else void verify(onReady)
  })
  // Kosongkan data sebelum halaman masuk BFCache, termasuk isian pencarian.
  window.addEventListener('pagehide', () => {
    clearPrivateView()
    channel?.close()
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload()
  })
  void verify(onReady)
}
