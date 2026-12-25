import { adminRequest, AdminError } from './api'
import './media.css'

type Photo = {
  id: string
  width: number | null
  height: number | null
  sizeBytes: number
  createdAt: number
  version: number
  attached: boolean
}
type Gallery = { page: number; limit: number; hasMore: boolean; media: Photo[] }
interface PickerOptions {
  label: string
  fallback?: string
  signal: AbortSignal
  onChange: (id: string | null) => void
}

const formats = ['image/jpeg', 'image/png', 'image/webp', 'image/avif']
const fileLimit = 3 * 1024 * 1024
const pageSize = 12
const photoPath = (id: string) => '/api/media/' + encodeURIComponent(id)

function node<K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string) {
  const item = document.createElement(tag)
  item.className = css
  if (text) item.textContent = text
  return item
}

function button(label: string, action: () => void, css = 'outline') {
  const control = node('button', css, label)
  control.type = 'button'
  control.onclick = action
  return control
}

function preview(src: string, alt: string) {
  const box = node('div', 'media-image')
  const image = node('img', '')
  image.alt = alt
  image.onerror = () => box.replaceChildren(node('span', 'media-missing', 'Foto tidak tersedia'))
  image.src = src
  box.append(image)
  return box
}

function dialog(host: HTMLElement, title: string, signal: AbortSignal) {
  const modal = node('dialog', 'media-dialog')
  modal.setAttribute('aria-label', title)
  const heading = node('div', 'media-heading')
  const close = button('Tutup', () => modal.close())
  heading.append(node('h2', '', title), close)
  modal.append(heading)
  host.append(modal)
  const abort = () => modal.close()
  signal.addEventListener('abort', abort, { once: true })
  modal.onclose = () => {
    signal.removeEventListener('abort', abort)
    modal.remove()
  }
  return { modal, close }
}

class InvalidPhoto extends Error {}

function checkSize(width: number, height: number) {
  if (!width || !height || width > 2048 || height > 2048 || width * height > 2_000_000)
    throw new InvalidPhoto('Gunakan foto hingga 2 megapiksel dengan sisi maksimal 2.048 piksel.')
}

// Baca dimensi sebelum dekode. Hanya piksel hasil konversi AVIF yang dikirim ke server.
async function preparePhoto(file: File): Promise<Blob> {
  if (!file.size || file.size > fileLimit) throw new InvalidPhoto('Pilih satu foto hingga 3 MiB.')
  if (!formats.includes(file.type)) throw new InvalidPhoto('Gunakan JPG, PNG, WebP, atau AVIF.')
  const { imageSize } = await import('image-size')
  let meta: ReturnType<typeof imageSize>
  try {
    meta = imageSize(new Uint8Array(await file.arrayBuffer()))
    if ('image/' + (meta.type === 'jpg' ? 'jpeg' : meta.type) !== file.type) throw new Error()
  } catch {
    throw new InvalidPhoto('File tidak dapat dibaca. Pastikan format dan isi foto sesuai.')
  }
  checkSize(meta.width, meta.height)
  if (file.type !== 'image/avif') return file
  for (const image of meta.images ?? []) checkSize(image.width, image.height)
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new InvalidPhoto('AVIF tidak dapat dibuka di perangkat ini. Gunakan JPG, PNG, atau WebP.')
  }
  try {
    checkSize(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (!context) throw new InvalidPhoto('Gagal mengubah AVIF. Gunakan JPG, PNG, atau WebP.')
    context.drawImage(bitmap, 0, 0)
    const image = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.92),
    )
    if (!image || image.size > fileLimit)
      throw new InvalidPhoto('Hasil konversi AVIF gagal atau terlalu besar. Perkecil foto.')
    return image
  } finally {
    bitmap.close()
  }
}

function failure(error: unknown, write = false) {
  if (
    error instanceof InvalidPhoto ||
    (error instanceof AdminError && error.status > 0 && error.status < 500)
  )
    return error.message
  return write
    ? 'Hasil perubahan belum diketahui. Muat ulang daftar sebelum mencoba lagi.'
    : 'Galeri belum dapat dimuat. Periksa koneksi dan coba lagi.'
}

function details(photo: Photo) {
  const width = photo.width && photo.height ? photo.width + ' × ' + photo.height + ' px · ' : ''
  const size =
    photo.sizeBytes < 1024 ? photo.sizeBytes + ' B' : Math.ceil(photo.sizeBytes / 1024) + ' KiB'
  return width + size
}

