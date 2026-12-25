import { checkEligibility } from '../../modules/orders/domain/eligibility'
import { quoteItems } from '../../modules/orders/domain/quote'
import { OrderError, type OrderInput, type Variant } from '../../modules/orders/domain/types'
import { element, money, textNode, todayWib } from '../shared/display'
import { sizeName, type Storefront } from './catalog'
import { clearCart, readCart, rememberCart } from './cart-storage'
import { cup, describe, stepper } from './order-drink'
import { addedFeedback } from './order-motion'

function action(label: string, name: string, symbol: string) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = name
  button.textContent = symbol
  button.setAttribute('aria-label', label)
  return button
}

function cartRow(
  item: Variant | undefined,
  qty: number,
  change: (qty: number) => void,
  remove: () => void,
) {
  const row = document.createElement('article')
  row.className = 'cart-item'
  const label = item ? item.productName + ' · ' + sizeName(item) : 'Pilihan sudah tidak tersedia'
  const info = document.createElement('div')
  info.append(
    textNode('h4', item?.productName ?? label),
    textNode('p', item ? sizeName(item) : 'Hapus dari pesanan lalu pilih ulang.'),
  )
  const del = action('Hapus ' + label, 'remove', 'Hapus')
  del.onclick = remove
  if (item) row.append(cup(item.slug, item.productName, item.photoId))
  row.append(info, del)
  if (!item) return row

  const controls = document.createElement('div')
  controls.className = 'quantity'
  const count = document.createElement('input')
  count.setAttribute('aria-label', 'Jumlah ' + label)
  Object.assign(count, {
    type: 'number',
    min: '1',
    max: '9999',
    step: '1',
    inputMode: 'numeric',
    value: Number.isFinite(qty) ? qty : '',
    required: true,
  })
  const minus = action('Kurangi ' + label, 'kurangi', '−')
  const plus = action('Tambah ' + label, 'tambah', '+')
  controls.append(minus, count, plus)
  const line = document.createElement('strong')
  const update = () => {
    line.textContent = !count.validity.valid
      ? 'Periksa jumlah'
      : item.unitPriceIdr === null
        ? 'Harga dikonfirmasi'
        : money(item.unitPriceIdr * count.valueAsNumber)
  }
  update()
  stepper(count, minus, plus, () => {
    update()
    change(count.valueAsNumber)
  })
  const amounts = document.createElement('div')
  amounts.className = 'order-pair'
  amounts.append(controls, line)
  row.append(amounts)
  return row
}

function minimum(order: OrderInput, medium: number, required: number) {
  const progress = element('minimum-progress')
  progress.hidden = order.purpose !== 'acara' && order.delivery !== 'antar'
  if (progress.hidden) return
  const missing = required - medium
  progress.dataset.met = String(missing <= 0)
  progress.replaceChildren(
    textNode(
      'strong',
      missing > 0 ? 'Kurang ' + missing + ' cup Medium.' : 'Jumlah minimum terpenuhi',
    ),
    textNode('p', medium + ' dari ' + required + ' cup Medium'),
  )
}

function amount(id: string, value: string) {
  const target = element(id)
  if (target.textContent !== value) target.replaceChildren(textNode('span', value))
}

