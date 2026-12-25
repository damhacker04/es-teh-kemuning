import type { OrderDetail, Transition } from '../../../contracts/order-view'
import { canTransition } from '../../../modules/orders/domain/status'
import { element, textNode } from '../../shared/display'
import { adminRequest } from '../api'
import { startManual } from './manual'
import { startConfirm } from './confirm'
import { orderList } from './queue'
import { showDetail } from './detail'
import { button, detailHash, link, problem } from './presentation'
import { startReview } from './review'

type Screen = 'list' | 'detail' | 'manual' | 'confirm' | 'review'
export function startOrders(session: AbortSignal) {
  const list = orderList(session)
  let controller: AbortController | undefined
  let current: HTMLElement | undefined
  let hash = location.hash
  let dirty = () => false
  const canLeave = () =>
    !dirty() || window.confirm('Tinggalkan perubahan pesanan yang belum disimpan?')

  document.querySelector<HTMLAnchorElement>('a.skip[href="#main"]')?.addEventListener(
    'click',
    (event) => {
      event.preventDefault()
      current?.querySelector('h1')?.focus()
    },
    { signal: session },
  )

  // Setiap layar punya formulir dan waktu hidup sendiri. Respons lama tidak
  // boleh mengganti layar baru atau menampilkan data setelah sesi dikunci.
  function mount(screen: Screen, moveFocus = !!current) {
    controller?.abort()
    controller = new AbortController()
    const signal = AbortSignal.any([session, controller.signal])
    dirty = () => false
    if (current && current.id !== 'order-list') {
      current.hidden = true
      current.replaceChildren()
    }
    list.clear()
    element('order-list').hidden = screen !== 'list'
    current = element('order-' + screen)
    current.hidden = false
    if (screen !== 'list' && screen !== 'detail') {
      const template = element<HTMLTemplateElement>(current.id + '-template')
      current.replaceChildren(template.content.cloneNode(true))
    }
    // Saat halaman pertama dibuka, biarkan Tab mencapai tautan "Langsung ke isi".
    if (moveFocus) current.querySelector('h1')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
    return { target: current, signal, moveFocus }
  }
  function replace(next: string, message?: string, code?: string) {
    if (session.aborted) return
    history.replaceState(null, '', location.pathname + next)
    route(message, code)
  }
  function back(code?: string) {
    if (canLeave()) replace('', undefined, code)
  }
  function review(order: OrderDetail, status: Transition['status']) {
    if (session.aborted || !canTransition(order.status, status)) return
    const { signal } = mount('review')
    dirty = startReview(
      order,
      status,
      signal,
      () => {
        if (canLeave()) route()
      },
      (message) => route(message),
    )
  }

  async function load(id: string, confirm: boolean, message?: string) {
    const { target, signal, moveFocus } = mount('detail')
    const reload = () => replace(detailHash(id))
    target.replaceChildren(
      link('← Semua pesanan', '#', 'order-back'),
      textNode('p', 'Memuat pesanan…'),
    )
    try {
      const order = await adminRequest<OrderDetail>('/api/orders/' + id, { signal })
      if (signal.aborted) return
      if (order.id !== id) throw new Error('Pesanan tidak sesuai.')
      const focusAfterLoad = moveFocus && document.activeElement === document.body
      if (confirm) {
        if (!canTransition(order.status, 'confirmed')) {
          replace(detailHash(id), 'Status sudah berubah. Periksa riwayat pesanan.')
          return
        }
        const form = mount('confirm', focusAfterLoad)
        element<HTMLAnchorElement>('confirm-back').href = detailHash(id)
        element('confirm-reference').textContent = order.reference
        dirty = startConfirm(order, form.signal, (msg) => replace(detailHash(id), msg), reload)
      } else {
        showDetail(target, order, signal, reload, (status) => review(order, status), message)
        if (focusAfterLoad) target.querySelector('h1')?.focus({ preventScroll: true })
      }
    } catch (error) {
      if (signal.aborted) return
      target.append(
        textNode('p', problem(error)),
        button('Muat ulang pesanan', 'order-reload', reload),
      )
      if (target.children[1])
        target.children[1].textContent = message ?? 'Pesanan belum dapat ditampilkan.'
    }
  }
  function route(message?: string, code?: string) {
    if (session.aborted) return
    hash = location.hash
    const match = /^#(detail|konfirmasi)\/([a-zA-Z0-9_-]{1,96})$/.exec(hash)
    if (match?.[2]) {
      void load(match[2], match[1] === 'konfirmasi', message)
    } else if (hash === '#baru') {
      const { signal } = mount('manual')
      dirty = startManual(
        signal,
        (id) =>
          replace(detailHash(id), 'Permintaan tersimpan. Periksa rincian sebelum mengonfirmasi.'),
        back,
      )
    } else {
      mount('list')
      list.show(hash, code)
    }
  }
  window.addEventListener(
    'hashchange',
    () => {
      if (hash === location.hash) return
      if (!canLeave()) {
        history.pushState(null, '', location.pathname + hash)
        return
      }
      route()
    },
    { signal: session },
  )
  route()
}
