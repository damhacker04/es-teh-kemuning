import type { Bindings } from '../infrastructure/bindings'

const publicPages = new Set(['/', '/pesan', '/ketentuan'])
export const adminPages = new Set([
  '/',
  '/produk',
  '/media',
  '/promo',
  '/pengaturan',
  '/ketentuan',
  '/pesanan',
  '/pembayaran',
  '/laporan',
])

// Jangan layani jalur fisik /admin/index.html, termasuk pada host publik.
export async function asset(request: Request, env: Bindings, admin: boolean) {
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/$/, '') || '/'
  const staticFile = /^\/(?:_astro|brand|fonts)\/[a-zA-Z0-9._-]+$/.test(path)
  const page = (admin ? adminPages : publicPages).has(path)
  if (!page && !staticFile && admin)
    return new Response('Halaman tidak ditemukan.', { status: 404 })
  url.search = ''
  url.pathname = staticFile
    ? path
    : page
      ? (admin ? '/admin' : '') + (path === '/' ? '' : path) + '/index.html'
      : '/404.html'
  const response = await env.ASSETS.fetch(new Request(url, { method: request.method }))
  if (!page && !staticFile) {
    return new Response(response.body, { status: 404, headers: response.headers })
  }
  return response
}
