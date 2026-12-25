import type { OrderDetail, PaymentEntry } from '../../../contracts/order-view'
import type { PaymentHistory } from '../../../contracts/payment-view'
import type { PaymentType } from '../../../modules/payments/domain/ledger'
import { element, textNode } from '../../shared/display'
import { adminRequest, AdminError } from '../api'
import { canCorrectPayment, hasLoginTime } from '../session'
import { button, dateLabel, link, node, problem } from '../orders/presentation'
import { ledgerUrl, receiptOptions } from './actions'
import { startPaymentForm } from './form'
import { itemSummary, showHistory } from './history'
import { overview } from './overview'

type Action = PaymentType | 'additional'
const titles: Record<Action, string> = {
  additional: 'Catat penerimaan tambahan',
  deposit: 'Catat uang muka',
  settlement: 'Catat pelunasan',
  adjustment: 'Koreksi pembayaran',
  refund: 'Catat pengembalian',
}
type Route = { orderId: string; page: number; type?: Action; targetId?: string }

function parse(hash: string): Route | null {
  const detail = /^#detail\/([A-Za-z0-9_-]{1,96})(?:\/([1-9]\d{0,4}|100000))?$/.exec(hash)
  if (detail) return { orderId: detail[1]!, page: Number(detail[2] ?? 1) }
  const receipt = /^#(deposit|settlement|additional)\/([A-Za-z0-9_-]{1,96})$/.exec(hash)
  if (receipt) return { type: receipt[1] as Action, orderId: receipt[2]!, page: 1 }
  const related =
    /^#(adjustment|refund)\/([A-Za-z0-9_-]{1,96})\/([A-Za-z0-9_-]{1,96})\/([1-9]\d{0,4}|100000)$/.exec(
      hash,
    )
  return related
    ? {
        type: related[1] as PaymentType,
        orderId: related[2]!,
        targetId: related[3],
        page: Number(related[4]),
      }
    : null
}

// Hanya ulangi pembacaan bila versi berubah di antara dua respons GET.
async function read({ orderId, page }: Route, signal: AbortSignal) {
  const url = '/api/orders/' + orderId
  for (let attempt = 0; attempt < 2; attempt++) {
    const [order, history] = await Promise.all([
      adminRequest<OrderDetail>(url, { signal }),
      adminRequest<PaymentHistory>(url + '/payments?limit=10&page=' + page, { signal }),
    ])
    signal.throwIfAborted()
    if (
      order.id === orderId &&
      history.orderId === orderId &&
      order.version === history.version &&
      order.netPaidIdr === history.netPaidIdr &&
      order.balanceIdr === history.balanceIdr
    )
      return { order, history }
  }
  throw new AdminError(409, 'Data pembayaran berubah. Muat ulang untuk melihat saldo terbaru.')
}

function reauth(target: HTMLElement, orderId: string) {
  const panel = node('section', 'stack panel')
  panel.id = 'payment-reauth'
  const title = textNode('h1', hasLoginTime() ? 'Masuk kembali' : 'Waktu masuk tidak tersedia')
  title.tabIndex = -1
  panel.append(
    title,
    textNode(
      'p',
      hasLoginTime()
        ? 'Koreksi hanya tersedia dalam 10 menit sejak masuk. Keluar, masuk kembali dengan akun pemilik, lalu periksa ulang transaksi yang akan dikoreksi.'
        : 'Koreksi memerlukan bukti waktu masuk. Minta pengelola akses memeriksa konfigurasi waktu autentikasi sebelum masuk kembali.',
    ),
    button('Keluar untuk masuk kembali', 'payment-signout', () => element('logout').click()),
    link('Kembali ke riwayat', ledgerUrl(orderId), 'button outline'),
  )
  target.replaceChildren(panel)
}

function validAction(order: OrderDetail, type: Action, entry: PaymentEntry | null) {
  if (type === 'deposit' || type === 'settlement' || type === 'additional')
    return receiptOptions(order)[type]
  if (
    !entry ||
    entry.orderId !== order.id ||
    entry.type === 'adjustment' ||
    entry.availableIdr === null
  )
    return false
  return type === 'adjustment' || (entry.refundableIdr ?? 0) > 0
}