export function orderCart(initial: Storefront, recovering: boolean) {
  let store = initial
  const saved = readCart()
  const cart = new Map<string, number>(saved?.items.map((item) => [item.variantId, item.qty]))
  const holder = element('cart')
  const details = element<HTMLFormElement>('details')
  const date = element<HTMLInputElement>('date')
  const notes = element<HTMLTextAreaElement>('notes')
  const invalid = element('invalid')
  const banner = element('restored')
  const inputGroup = (name: string) => details.elements.namedItem(name) as RadioNodeList
  date.min = todayWib()
  if (saved) {
    inputGroup('purpose').value = saved.purpose
    inputGroup('delivery').value = saved.delivery
    date.value = saved.neededOn
    const revised =
      saved.catalogVersion !== store.catalogVersion || saved.policyVersion !== store.policyVersion
    banner.hidden = !revised && recovering
    banner.textContent = revised
      ? 'Katalog atau aturan berubah sejak terakhir kali kamu memilih minuman. Periksa kembali ukuran, harga dan jumlah cup.'
      : 'Pilihan minuman dari tab ini sudah dipulihkan. Periksa kembali rincian dan isi ulang catatan jika perlu.'
  }

  function read(): OrderInput {
    return {
      items: Array.from(cart, ([variantId, qty]) => ({ variantId, qty })),
      purpose: inputGroup('purpose').value === 'acara' ? 'acara' : 'biasa',
      delivery: inputGroup('delivery').value === 'antar' ? 'antar' : 'ambil',
      neededOn: date.value,
      notes: notes.value,
      catalogVersion: store.catalogVersion,
      policyVersion: store.policyVersion,
    }
  }

  function refresh(persist = true) {
    const order = read()
    const guidance = element('order-guidance')
    const pending = element('pending-total')
    const subtotal = element('subtotal')
    const count = element('cart-count')
    invalid.replaceChildren()
    guidance.replaceChildren()
    element('minimum-progress').hidden = true
    pending.textContent = 'Belum termasuk tambahan, ongkir dan harga khusus.'
    if (!cart.size) {
      amount('subtotal', money(0))
      amount('cart-count', '0')
      if (persist) clearCart()
      return
    }
    let priced = false
    try {
      if (persist) {
        // Satu jumlah yang sedang dikoreksi tidak boleh menghidupkan baris lain yang telah dihapus.
        const items = order.items.filter(
          ({ qty }) => Number.isInteger(qty) && qty > 0 && qty <= 9999,
        )
        if (items.length) rememberCart({ ...order, items })
        else clearCart()
      }
      const quote = quoteItems(order.items, store.variants)
      priced = true
      amount('cart-count', String(quote.totalCups))
      amount('subtotal', money(quote.subtotalIdr))
      if (quote.pendingCups) {
        pending.textContent =
          quote.pendingCups + ' cup menunggu konfirmasi harga dan ukuran. Belum termasuk subtotal.'
      }
      minimum(order, quote.mediumCups, store.policies.minimumMedium)
      if (order.neededOn) {
        const guidanceText = checkEligibility(order, quote, todayWib(), store.policies)
        guidance.replaceChildren(...guidanceText.map((note) => textNode('p', note)))
      }
    } catch (error) {
      if (!priced) {
        subtotal.textContent = '—'
        count.textContent = '—'
      }
      invalid.textContent =
        error instanceof OrderError ? error.message : 'Periksa kembali pilihanmu.'
    }
  }

  function render(persist = true, addedId?: string) {
    holder.replaceChildren()
    if (!cart.size)
      holder.append(
        textNode('p', 'Pesananmu masih kosong. Pilih rasa, ukuran dan jumlah cup terlebih dahulu.'),
      )
    for (const [id, qty] of cart) {
      const item = store.variants.find((v) => v.id === id)
      const row = cartRow(
        item,
        qty,
        (value) => cart.set(id, value),
        () => {
          const index = Array.from(cart.keys()).indexOf(id)
          cart.delete(id)
          render()
          const actions = holder.querySelectorAll<HTMLButtonElement>('.remove')
          const next = actions[index] ?? actions[index - 1] ?? element('ringkasan')
          next.focus({ preventScroll: true })
          element('feedback').textContent = ''
        },
      )
      if (id === addedId) row.classList.add('cart-updated')
      holder.append(row)
    }
    refresh(persist)
  }
  render(false)
  details.oninput = (event) => {
    if (event.target === notes) element('notes-count').textContent = notes.value.length + '/500'
    else refresh()
  }

  function add(item: Variant, qty: number) {
    const next = (cart.get(item.id) ?? 0) + qty
    if (
      !Number.isInteger(next) ||
      next < 1 ||
      next > 9999 ||
      holder.querySelector('input:invalid')
    ) {
      return 'Periksa jumlah di pesananmu. Batas tiap pilihan 1–9.999 cup.'
    }
    if (!cart.has(item.id) && cart.size >= 100)
      return 'Maksimal 100 kombinasi rasa dan ukuran dalam satu permintaan.'
    cart.set(item.id, next)
    render(true, item.id)
    addedFeedback()
    return qty + ' cup ' + item.productName + ' ditambahkan ke pesanan.'
  }

  function reconcile(fresh: Storefront) {
    const changes = Array.from(cart.keys()).flatMap((id) => {
      const old = store.variants.find((v) => v.id === id)
      const next = fresh.variants.find((v) => v.id === id)
      if (!old || (next && describe(old) === describe(next))) return []
      const pair = document.createElement('div')
      pair.className = 'order-changes'
      pair.append(
        textNode('span', 'Sebelumnya · ' + describe(old)),
        textNode('span', 'Sekarang · ' + (next ? describe(next) : 'tidak tersedia')),
      )
      return [pair]
    })
    store = fresh
    render(false)
    banner.hidden = false
    banner.textContent = 'Katalog atau aturan berubah. Periksa kembali pilihanmu.'
    invalid.prepend(textNode('strong', banner.textContent), ...changes)
  }
  return { read, add, reconcile }
}
