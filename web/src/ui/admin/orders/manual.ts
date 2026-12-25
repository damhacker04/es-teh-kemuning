import type { OrderInput } from '../../../modules/orders/domain/types'
import { wibDay } from '../../../shared/wib'
import { element } from '../../shared/display'
import { AdminError, adminRequest, protectDraft } from '../api'
import { serverNow } from '../session'
import { manualItems } from './manual-items'
import { previewManual, type ManualCatalog } from './manual-quote'

type State = 'loading' | 'editing' | 'sending' | 'reload' | 'uncertain' | 'conflict'

function today() {
  return wibDay(new Date(serverNow() * 1000)).date
}

export function startManual(
  signal: AbortSignal,
  open: (id: string) => void,
  back: (reference?: string) => void,
) {
  if (signal.aborted) return () => false
  const form = element<HTMLFormElement>('manual-form')
  const fields = element<HTMLFieldSetElement>('manual-fields')
  const channel = element<HTMLSelectElement>('manual-source')
  const purpose = element<HTMLSelectElement>('manual-purpose')
  const delivery = element<HTMLSelectElement>('manual-delivery')
  const date = element<HTMLInputElement>('manual-date')
  const time = element<HTMLInputElement>('manual-time')
  const notes = element<HTMLTextAreaElement>('manual-notes')
  const reference = element<HTMLInputElement>('manual-reference')
  const search = element<HTMLButtonElement>('manual-search')
  const error = element('manual-error')
  const status = element('manual-status')
  const save = element<HTMLButtonElement>('manual-save')
  const retry = element<HTMLButtonElement>('manual-retry')
  const reload = element<HTMLButtonElement>('manual-reload')
  const cancel = element<HTMLButtonElement>('manual-cancel')
  const items = manualItems(signal, changed)
  let catalog: ManualCatalog | undefined
  let state: State = 'loading'
  let dirty = false
  // Satu formulir memakai satu kunci. Jangan membuat pesanan kedua jika
  // permintaan pertama tersimpan tetapi responsnya hilang.
  const idempotencyKey = crypto.randomUUID()
  let pending: OrderInput | undefined
  const hasDraft = () => dirty || !!pending
  protectDraft(hasDraft, signal)

  function controls(next: State, message = '') {
    state = next
    const sending = state === 'sending'
    fields.disabled = state !== 'editing'
    save.disabled = fields.disabled
    save.hidden = state === 'uncertain' || state === 'conflict' || state === 'reload'
    retry.hidden = state !== 'uncertain'
    reload.hidden = state !== 'reload'
    element('manual-check').hidden = state !== 'uncertain' && state !== 'conflict'
    cancel.disabled = sending
    reference.disabled = sending
    search.disabled = sending
    form.setAttribute('aria-busy', String(state === 'loading' || sending))
    status.textContent = message
    error.textContent = ''
  }

  function problem(message: string) {
    error.textContent = message
    error.focus()
  }

  function read(menu: ManualCatalog): OrderInput {
    return {
      items: items.read(),
      purpose: purpose.value === 'acara' ? 'acara' : 'biasa',
      delivery: delivery.value === 'antar' ? 'antar' : 'ambil',
      manualChannel: channel.value === 'stand' ? 'stand' : 'whatsapp',
      neededOn: date.value,
      neededTime: time.value || null,
      notes: notes.value.trim(),
      catalogVersion: menu.catalogVersion,
      policyVersion: menu.policyVersion,
    }
  }

  function preview() {
    date.min = today()
    if (catalog) error.textContent = previewManual(read(catalog), catalog, date.min) ?? ''
  }

  function changed(event?: Event) {
    if (state !== 'editing') return
    dirty = true
    status.textContent = ''
    if (event?.target !== notes) preview()
  }

  async function loadCatalog() {
    controls('loading', 'Memuat minuman dan ketentuan…')
    try {
      const menu = await adminRequest<ManualCatalog>('/api/orders/catalog', { signal })
      if (signal.aborted) return
      if (!menu.variants.length) {
        controls('reload')
        problem('Belum ada minuman yang tersedia. Periksa menu di Produk & harga.')
        return
      }
      const previous = catalog ? element('manual-subtotal').textContent : null
      catalog = menu
      items.populate(menu.variants)
      controls('editing')
      preview()
      if (previous) {
        status.textContent = `Subtotal sebelumnya ${previous}. Periksa kembali pilihan minuman, harga dan ketentuan terbaru sebelum menyimpan.`
        status.focus()
      }
    } catch (cause) {
      if (signal.aborted) return
      controls('reload')
      problem(cause instanceof AdminError ? cause.message : 'Katalog belum bisa dimuat.')
    }
  }

  async function send(body: OrderInput) {
    const replay = !!pending
    pending = body
    controls('sending', 'Menyimpan permintaan…')
    let result: { id: string }
    try {
      result = await adminRequest<{ id: string }>('/api/orders', {
        method: 'POST',
        idempotencyKey,
        body,
        signal,
      })
      if (typeof result.id !== 'string' || !result.id) throw new Error()
    } catch (cause) {
      if (signal.aborted) return
      if (
        !(cause instanceof AdminError) ||
        !cause.status ||
        cause.status >= 500 ||
        cause.status === 408 ||
        (replay && cause.status === 429)
      ) {
        controls('uncertain')
        problem(
          'Hasil penyimpanan belum diketahui. Periksa daftar pesanan. Jika belum tercatat, coba lagi di sini dengan data yang sama.',
        )
      } else if (cause.code === 'keyConflict') {
        controls('conflict')
        problem(
          'Kunci permintaan sudah dipakai dengan rincian lain. Periksa daftar pesanan sebelum membuat permintaan baru.',
        )
      } else {
        pending = undefined
        controls(cause.status === 409 ? 'reload' : 'editing')
        problem(cause.message)
      }
      return
    }
    if (signal.aborted) return
    dirty = false
    pending = undefined
    open(result.id)
  }

  form.addEventListener('input', changed, { signal })
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (state !== 'editing' || !catalog) return
      preview()
      if (!form.reportValidity()) return
      if (error.textContent) {
        error.focus()
        return
      }
      void send(read(catalog))
    },
    { signal },
  )

  reference.addEventListener('input', () => reference.setCustomValidity(''), { signal })
  element('manual-lookup').addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (state === 'sending') return
      const code = reference.value.trim().toUpperCase()
      if (!/^D17-[A-Z0-9]{6}$/.test(code)) {
        reference.setCustomValidity('Masukkan kode seperti D17-K7M4P9.')
        reference.reportValidity()
        return
      }
      back(code)
    },
    { signal },
  )
  cancel.addEventListener('click', () => back(), { signal })
  reload.addEventListener(
    'click',
    () => {
      if (state === 'reload') void loadCatalog()
    },
    { signal },
  )
  retry.addEventListener(
    'click',
    () => {
      if (state === 'uncertain' && pending) void send(pending)
    },
    { signal },
  )

  void loadCatalog()
  return hasDraft
}