export function startPayments(session: AbortSignal) {
  const home = element('payment-home')
  const detail = element('payment-detail')
  const editor = element('payment-editor')
  const index = overview(session)
  let current: HTMLElement | undefined
  let hash = location.hash
  let dirty = () => false
  let job: AbortController | undefined
  const discard = () =>
    !dirty() ||
    window.confirm('Tinggalkan isian pembayaran? Periksa riwayat jika penyimpanan belum pasti.')

  function replace(url: string, message?: string) {
    if (session.aborted) return
    history.replaceState(null, '', url)
    route(message)
  }

  function edit(
    order: OrderDetail,
    type: Action,
    entry: PaymentEntry | null,
    page: number,
    signal: AbortSignal,
  ) {
    const url = ledgerUrl(order.id, page)
    if (!validAction(order, type, entry)) {
      replace(url, 'Tindakan sudah tidak tersedia. Periksa status, saldo dan transaksi asal.')
      return
    }
    if (type === 'adjustment' && !canCorrectPayment()) {
      reauth(editor, order.id)
      return
    }
    const template = element<HTMLTemplateElement>('payment-form-template')
    editor.replaceChildren(template.content.cloneNode(true))
    element('payment-heading').textContent = titles[type]
    element('payment-context').textContent = [
      order.reference,
      itemSummary(order),
      dateLabel(order.neededOn),
    ].join(' · ')
    element<HTMLAnchorElement>('payment-back').href = url
    dirty = startPaymentForm(
      order,
      type === 'additional' ? 'settlement' : type,
      entry,
      signal,
      (message) => replace(ledgerUrl(order.id), message),
      () => {
        if (discard()) replace(url)
      },
    )
  }

  async function show(
    route: Route,
    signal: AbortSignal,
    target: HTMLElement,
    focus: boolean,
    message?: string,
  ) {
    const { orderId, type, targetId, page } = route
    const status = textNode('p', message ? message + ' Memuat riwayat…' : 'Memuat pembayaran…')
    status.setAttribute('role', 'status')
    target.append(status)
    try {
      const { order, history } = await read(route, signal)
      if (signal.aborted) return
      if (page > 1 && !history.payments.length) {
        replace(ledgerUrl(orderId))
        return
      }
      if (type)
        edit(order, type, history.payments.find((e) => e.id === targetId) ?? null, page, signal)
      else showHistory(target, order, history, () => replace(ledgerUrl(orderId, page)), message)
      if (focus && document.activeElement === document.body)
        target.querySelector('h1')?.focus({ preventScroll: true })
    } catch (error) {
      if (signal.aborted) return
      const retry = () => replace(ledgerUrl(orderId, page), message)
      const title = textNode('h1', 'Pembayaran')
      title.tabIndex = -1
      target.replaceChildren(link('← Semua pembayaran', '#', 'order-back'), title)
      if (message) target.append(node('p', 'notice', message))
      const issue = node('p', 'error', problem(error))
      issue.setAttribute('role', 'alert')
      target.append(issue, button('Muat ulang riwayat', 'payment-reload', retry))
    }
  }
  function route(message?: string) {
    if (session.aborted) return
    hash = location.hash
    const focus = !!current
    const next = parse(hash)
    job?.abort()
    index.hide()
    dirty = () => false
    detail.replaceChildren()
    editor.replaceChildren()
    current = next ? (next.type ? editor : detail) : home
    for (const panel of [home, editor, detail]) panel.hidden = current !== panel
    window.scrollTo(0, 0)
    if (!next) {
      if (focus) home.querySelector('h1')?.focus({ preventScroll: true })
      index.show(hash === '#tagihan')
      return
    }
    job = new AbortController()
    void show(next, AbortSignal.any([job.signal, session]), current, focus, message)
  }
  document.querySelector('a.skip[href="#main"]')?.addEventListener(
    'click',
    (event) => {
      event.preventDefault()
      current?.querySelector('h1')?.focus()
    },
    { signal: session },
  )
  window.addEventListener(
    'hashchange',
    () => {
      if (location.hash === hash) return
      if (!discard()) {
        history.pushState(null, '', location.pathname + hash)
        return
      }
      route()
    },
    { signal: session },
  )
  route()
  return () => {
    if (current === home) index.refresh()
  }
}
