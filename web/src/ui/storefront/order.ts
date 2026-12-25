import { quoteOrder } from '../../modules/orders/domain/quote'
import { OrderError, type OrderInput, type Variant } from '../../modules/orders/domain/types'
import { element, money, textNode, todayWib } from '../shared/display'
import { catalog, groupFlavors, illustration, photoURL, sizeName, type Storefront } from './catalog'
import { verification } from './turnstile'

const input = (id: string) => element<HTMLInputElement>(id)
const button = (id: string) => element<HTMLButtonElement>(id)
const flavor = element<HTMLSelectElement>('flavor')
const variant = element<HTMLSelectElement>('variant')
const save = button('save')
const edit = button('edit')
const cart = new Map<string, number>()

function unavailable(message: string) {
  element('entry').hidden = true
  element('loading').textContent = message
  element('loading').hidden = false
  element('reload-menu').hidden = false
}

function optionLabel(v: Variant) {
  return sizeName(v) + ' · ' + money(v.unitPriceIdr)
}

function describe(v: Variant) {
  return v.productName + ' · ' + optionLabel(v)
}

function screen(id: string, title: string) {
  for (const name of ['entry', 'review', 'success']) element(name).hidden = name !== id
  element('title').textContent = title
  element('title').focus()
}

function showCart(variants: Variant[]) {
  const holder = element('cart')
  holder.replaceChildren()
  if (!cart.size) holder.appendChild(textNode('p', 'Pilih minuman terlebih dahulu.'))
  for (const [id, qty] of cart) {
    const item = variants.find((v) => v.id === id)
    const row = document.createElement('div')
    const label = item ? item.productName + ' · ' + sizeName(item) : 'Pilihan sudah tidak tersedia'
    const detail = textNode('strong', label)
    detail.append(
      textNode('small', item ? money(item.unitPriceIdr) : 'Hapus dari pesanan lalu pilih ulang.'),
    )
    const count = document.createElement('input')
    count.setAttribute('aria-label', 'Jumlah ' + label)
    Object.assign(count, {
      type: 'number',
      min: '1',
      max: '9999',
      step: '1',
      value: qty,
      required: true,
      disabled: !item,
    })
    count.oninput = () => cart.set(id, count.valueAsNumber)
    const remove = textNode('button', 'Hapus') as HTMLButtonElement
    remove.type = 'button'
    remove.className = 'outline'
    remove.setAttribute('aria-label', 'Hapus ' + label)
    remove.onclick = () => {
      cart.delete(id)
      showCart(variants)
    }
    row.replaceChildren(detail, count, remove)
    holder.appendChild(row)
  }
}

function success(reference: string, phone: string | null) {
  element('reference').textContent = reference
  if (phone && /^[1-9]\d{6,14}$/.test(phone)) {
    const link = element<HTMLAnchorElement>('whatsapp')
    link.href =
      'https://wa.me/' +
      phone +
      '?text=' +
      encodeURIComponent('Halo Om Agus, mohon konfirmasi permintaan ' + reference + '.')
    link.hidden = false
    element('contact').textContent =
      'Kirim kode ini ke Om Agus lewat WhatsApp untuk memastikan jadwal dan harga.'
  }
  button('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(reference)
      element('copied').textContent = 'Kode disalin.'
    } catch {
      element('copied').textContent = 'Pilih dan salin kode di atas secara manual.'
    }
  }
  screen('success', 'Permintaan tercatat.')
}