function collection(host: HTMLElement, signal: AbortSignal, choose?: (id: string) => void) {
  const input = node('input', '')
  input.type = 'file'
  input.hidden = true
  input.accept = formats.join(',')
  input.setAttribute('aria-label', 'Berkas foto')
  const heading = node('div', 'media-heading')
  const upload = button('Unggah foto', () => input.click(), 'media-upload')
  heading.append(
    node(choose ? 'h3' : 'h2', '', choose ? 'Galeri toko' : 'Galeri foto'),
    upload,
    input,
  )
  const help = node(
    'p',
    'media-help',
    'JPG, PNG, WebP, atau AVIF · Maksimal 3 MiB, 2 megapiksel dan 2.048 px per sisi. AVIF dikonversi di perangkat ini.',
  )
  const feedback = node('p', 'media-feedback')
  feedback.setAttribute('role', 'status')
  const grid = node('div', 'media-grid')
  const pager = node('div', 'media-pager')
  const status = node('p', 'media-loading', 'Memuat galeri foto…')
  status.setAttribute('role', 'status')
  const retry = button('Muat ulang daftar', () => void load(page))
  retry.hidden = true
  host.append(heading, help, feedback, status, retry, grid, pager)
  let page = 1
  let busy = false
  let loading: AbortController | undefined
  const modal = host.closest('dialog')

  function writing(active: boolean) {
    busy = active
    upload.disabled = active
    input.disabled = active
    grid.inert = active
    pager.inert = active
    retry.disabled = active
    if (modal) {
      const close = modal.querySelector('button')
      if (close) close.disabled = active
      modal.oncancel = active ? (event) => event.preventDefault() : null
    }
  }

  input.onchange = async () => {
    const file = input.files?.[0]
    input.value = ''
    if (!file || busy || signal.aborted) return
    writing(true)
    feedback.textContent = 'Memeriksa foto…'
    let submitted = false
    try {
      const body = await preparePhoto(file)
      if (signal.aborted) return
      feedback.textContent = 'Mengunggah foto…'
      submitted = true
      const { id } = await adminRequest<{ id: string }>('/api/media', {
        method: 'POST',
        body,
        signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      })
      if (signal.aborted) return
      if (choose) {
        choose(id)
        return
      }
      feedback.textContent =
        'Foto berhasil diunggah. Pilih foto ini saat mengedit produk atau promo.'
      await load(1)
    } catch (error) {
      if (signal.aborted) return
      feedback.textContent = failure(error, submitted)
      if (submitted) retry.hidden = false
    } finally {
      writing(false)
    }
  }

  function inspect(photo: Photo, archive = false) {
    if (busy || signal.aborted) return
    const { modal: viewer, close } = dialog(
      host,
      archive ? 'Arsipkan foto ini?' : 'Pratinjau foto',
      signal,
    )
    viewer.classList.add('media-viewer')
    const text = node(
      'p',
      '',
      archive
        ? 'Foto akan hilang dari galeri dan tidak bisa dipilih lagi untuk produk atau promo.'
        : details(photo),
    )
    viewer.append(preview(photoPath(photo.id), 'Pratinjau foto'), text)
    if (archive) {
      close.textContent = 'Batal'
      const confirm = button(
        'Arsipkan foto',
        async () => {
          if (busy || signal.aborted) return
          writing(true)
          close.disabled = confirm.disabled = true
          viewer.oncancel = (e) => e.preventDefault()
          text.textContent = 'Mengarsipkan foto…'
          try {
            await adminRequest(photoPath(photo.id), {
              method: 'DELETE',
              body: { version: photo.version },
              signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
            })
            if (signal.aborted) return
            feedback.textContent = 'Foto berhasil diarsipkan.'
          } catch (error) {
            if (signal.aborted) return
            feedback.textContent = failure(error, true)
          } finally {
            writing(false)
            viewer.close()
          }
          await load(page)
          if (!signal.aborted) upload.focus()
        },
        'media-archive',
      )
      viewer.append(confirm)
    }
    viewer.showModal()
  }

  function tile(photo: Photo, number: number) {
    const card = node('article', 'media-card')
    card.dataset.mediaId = photo.id
    const photoButton = button(
      '',
      () => (choose ? choose(photo.id) : inspect(photo)),
      'media-thumb',
    )
    const action = choose ? 'Pilih foto' : 'Pratinjau foto'
    photoButton.setAttribute('aria-label', action + ' ' + number)
    photoButton.append(preview(photoPath(photo.id), ''), node('span', 'media-caption', action))
    const description = node('div', 'media-description')
    const date = new Date(photo.createdAt * 1000).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    })
    description.append(node('strong', '', date), node('span', '', details(photo)))
    if (!choose) {
      if (photo.attached) {
        description.append(node('span', 'media-attached', 'Dipakai produk atau promo'))
      } else {
        const archive = button('Arsipkan', () => inspect(photo, true), 'media-link')
        archive.setAttribute('aria-label', 'Arsipkan foto ' + number)
        description.append(archive)
      }
    }
    card.append(photoButton, description)
    return card
  }

  async function load(number: number) {
    if (signal.aborted) return
    loading?.abort()
    loading = new AbortController()
    const read = AbortSignal.any([loading.signal, signal])
    page = number
    status.textContent = 'Memuat galeri foto…'
    retry.hidden = true
    grid.replaceChildren()
    pager.replaceChildren()
    try {
      const data = await adminRequest<Gallery>('/api/media?page=' + number + '&limit=' + pageSize, {
        signal: read,
      })
      if (read.aborted) return
      if (!data.media.length && number > 1) {
        await load(number - 1)
        return
      }
      status.textContent = ''
      if (!data.media.length) {
        const empty = node('div', 'media-empty')
        const icon = node('img', '')
        icon.src = '/brand/image.svg'
        icon.alt = ''
        empty.append(
          icon,
          node('h3', '', 'Belum ada foto'),
          node('p', '', 'Unggah foto pertama untuk katalog atau promo toko.'),
        )
        grid.append(empty)
        return
      }
      data.media.forEach((photo, i) => grid.append(tile(photo, (number - 1) * pageSize + i + 1)))
      if (data.hasMore || number > 1) {
        const back = button('Sebelumnya', () => void load(number - 1))
        const next = button('Berikutnya', () => void load(number + 1))
        back.disabled = number === 1
        next.disabled = !data.hasMore
        pager.append(back, node('span', '', 'Halaman ' + number), next)
      }
    } catch (error) {
      if (read.aborted) return
      status.textContent = failure(error)
      retry.hidden = false
    }
  }
  void load(1)
}

