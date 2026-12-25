import { element } from '../shared/display'
import { adminJsonBytes } from '../../contracts/admin-limits'
import { AdminError, adminRequest, protectDraft } from './api'
import { hasRecentLogin } from './session'
import { contentChanges, type Content } from './content-fields'
import { editFaq, fillContent, readContent, showLines } from './content-view'

export function startContent(profile: boolean, signal: AbortSignal) {
  const url = profile ? '/api/settings' : '/api/policies'
  const form = element<HTMLFormElement>('content-form')
  const fields = element<HTMLFieldSetElement>('content-inputs')
  const review = element<HTMLDialogElement>('publish-review')
  const publish = element<HTMLButtonElement>('publish-content')
  const reload = element<HTMLButtonElement>('reload-content')
  const status = element('content-status')
  let saved: Content | undefined
  let pending: Content | undefined
  let dirty = false
  let busy = false
  let needsReload = false

  function buttons() {
    fields.disabled = busy
    reload.disabled = busy
    publish.disabled = busy || needsReload || !dirty
  }
  function message(text: string, problem = false) {
    status.classList.toggle('error', problem)
    status.textContent = text
  }
  function changed() {
    if (!saved) return
    const draft = readContent(saved)
    dirty = contentChanges(saved, draft).length > 0
    if (!needsReload)
      message(
        dirty ? 'Perubahan belum diterbitkan.' : 'Sesuai data terbit · Versi ' + saved.version,
      )
    buttons()
  }
  function show(data: Content) {
    saved = data
    needsReload = false
    fillContent(data)
    form.hidden = false
    element('content-preview').hidden = false
    changed()
  }
  async function load() {
    if (busy || (dirty && !confirm('Muat data terbaru dan tinggalkan perubahan di formulir?')))
      return
    busy = true
    buttons()
    message('Memuat data toko…')
    try {
      const data = await adminRequest<Content>(url, { signal })
      if (!signal.aborted) show(data)
    } catch (error) {
      if (signal.aborted) return
      message(
        error instanceof AdminError ? error.message : 'Data belum dapat dimuat. Coba muat ulang.',
        true,
      )
    } finally {
      busy = false
      buttons()
    }
  }
  function changingContact(draft: Content) {
    return (
      saved && 'name' in saved && 'name' in draft && saved.whatsappNumber !== draft.whatsappNumber
    )
  }
  function checkLogin(draft: Content) {
    if (!changingContact(draft) || hasRecentLogin()) return true
    message(
      'Keluar lalu masuk kembali sebelum mengubah nomor WhatsApp. Perubahan lain dapat disimpan terpisah.',
      true,
    )
    status.focus()
    return false
  }
  function preview(event: SubmitEvent) {
    event.preventDefault()
    if (!saved || busy || needsReload || pending) return
    const draft = readContent(saved)
    if (!form.reportValidity() || !checkLogin(draft)) return
    if (!profile && new TextEncoder().encode(JSON.stringify(draft)).byteLength > adminJsonBytes) {
      message('Isi ketentuan terlalu panjang. Persingkat jawaban sebelum menerbitkan.', true)
      status.focus()
      return
    }
    const changes = contentChanges(saved, draft)
    if (!changes.length) return
    showLines('review-changes', changes)
    pending = draft
    review.showModal()
  }

  async function save() {
    const draft = pending
    if (!draft || busy || needsReload) return
    review.close()
    pending = undefined
    if (!checkLogin(draft)) return
    const body =
      changingContact(draft) && 'name' in draft
        ? {
            ...draft,
            confirmWhatsappNumber: element<HTMLInputElement>('confirmWhatsappNumber').value || null,
          }
        : draft
    busy = true
    buttons()
    message('Menerbitkan perubahan…')
    try {
      const result = await adminRequest<{ version: number }>(url, { method: 'PATCH', body, signal })
      if (signal.aborted) return
      show({ ...draft, version: result.version })
      message('Perubahan berhasil diterbitkan · Versi ' + result.version)
    } catch (error) {
      if (signal.aborted) return
      const code = error instanceof AdminError ? error.status : undefined
      needsReload = code === 409 || code === 0 || (code !== undefined && code >= 500)
      if (code === 409)
        message(
          'Ada versi lebih baru. Perubahan di sini belum diterbitkan. Muat ulang untuk memeriksanya.',
          true,
        )
      else if (needsReload)
        message('Hasil penerbitan belum diketahui. Muat ulang untuk memeriksa data terbit.', true)
      else message(error instanceof Error ? error.message : 'Data belum dapat diterbitkan.', true)
    } finally {
      busy = false
      buttons()
      if (!signal.aborted) status.focus()
    }
  }

  protectDraft(() => dirty, signal)
  if (!profile) editFaq(changed, signal)
  form.addEventListener('input', changed, { signal })
  form.addEventListener('submit', preview, { signal })
  reload.addEventListener('click', () => void load(), { signal })
  element('publish-cancel').addEventListener('click', () => review.close(), { signal })
  review.addEventListener(
    'close',
    () => {
      if (!review.open) pending = undefined
    },
    { signal },
  )
  element('publish-confirm').addEventListener('click', () => void save(), { signal })
  signal.addEventListener('abort', () => review.close(), { once: true })
  void load()
}