function setup(initial: Storefront) {
  let store = initial
  let flavors = groupFlavors(store.variants)
  let reset: (() => void) | undefined
  let token: string | null = null
  let busy = false
  let uncertain = false
  let submission: { order: OrderInput; key: string } | undefined
  const updateToken = (value: string | null) => {
    token = value
    save.disabled = busy || value === null
  }

  function sizes(previous?: string) {
    const product = flavors.get(flavor.value)
    const choices = product?.variants ?? []
    variant.disabled = button('add-drink').disabled = !product
    variant.replaceChildren(...choices.map((v) => new Option(optionLabel(v), v.id)))
    const selected =
      choices.find((v) => v.id === previous) ?? choices.find((v) => v.size === 'medium')
    if (selected) variant.value = selected.id
    const img = element<HTMLImageElement>('cup')
    const fallback = () => {
      img.onerror = null
      img.alt = 'Ilustrasi teh'
      img.classList.remove('photo')
      img.src = illustration(flavor.value)
    }
    if (product?.photoId) {
      img.onerror = fallback
      img.alt = product.productName
      img.classList.add('photo')
      img.src = photoURL(product.photoId)
    } else {
      fallback()
    }
  }
  function menu(slug: string | null) {
    element('minimum-order').textContent =
      'Acara atau antar minimal ' + store.policies.minimumMedium + ' cup Medium.'
    if (!flavors.size) {
      flavor.replaceChildren()
      variant.replaceChildren()
      unavailable('Belum ada minuman yang tersedia. Silakan cek lagi nanti.')
      return
    }
    const previous = variant.value
    flavor.replaceChildren(
      ...Array.from(flavors.values(), (v) => new Option(v.productName, v.slug)),
    )
    element('feedback').textContent = ''
    if (slug && flavors.has(slug)) flavor.value = slug
    else if (slug) {
      // Tautan lama tidak boleh diam-diam mengganti minuman pilihan pelanggan.
      const prompt = new Option('Pilih rasa lain', '', true, true)
      prompt.disabled = true
      flavor.prepend(prompt)
      flavor.value = ''
      element('feedback').textContent =
        'Rasa yang dipilih sudah tidak tersedia. Silakan pilih rasa lain.'
    }
    sizes(previous)
    showCart(store.variants)
  }
  menu(new URLSearchParams(location.search).get('rasa'))
  if (!flavors.size) return
  flavor.onchange = () => {
    element('feedback').textContent = ''
    sizes()
  }
  input('date').min = todayWib()
  element('loading').hidden = true
  element('entry').hidden = false
  element('drink').onsubmit = (event) => {
    event.preventDefault()
    const qty = (cart.get(variant.value) ?? 0) + input('qty').valueAsNumber
    if (!Number.isInteger(qty) || qty < 1 || qty > 9999) {
      element('feedback').textContent = 'Periksa jumlah. Batas tiap pilihan 1–9.999 cup.'
      return
    }
    cart.set(variant.value, qty)
    showCart(store.variants)
    element('feedback').textContent = 'Pesanan diperbarui. Lengkapi rincian untuk melanjutkan.'
    element('invalid').textContent = ''
  }
  edit.onclick = () => screen('entry', 'Susun pesananmu.')
  element('details').onsubmit = (event) => {
    event.preventDefault()
    const order: OrderInput = {
      items: Array.from(cart, ([variantId, qty]) => ({ variantId, qty })),
      purpose: element<HTMLSelectElement>('purpose').value === 'acara' ? 'acara' : 'biasa',
      delivery: element<HTMLSelectElement>('delivery').value === 'antar' ? 'antar' : 'ambil',
      neededOn: input('date').value,
      notes: element<HTMLTextAreaElement>('notes').value,
      catalogVersion: store.catalogVersion,
      policyVersion: store.policyVersion,
    }
    try {
      const quote = quoteOrder(order, store.variants, todayWib(), store.policies)
      if (!submission || JSON.stringify(submission.order) !== JSON.stringify(order)) {
        submission = { order, key: crypto.randomUUID() }
        save.textContent = 'Simpan permintaan'
      }
      element('summary').replaceChildren(
        ...quote.items.map((v) => textNode('p', v.qty + ' × ' + describe(v))),
        textNode('strong', quote.totalCups + ' cup · Subtotal ' + money(quote.subtotalIdr)),
        textNode('p', 'Belum termasuk tambahan dan ongkir.'),
        textNode(
          'p',
          [order.purpose, order.delivery, order.neededOn, order.notes].filter(Boolean).join(' · '),
        ),
        ...quote.warnings.map((w) => textNode('p', w)),
      )
      element('failed').textContent = ''
      screen('review', 'Periksa pesananmu.')
      if (!reset) reset = verification(store.turnstileSiteKey, element('check'), updateToken)
    } catch (error) {
      element('invalid').textContent =
        error instanceof OrderError ? error.message : 'Periksa pilihan dan koneksi aman.'
    }
  }

  save.onclick = async () => {
    if (busy || !submission || token === null) return
    busy = save.disabled = edit.disabled = true
    element('failed').textContent = ''
    try {
      const response = await fetch('/api/orders?summary=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': submission.key },
        body: JSON.stringify({ ...submission.order, turnstileToken: token }),
        signal: AbortSignal.timeout(25000),
      })
      const data: {
        reference?: string
        error?: string
        summary?: { totalCups: number; subtotalIdr: number | null }
      } = await response.json()
      if (response.ok && data.reference) {
        if (data.summary)
          element('saved-total').textContent =
            data.summary.totalCups + ' cup · Subtotal ' + money(data.summary.subtotalIdr)
        success(data.reference, store.whatsappNumber)
        return
      }
      if (response.status === 409) {
        uncertain = false
        const fresh = await catalog()
        const changes = [...cart.keys()].flatMap((id) => {
          const old = store.variants.find((v) => v.id === id)
          const next = fresh.variants.find((v) => v.id === id)
          if (!old || (next && describe(old) === describe(next))) return []
          return [describe(old) + ' → ' + (next ? describe(next) : 'tidak tersedia')]
        })
        const selected = fresh.variants.find((v) => v.id === variant.value)
        store = fresh
        flavors = groupFlavors(store.variants)
        screen('entry', 'Tinjau perubahan.')
        menu(selected?.slug ?? flavor.value)
        submission = undefined
        element('invalid').textContent = [
          'Katalog atau aturan berubah. Periksa kembali pilihanmu.',
          ...changes,
        ].join('\n')
      } else if (response.status >= 500 || response.ok) {
        throw new Error('Status penyimpanan belum diketahui.')
      } else {
        element('failed').textContent = data.error || 'Belum dapat menyimpan permintaan.'
      }
    } catch {
      uncertain = true
      element('failed').textContent =
        'Status penyimpanan belum diketahui. Coba lagi untuk memeriksa permintaan yang sama.'
      save.textContent = 'Coba lagi'
    }
    busy = false
    edit.disabled = uncertain
    reset?.()
  }
}

catalog()
  .then(setup)
  .catch(() => {
    unavailable('Menu belum dapat dimuat. Periksa koneksi lalu muat ulang halaman.')
  })