export function startMedia(signal: AbortSignal): void {
  const host = document.getElementById('media-library')
  if (!host || signal.aborted) return
  host.replaceChildren()
  collection(host, signal)
}

export function photoPicker(
  host: HTMLElement,
  initialId: string | null,
  options: PickerOptions,
): void {
  const { signal, label, fallback, onChange } = options
  if (signal.aborted) return
  let selected = initialId
  const wrapper = node('div', 'photo-picker')
  wrapper.setAttribute('role', 'group')
  wrapper.setAttribute('aria-label', label)
  const thumb = node('div', 'picker-thumb')
  const body = node('div', 'picker-info')
  const state = node('span', '')
  state.setAttribute('role', 'status')
  const buttons = node('div', 'picker-actions')
  const trigger = button('Pilih foto', open, 'media-link')
  const detach = button('Lepas foto', () => setChoice(null), 'media-link')
  buttons.append(trigger, detach)
  body.append(node('strong', '', label), state, buttons)
  wrapper.append(thumb, body)
  host.replaceChildren(wrapper)

  function render() {
    const source = selected
      ? photoPath(selected)
      : fallback?.startsWith('/brand/')
        ? fallback
        : '/brand/image.svg'
    thumb.replaceChildren(preview(source, selected ? label : ''))
    state.textContent = selected ? 'Foto dipilih' : 'Belum ada foto'
    trigger.textContent = selected ? 'Ganti foto' : 'Pilih foto'
    detach.hidden = !selected
  }
  function setChoice(id: string | null) {
    if (signal.aborted || selected === id) return
    selected = id
    render()
    state.textContent = id
      ? 'Foto dipilih. Simpan perubahan untuk menerapkan.'
      : 'Foto dilepas dari pilihan. Berkas tetap ada di galeri.'
    trigger.focus()
    onChange(id)
  }
  function open() {
    if (signal.aborted) return
    const { modal } = dialog(host, 'Pilih foto', signal)
    const controller = new AbortController()
    modal.addEventListener('close', () => controller.abort(), { once: true })
    const library = node('div', 'media-library')
    modal.append(library)
    collection(library, AbortSignal.any([controller.signal, signal]), (id) => {
      modal.close()
      setChoice(id)
    })
    modal.showModal()
  }
  render()
}
