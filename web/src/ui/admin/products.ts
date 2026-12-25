import type { Product, ProductInput } from '../../modules/catalog/domain/product'
import { hasActivePrices } from '../../modules/catalog/domain/product'
import { element } from '../shared/display'
import { adminRequest, AdminError, protectDraft } from './api'
import { photoPicker } from './media'
import { cupArt, sizes, unitPrice, productSlug, parseProduct } from './product-form'
import { compareProducts, showProducts } from './product-list'

const input = (id: string) => element<HTMLInputElement>(id)
const button = (id: string) => element<HTMLButtonElement>(id)
const productUrl = (id: string) => '/api/products/' + encodeURIComponent(id)

export function startProducts(signal: AbortSignal) {
  const query = new URLSearchParams(location.search)
  const editing = query.get('ubah')
  const adding = !editing && query.has('tambah')
  async function open() {
    if (editing) {
      if (!/^[a-zA-Z0-9_-]{1,96}$/.test(editing)) throw new Error('Produk tidak ditemukan.')
      const current = await adminRequest<Product>(productUrl(editing), { signal })
      editProduct(signal, current.displayOrder, current)
      return
    }
    const { products } = await adminRequest<{ products: Product[] }>('/api/products', { signal })
    if (adding) {
      const last = products.reduce((n, p) => Math.max(n, p.displayOrder), 0)
      editProduct(signal, Math.min(99999, last + 1))
    } else showProducts(products)
  }
  void open().catch((error) => {
    if (signal.aborted) return
    element('product-failure-message').textContent =
      error instanceof Error ? error.message : 'Produk belum dapat dimuat.'
    element('product-failure').hidden = false
    element('product-summary').textContent = 'Periksa daftar produk sebelum melanjutkan.'
  })
}

