import type { Promotion, PromotionInput } from '../../contracts/management'
import { element, textNode } from '../shared/display'
import { photoURL } from '../storefront/catalog'
import { AdminError, adminRequest, protectDraft } from './api'
import { photoPicker } from './media'
import { promotionEpoch, promotionPhase, promotionTime } from './promotion-time'
import { serverNow as now } from './session'

const endpoint = '/api/promotions'
const date = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
})
function stamp(value: number) {
  const seconds = value % 60
  return date.format(value * 1000) + (seconds ? '.' + String(seconds).padStart(2, '0') : '')
}
function period(promo: PromotionInput) {
  return stamp(promo.startsAt) + ' – ' + stamp(promo.endsAt) + ' WIB'
}

export function startPromotions(signal: AbortSignal): void {
  if (signal.aborted) return
  const form = element<HTMLFormElement>('promo-editor')
  const title = element<HTMLInputElement>('promo-title')
  const description = element<HTMLTextAreaElement>('promo-body')
  const from = element<HTMLInputElement>('promo-start')
  const until = element<HTMLInputElement>('promo-end')
  const publish = element<HTMLInputElement>('promo-published')
  const picture = element<HTMLImageElement>('promo-picture')
  const save = element<HTMLButtonElement>('promo-save')
  const archive = element<HTMLButtonElement>('promo-archive')
  const resolve = element<HTMLButtonElement>('promo-resolve')
  const feedback = element('promo-feedback')
  const review = element('promo-review')
  const latest = element('promo-latest')
  const list = element('promo-list')
  const count = element('promo-count')
  const rows = element('promo-rows')
  let promos: Promotion[] = []
  let editing: Promotion | undefined
  let picker: AbortController | undefined
  let photoId: string | null = null
  let baseline: string
  let saving = false
  let loading = false
  let loaded = false
  let blocked = false
  let clock: number

  function snapshot() {
    return JSON.stringify([
      title.value,
      description.value,
      from.value,
      until.value,
      publish.checked,
      photoId,
    ])
  }
  const dirty = () => snapshot() !== baseline
  const canLeave = () =>
    !dirty() || window.confirm('Tinggalkan perubahan promo yang belum disimpan?')
  protectDraft(() => saving || dirty(), signal)

  function controls() {
    list.inert = saving || loading
    archive.disabled = !loaded || blocked || saving || loading
    save.disabled = archive.disabled || (!!editing && !dirty())
    resolve.disabled = loading || saving
    form.inert = saving
    form.setAttribute('aria-busy', String(saving))
    list.setAttribute('aria-busy', String(loading))
  }

  function preview() {
    const start = promotionEpoch(from.value)
    const end = promotionEpoch(until.value)
    const active = publish.checked
    const future = start !== null && start > now()
    const valid = start !== null && end !== null && end > start
    element('promo-headline').textContent = title.value.trim() || 'Judul promo'
    element('promo-message').textContent =
      description.value.trim() || 'Pesan untuk pelanggan akan tampil di sini.'
    element('promo-period').textContent = valid
      ? stamp(start) + ' –\n' + stamp(end) + ' WIB'
      : 'Periksa jadwal'
    element('promo-state').textContent = !active
      ? 'Simpan sebagai draf agar hanya pengelola yang bisa melihatnya.'
      : !valid
        ? 'Periksa tanggal dan jam tayang.'
        : end <= now()
          ? 'Jadwal sudah berakhir. Pilih waktu akhir baru untuk menayangkannya.'
          : future
            ? 'Promo akan tayang otomatis pada jam mulai.'
            : 'Jadwal sudah dimulai. Beranda menampilkan 8 promo aktif terbaru.'
    save.textContent = !active
      ? editing?.published
        ? 'Simpan sebagai draf'
        : 'Simpan draf'
      : future
        ? 'Jadwalkan promo'
        : editing?.published
          ? 'Simpan perubahan'
          : 'Terbitkan promo'
  }

  function setPhoto(id: string | null) {
    photoId = id
    picture.classList.toggle('has-photo', !!id)
    picture.onerror = () => {
      picture.onerror = null
      picture.classList.remove('has-photo')
      picture.src = '/brand/original.svg'
    }
    picture.src = id ? photoURL(id) : '/brand/original.svg'
  }

  function renderList() {
    window.clearTimeout(clock)
    const time = now()
    let visible = 0
    let next = Infinity
    rows.replaceChildren()
    for (const promo of promos) {
      const phase = promotionPhase(promo, time)
      if (phase === 'Tayang') visible++
      const limited = phase === 'Tayang' && visible > 8
      if (promo.published) {
        if (promo.startsAt > time) next = Math.min(next, promo.startsAt)
        if (promo.endsAt > time) next = Math.min(next, promo.endsAt)
      }
      const row = document.createElement('div')
      row.className = 'promo-row'
      if (promo.id === editing?.id) row.setAttribute('aria-current', 'true')
      const info = document.createElement('div')
      info.append(textNode('strong', promo.title), textNode('p', period(promo)))
      const state = textNode('span', limited ? 'Di luar 8 terbaru' : phase)
      state.className = 'promo-badge'
      if (!limited) state.dataset.phase = phase
      const edit = document.createElement('button')
      edit.type = 'button'
      edit.className = 'outline'
      edit.textContent = 'Ubah'
      edit.setAttribute('aria-label', 'Ubah ' + promo.title)
      edit.onclick = () => {
        if (canLeave()) openEditor(promo)
      }
      row.append(info, state, edit)
      rows.append(row)
    }
    count.textContent = promos.length
      ? promos.length + ' promo · ' + Math.min(visible, 8) + ' tayang di Beranda'
      : 'Belum ada promo. Isi formulir di atas untuk membuat promo pertama.'
    if (Number.isFinite(next))
      clock = window.setTimeout(
        () => {
          preview()
          renderList()
        },
        Math.min((next - now()) * 1000 + 50, 2_147_483_647),
      )
  }

  function openEditor(promo?: Promotion, message = '', initial = false) {
    editing = promo
    blocked = false
    review.hidden = true
    feedback.textContent = message
    feedback.hidden = !message
    element('promo-heading').textContent = promo ? 'Ubah promo' : 'Isi promo'
    title.value = promo?.title ?? ''
    description.value = promo?.description ?? ''
    publish.checked = promo?.published ?? false
    const start = Math.floor(now() / 60) * 60
    from.value = promotionTime(promo?.startsAt ?? start)
    until.value = promotionTime(promo?.endsAt ?? start + 7 * 86400)
    for (const field of [from, until]) field.step = field.value.length > 16 ? '1' : '60'
    for (const field of [title, description, from, until]) field.setCustomValidity('')
    element('promo-archive-box').hidden = !promo
    picker?.abort()
    picker = new AbortController()
    const host = element('promo-photo')
    host.replaceChildren()
    setPhoto(promo?.photoId ?? null)
    photoPicker(host, photoId, {
      signal: picker.signal,
      label: 'Foto promo (opsional)',
      fallback: '/brand/original.svg',
      onChange(id) {
        setPhoto(id)
        feedback.hidden = true
        if (!blocked) review.hidden = true
        controls()
      },
    })
    baseline = snapshot()
    controls()
    preview()
    if (!initial) {
      renderList()
      if (message) feedback.focus()
      else title.focus()
    }
  }

  function problem(message: string, block = false, newer?: Promotion) {
    review.hidden = false
    blocked = block
    latest.hidden = !newer
    latest.replaceChildren()
    resolve.hidden = !block
    resolve.textContent = newer ? 'Muat versi terbaru' : 'Muat ulang daftar'
    resolve.onclick = () => {
      if (!newer) void refresh()
      else if (canLeave()) openEditor(newer)
    }
    if (newer) {
      latest.append(
        textNode('strong', newer.title),
        textNode('p', newer.description),
        textNode('p', promotionPhase(newer, now()) + ' · ' + period(newer)),
      )
      if (newer.photoId) {
        const photo = new Image(100, 100)
        photo.src = photoURL(newer.photoId)
        photo.alt = 'Foto promo versi tersimpan'
        latest.append(photo)
      } else latest.append(textNode('p', 'Tanpa foto'))
    }
    const alert = element('promo-problem')
    alert.textContent = message
    controls()
    alert.focus()
  }

  async function refresh() {
    if (loading || saving) return
    loading = true
    controls()
    count.textContent = 'Memuat daftar promo…'
    try {
      const response = await adminRequest<{ promotions: Promotion[] }>(endpoint, { signal })
      if (signal.aborted) return
      promos = response.promotions
      loaded = true
      renderList()
      const newer = promos.find((p) => p.id === editing?.id)
      if (editing && !newer) {
        problem('Promo tidak ada lagi di daftar. Pilih Batal untuk menutup formulir.', true)
      } else if (editing && newer && editing.version !== newer.version) {
        problem('Promo berubah. Bandingkan isianmu dengan versi tersimpan di bawah.', true, newer)
      } else if (blocked) {
        problem('Daftar sudah diperbarui. Periksa kembali sebelum menyimpan.')
      }
    } catch (error) {
      if (signal.aborted) return
      count.textContent = error instanceof AdminError ? error.message : 'Gagal memuat daftar promo.'
      if (blocked || !loaded)
        problem('Daftar belum bisa diperiksa. Coba lagi saat koneksi pulih.', true)
    } finally {
      loading = false
      if (!signal.aborted) controls()
    }
  }

  function invalid(field: HTMLInputElement | HTMLTextAreaElement, reason: string): undefined {
    field.setCustomValidity(reason)
    field.reportValidity()
  }

  function readForm(): PromotionInput | undefined {
    const startsAt = promotionEpoch(from.value)
    const endsAt = promotionEpoch(until.value)
    if (!title.value.trim()) return invalid(title, 'Isi judul promo.')
    if (!description.value.trim()) return invalid(description, 'Isi pesan untuk pelanggan.')
    if (startsAt === null) return invalid(from, 'Periksa tanggal dan jam mulai.')
    if (endsAt === null || endsAt <= startsAt)
      return invalid(until, 'Waktu akhir harus sesudah waktu mulai.')
    if (publish.checked && endsAt <= now())
      return invalid(until, 'Pilih waktu akhir yang akan datang atau simpan sebagai draf.')
    return {
      title: title.value.trim(),
      description: description.value.trim(),
      startsAt,
      endsAt,
      photoId,
      published: publish.checked,
    }
  }

  async function commit(input: PromotionInput | null) {
    if (!loaded || saving || loading || blocked || signal.aborted) return
    const original = editing
    if (!input && !original) return
    const method = !input ? 'DELETE' : original ? 'PATCH' : 'POST'
    const path = original ? endpoint + '/' + encodeURIComponent(original.id) : endpoint
    const body = original ? { ...input, version: original.version } : input
    saving = true
    feedback.hidden = review.hidden = true
    controls()
    try {
      const revision = await adminRequest<{ id: string; version: number }>(path, {
        method,
        body,
        signal,
      })
      if (signal.aborted) return
      promos = promos.filter((promo) => promo.id !== revision.id)
      saving = false
      if (!input) {
        openEditor(undefined, 'Promo diarsipkan.')
        return
      }
      const saved = { ...input, ...revision }
      promos.push(saved)
      promos.sort((a, b) => b.startsAt - a.startsAt || a.id.localeCompare(b.id))
      const state = promotionPhase(saved, now())
      const note =
        state === 'Draf'
          ? 'Draf disimpan.'
          : state === 'Terjadwal'
            ? 'Promo dijadwalkan.'
            : 'Promo disimpan.'
      openEditor(saved, note)
    } catch (error) {
      if (signal.aborted) return
      saving = false
      const status = error instanceof AdminError ? error.status : 0
      if (status === 409 || status === 404) {
        problem('Promo berubah atau sudah diarsipkan. Muat ulang daftar untuk membandingkan.', true)
      } else if (status === 0 || status >= 500) {
        problem(
          'Hasil belum diketahui. Muat ulang daftar dan periksa promo sebelum mencoba lagi.',
          true,
        )
      } else {
        problem(error instanceof AdminError ? error.message : 'Periksa isian promo.')
      }
    }
  }

  form.oninput = () => {
    for (const field of [title, description, from, until]) field.setCustomValidity('')
    feedback.hidden = true
    if (!blocked) review.hidden = true
    preview()
    controls()
  }
  form.onsubmit = (event) => {
    event.preventDefault()
    const input = readForm()
    if (!input) return
    if (
      !editing &&
      promos.some((p) => p.title === input.title && p.startsAt === input.startsAt) &&
      !window.confirm(
        'Promo dengan judul dan jam mulai yang sama sudah ada. Tetap buat promo baru?',
      )
    )
      return
    void commit(input)
  }
  archive.onclick = () => {
    if (
      editing &&
      window.confirm(
        'Arsipkan “' +
          editing.title +
          '”? Promo akan hilang dari daftar dan perubahan yang belum disimpan akan dibuang.',
      )
    )
      void commit(null)
  }
  element('promo-new').onclick = element('promo-cancel').onclick = () => {
    if (canLeave()) openEditor()
  }
  element('promo-reload').onclick = () => void refresh()
  signal.addEventListener(
    'abort',
    () => {
      window.clearTimeout(clock)
      picker?.abort()
    },
    { once: true },
  )
  openEditor(undefined, '', true)
  void refresh()
}
