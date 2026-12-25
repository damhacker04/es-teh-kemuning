import { quoteOrder } from '../../modules/orders/domain/quote'
import { OrderError, type OrderInput, type Quote } from '../../modules/orders/domain/types'
import { element, todayWib } from '../shared/display'
import { catalog, whatsappURL, type Storefront } from './catalog'
import { clearCart, readCart, rememberCart } from './cart-storage'
import { orderCart } from './order-cart'
import { drinkPicker } from './order-drink'
import { markPending, pendingKey } from './order-intent'
import { recoveryView, review, screen, success, type Receipt } from './order-review'
import { verification } from './turnstile'

interface Submission {
  order: OrderInput
  quote: Quote | null
  key: string
}

function unavailable(message: string) {
  element('entry').hidden = true
  element('loading').textContent = message
  element('loading').hidden = false
  element('reload-menu').hidden = false
  element('unavailable-contact').hidden = false
}

function setup(initial: Storefront) {
  let store = initial
  let retryKey = pendingKey()
  const cart = orderCart(store, Boolean(retryKey))
  const picker = drinkPicker(cart.add)
  const save = element<HTMLButtonElement>('save')
  const edit = element<HTMLButtonElement>('edit')
  const failed = element('failed')
  const recovery = element('pending-save')
  const retryNotes = element<HTMLTextAreaElement>('recovery-notes')
  const startNew = element<HTMLButtonElement>('new-request')
  const confirmNew = element<HTMLButtonElement>('confirm-new')
  let reset: (() => void) | undefined
  let token: string | null = null
  let busy = false
  let uncertain = false
  let submission: Submission | undefined

  function confirmRestart(open: boolean) {
    startNew.setAttribute('aria-expanded', String(open))
    element('confirm-request').hidden = !open
  }

  function showRecovery() {
    recovery.hidden = !retryKey
    if (retryKey) {
      element('pending-help').textContent =
        submission?.quote === null
          ? 'Katalog, ketentuan atau tanggal sudah berubah. Periksa permintaan lama sebelum memesan lagi.'
          : uncertain
            ? 'Pilihanmu masih ada. Pilih Coba lagi untuk memeriksa permintaan yang sama.'
            : 'Periksa kembali pilihan dan tanggal. Catatan pribadi tidak disimpan di perangkat. Jika ada catatan sebelumnya, masukkan kembali persis seperti semula. Periksa pesanan lalu pilih Coba lagi.'
    }
    save.textContent = retryKey ? 'Coba lagi' : 'Simpan permintaan'
    startNew.disabled = busy || !store.variants.length
    confirmRestart(false)
  }
  showRecovery()
  startNew.onclick = () => {
    if (busy) return
    confirmRestart(true)
    confirmNew.focus()
  }
  element('cancel-new').onclick = () => {
    confirmRestart(false)
    startNew.focus()
  }
  confirmNew.onclick = () => {
    if (busy || !retryKey || !store.variants.length) return
    retryKey = submission = undefined
    retryNotes.value = ''
    recoveryView()
    markPending()
    window.removeEventListener('beforeunload', guard)
    uncertain = edit.disabled = false
    failed.textContent = ''
    element('manual-contact').hidden = true
    showRecovery()
    screen('entry')
  }

  function updateToken(value: string | null) {
    token = value
    save.disabled = busy || value === null
  }

  function menu(slug: string | null) {
    element('loading').hidden = true
    if (!store.variants.length) {
      unavailable('Belum ada minuman yang tersedia. Silakan cek lagi nanti.')
      return
    }
    element('minimum-order').textContent =
      'Acara atau antar minimal ' +
      store.policies.minimumMedium +
      ' cup Medium. Harga, jadwal dan pembayaran dikonfirmasi bersama Om Agus.'
    element('next-action').textContent = whatsappURL(store.whatsappNumber)
      ? 'Lanjutkan dengan mengirim kode ke Om Agus.'
      : 'Kontak toko belum tersedia di situs. Simpan kode untuk disampaikan kepada Om Agus.'
    picker(store.variants, slug)
    element('entry').hidden = false
  }
  menu(new URLSearchParams(location.search).get('rasa'))
  // Draf lama harus dicocokkan dengan sidik permintaan asli. Harga, ketentuan,
  // atau ketersediaan saat ini tidak menentukan apakah kode sudah tercatat.
  const saved = readCart()
  if (
    retryKey &&
    saved?.items.length &&
    saved.neededOn &&
    (saved.catalogVersion !== store.catalogVersion ||
      saved.policyVersion !== store.policyVersion ||
      saved.neededOn < todayWib() ||
      !store.variants.length)
  ) {
    submission = { key: retryKey, order: { ...saved, notes: '' }, quote: null }
    showRecovery()
    recoveryView(submission.order)
    reset = verification(store.turnstileSiteKey, element('check'), updateToken)
  }
  edit.onclick = () => screen('entry')

  element('details').onsubmit = (event) => {
    event.preventDefault()
    if (busy || uncertain) return
    const order = cart.read()
    try {
      const quote = quoteOrder(order, store.variants, todayWib(), store.policies)
      if (!submission || JSON.stringify(submission.order) !== JSON.stringify(order)) {
        submission = { order, quote, key: retryKey ?? crypto.randomUUID() }
      }
      failed.textContent = ''
      review(order, quote, store.policies.settlementDaysBefore)
      if (!reset) reset = verification(store.turnstileSiteKey, element('check'), updateToken)
    } catch (error) {
      const invalid = element('invalid')
      invalid.textContent =
        error instanceof OrderError ? error.message : 'Periksa pilihan dan koneksi aman.'
      invalid.focus()
    }
  }

  function guard(event: BeforeUnloadEvent) {
    event.preventDefault()
  }

  async function refreshCatalog() {
    const fresh = await catalog()
    const slug = element<HTMLSelectElement>('flavor').value
    store = fresh
    if (submission?.quote === null) {
      const notes = element<HTMLTextAreaElement>('notes')
      notes.value = retryNotes.value
      element('notes-count').textContent = notes.value.length + '/500'
      retryNotes.value = ''
      recoveryView()
    }
    submission = undefined
    cart.reconcile(fresh)
    screen('entry')
    menu(slug)
    if (fresh.variants.length) element('invalid').focus()
  }

  save.onclick = async () => {
    if (busy || !submission || token === null) return
    const checking = submission.quote === null
    if (checking) submission.order.notes = retryNotes.value
    retryNotes.disabled = true
    busy = save.disabled = edit.disabled = true
    startNew.disabled = true
    confirmRestart(false)
    rememberCart(submission.order)
    markPending(submission.key)
    window.addEventListener('beforeunload', guard)
    save.textContent = checking ? 'Memeriksa…' : 'Menyimpan…'
    failed.textContent = ''
    element('manual-contact').hidden = true
    try {
      const response = await fetch(
        checking ? '/api/orders?summary=1&recover=1' : '/api/orders?summary=1',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': submission.key },
          body: JSON.stringify({ ...submission.order, turnstileToken: token }),
          signal: AbortSignal.timeout(25000),
        },
      )
      const data: Partial<Receipt> & { error?: string; code?: string } = await response.json()
      if (response.ok && data.reference && /^D17-[A-Z0-9]{6}$/.test(data.reference)) {
        window.removeEventListener('beforeunload', guard)
        markPending()
        recovery.hidden = true
        clearCart()
        success(
          { reference: data.reference, summary: data.summary },
          submission.order,
          submission.quote,
          store.whatsappNumber,
        )
        return
      }
      if (
        response.status === 409 &&
        (data.code === 'keyConflict' || (data.code !== 'catalogChanged' && retryKey))
      ) {
        retryKey = submission.key
        uncertain = false
        failed.textContent = checking
          ? 'Rincian belum cocok. Periksa catatan sebelumnya atau hubungi Om Agus.'
          : 'Permintaan sebelumnya sudah tercatat dengan rincian berbeda. Pilih Ubah pilihan untuk mencocokkan kembali minuman, tanggal dan catatan asli atau hubungi Om Agus.'
      } else if (response.status === 409) {
        uncertain = false
        try {
          await refreshCatalog()
          retryKey = undefined
        } catch {
          failed.textContent =
            'Katalog berubah tetapi belum bisa dimuat. Periksa koneksi lalu coba lagi.'
        }
      } else if (response.status >= 500 || response.ok) {
        throw new Error('Status penyimpanan belum diketahui.')
      } else {
        failed.textContent = data.error || 'Belum dapat menyimpan permintaan.'
      }
    } catch {
      retryKey = submission.key
      uncertain = true
      failed.textContent =
        'Status penyimpanan belum diketahui. Coba lagi untuk memeriksa permintaan yang sama.'
    }
    if (!retryKey) markPending()
    if (!uncertain || pendingKey() === retryKey) window.removeEventListener('beforeunload', guard)
    element('manual-contact').hidden = !retryKey || !whatsappURL(store.whatsappNumber)
    busy = false
    retryNotes.disabled = false
    showRecovery()
    edit.disabled = uncertain
    reset?.()
  }
}

element('loading').hidden = false
catalog()
  .then(setup)
  .catch(() => {
    unavailable('Menu belum dapat dimuat. Periksa koneksi lalu muat ulang halaman.')
  })