function editProduct(page: AbortSignal, order: number, original?: Product) {
  const editor = new AbortController()
  const signal = AbortSignal.any([page, editor.signal])
  const form = element<HTMLFormElement>('product-editor')
  const title = element('product-title')
  const save = button('product-save')
  const archive = button('product-archive')
  const name = input('product-name')
  const slug = input('product-slug')
  const published = input('product-published')
  const priced = input('product-priced')
  const advanced = element<HTMLDetailsElement>('advanced-product')
  const dialog = element<HTMLDialogElement>('product-review')
  const problem = element('product-problem')
  const message = element('product-error')
  const reload = button('product-reload')
  const latest = element('product-latest')
  const check = element('product-check')
  let photoId = original?.photoId ?? null
  let busy = false
  let customSlug = !!original
  let stale = false

  form.hidden = false
  element('back-products').hidden = false
  title.textContent = original ? 'Ubah produk' : 'Tambah produk'
  element('product-summary').textContent =
    original?.name ?? 'Mulai dari nama, foto, dan pilihan ukuran.'
  element('product-archive-box').hidden = !original
  name.value = original?.name ?? ''
  slug.value = original?.slug ?? ''
  slug.readOnly = !!original
  input('product-order').value = String(order)
  published.checked = !!original?.published
  priced.checked = !!original && hasActivePrices(original)
  for (const size of sizes) {
    const current = original?.variants.find((v) => v.size === size)
    input('volume-' + size).value = current?.volumeMl?.toString() ?? ''
    const amount = input('price-' + size)
    amount.value = current?.unitPriceIdr?.toLocaleString('id-ID') ?? ''
    amount.onblur = () => {
      const parsed = unitPrice(amount.value)
      if (parsed !== null) amount.value = parsed.toLocaleString('id-ID')
    }
  }
  name.oninput = () => {
    if (!customSlug) slug.value = productSlug(name.value)
  }
  slug.oninput = () => {
    customSlug = !!slug.value
  }
  photoPicker(element('product-photo'), photoId, {
    label: 'Foto produk',
    fallback: original ? cupArt(original.slug) : undefined,
    signal,
    onChange: (id) => {
      photoId = id
    },
  })

  function values() {
    return {
      name: name.value,
      slug: slug.value,
      displayOrder: input('product-order').value,
      photoId,
      published: published.checked,
      priced: priced.checked,
      rows: sizes.map((size) => ({
        size,
        volume: input('volume-' + size).value,
        price: input('price-' + size).value,
      })),
    }
  }
  const start = JSON.stringify(values())
  const dirty = () => start !== JSON.stringify(values())
  protectDraft(() => busy || dirty(), signal)

  function status() {
    const active = priced.checked
    element('price-hint').dataset.state = active ? 'active' : 'waiting'
    element('price-state').textContent = active ? 'Harga aktif' : 'Harga belum aktif'
    element('price-description').textContent = [
      !published.checked ? 'Draf hanya terlihat oleh pengelola.' : '',
      active
        ? 'Harga baru berlaku untuk permintaan berikutnya. Riwayat pesanan lama tetap sama.'
        : 'Ukuran dan harga yang diisi tetap tersimpan. Pelanggan bisa meminta rasa yang tersedia tanpa melihat nominal.',
    ]
      .filter(Boolean)
      .join(' ')
    save.textContent = !published.checked
      ? 'Simpan draf'
      : original?.published
        ? 'Simpan produk'
        : 'Terbitkan produk'
  }
  published.onchange = status
  priced.onchange = status
  status()

  function clearError() {
    for (const field of form.querySelectorAll<HTMLInputElement>('input[aria-invalid]')) {
      field.setCustomValidity('')
      field.removeAttribute('aria-invalid')
      field.removeAttribute('aria-errormessage')
    }
    problem.hidden = reload.hidden = latest.hidden = check.hidden = true
    message.textContent = ''
  }
  function problemText(text: string, field?: string) {
    problem.hidden = false
    message.textContent = text
    if (!field) {
      message.focus()
      return
    }
    if (field === 'product-slug' || field === 'product-order') advanced.open = true
    const target = input(field)
    target.setAttribute('aria-invalid', 'true')
    target.setAttribute('aria-errormessage', 'product-error')
    target.setCustomValidity(text)
    target.focus()
    target.reportValidity()
  }
  form.addEventListener(
    'input',
    () => {
      if (!stale && !problem.hidden) clearError()
    },
    { signal },
  )
  reload.onclick = () => {
    if (dirty() && !confirm('Ganti isian yang belum disimpan dengan versi terbaru?')) return
    editor.abort()
    location.reload()
  }
  function review(next: ProductInput, removing: boolean) {
    element('review-title').textContent = removing ? 'Arsipkan produk?' : 'Periksa perubahan'
    element('review-message').textContent = removing
      ? next.name +
        ' akan dihapus dari daftar pengelola dan menu pelanggan. Tindakan ini tidak bisa dibatalkan dari dasbor.'
      : next.name +
        (next.published
          ? ' akan tersedia di menu pelanggan.'
          : ' akan disembunyikan dari menu pelanggan.')
    element('review-help').textContent = removing
      ? 'Riwayat pesanan dan foto di Media tetap tersimpan.'
      : 'Harga pada pesanan yang sudah tersimpan tidak berubah.'
    const changes = element('review-prices')
    changes.replaceChildren()
    if (!removing) {
      const before = original ?? { ...next, variants: [], published: false }
      compareProducts(changes, before, next)
    }
    const confirmButton = button('review-confirm')
    confirmButton.textContent = removing ? 'Ya, arsipkan' : 'Ya, simpan'
    button('review-cancel').onclick = () => dialog.close()
    confirmButton.onclick = () => {
      if (!dialog.open) return
      dialog.close()
      void commit(next, removing)
    }
    dialog.showModal()
  }

  form.onsubmit = (event) => {
    event.preventDefault()
    if (busy || stale) return
    clearError()
    const result = parseProduct(values())
    if ('error' in result) return problemText(result.error, result.field)
    if (original && !dirty()) return problemText('Belum ada perubahan yang perlu disimpan.')
    if (result.value.published || original?.published) review(result.value, false)
    else void commit(result.value, false)
  }
  archive.onclick = () => {
    if (original && !busy && !stale) review(original, true)
  }

  async function finish(notice: string) {
    editor.abort()
    history.replaceState(null, '', '/produk')
    form.hidden = true
    element('back-products').hidden = true
    title.textContent = 'Produk & harga'
    element('product-summary').textContent = 'Memuat daftar terbaru…'
    const feedback = element('product-feedback')
    feedback.textContent = notice
    feedback.hidden = false
    title.focus()
    window.scrollTo(0, 0)
    try {
      const { products } = await adminRequest<{ products: Product[] }>('/api/products', {
        signal: page,
      })
      showProducts(products)
    } catch {
      if (page.aborted) return
      element('product-summary').textContent = 'Daftar belum diperbarui.'
      element('product-failure-message').textContent =
        'Muat ulang daftar untuk melihat hasil penyimpanan.'
      element('product-failure').hidden = false
    }
  }

  async function commit(next: ProductInput, removing: boolean) {
    if (busy || stale || signal.aborted) return
    clearError()
    busy = true
    form.inert = true
    form.setAttribute('aria-busy', 'true')
    const target = removing ? archive : save
    const previous = target.textContent
    target.textContent = removing ? 'Mengarsipkan…' : 'Menyimpan…'
    let failure: unknown
    try {
      const path = original ? productUrl(original.id) : '/api/products'
      const body = original ? { ...(removing ? {} : next), version: original.version } : next
      await adminRequest(path, {
        method: removing ? 'DELETE' : original ? 'PATCH' : 'POST',
        body,
        signal,
      })
    } catch (error) {
      failure = error
    } finally {
      busy = false
      form.inert = false
      form.removeAttribute('aria-busy')
      target.textContent = previous
    }
    if (signal.aborted) return
    if (!failure) {
      await finish(
        next.name +
          (removing
            ? ' sudah diarsipkan.'
            : next.published
              ? ' sudah tersimpan di menu pelanggan.'
              : ' tersimpan sebagai draf.'),
      )
      return
    }
    if (failure instanceof AdminError) {
      if (failure.status === 409 && !original) {
        return problemText(
          'Alamat produk sudah digunakan, termasuk oleh produk arsip. Pilih alamat lain.',
          'product-slug',
        )
      }
      if (failure.status === 409 && original) {
        stale = true
        save.disabled = archive.disabled = true
        reload.hidden = false
        problemText('Produk berubah di perangkat lain. Periksa versi terbaru sebelum mengubahnya.')
        try {
          const server = await adminRequest<Product>(productUrl(original.id), { signal })
          compareProducts(latest, server, next, true)
          latest.hidden = false
        } catch {
          if (!signal.aborted) check.hidden = false
        }
        return
      }
      if (failure.status === 0 || failure.status >= 500 || failure.status === 404) {
        check.hidden = false
        return problemText(
          failure.status === 404
            ? 'Produk sudah tidak tersedia.'
            : 'Hasil penyimpanan belum diketahui. Periksa daftar sebelum mencoba lagi.',
        )
      }
    }
    problemText(
      failure instanceof Error ? failure.message : 'Penyimpanan gagal. Periksa isian Anda.',
    )
  }
}
