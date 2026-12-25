import type { Policies, Settings } from '../../contracts/management'
import { element, textNode } from '../shared/display'
import { preview, profileKeys, ruleFields, type Content, type Line } from './content-fields'

const input = (id: string) => element<HTMLInputElement>(id)
const field = (id: string) => input(id).value.trim()
type Faq = Policies['faq'][number]

export function showLines(id: string, lines: Line[]) {
  element(id).replaceChildren(
    ...lines.map(([title, value]) => {
      const line = document.createElement('div')
      line.append(textNode('dt', title), textNode('dd', value))
      return line
    }),
  )
}

function faqRows() {
  return Array.from(element('faq-list').querySelectorAll<HTMLElement>('.faq-row'))
}
function renumber() {
  const rows = faqRows()
  rows.forEach((row, i) => {
    row.querySelector('strong')!.textContent = 'Pertanyaan ' + (i + 1)
    row.querySelector('button')!.setAttribute('aria-label', 'Hapus pertanyaan ' + (i + 1))
  })
  element<HTMLButtonElement>('add-faq').disabled = rows.length >= 30
}

function faqControls(row: HTMLElement) {
  return {
    question: row.querySelector<HTMLInputElement>('[name=question]')!,
    answer: row.querySelector<HTMLTextAreaElement>('[name=answer]')!,
    pending: row.querySelector<HTMLInputElement>('[name=pending]')!,
  }
}

function appendFaq(item?: Faq) {
  const slot = element<HTMLTemplateElement>('faq-template').content.cloneNode(
    true,
  ) as DocumentFragment
  const row = slot.querySelector<HTMLElement>('.faq-row')!
  const controls = faqControls(row)
  if (item) {
    controls.question.value = item.question
    controls.answer.value = item.answer
    controls.pending.checked = item.pending
  }
  element('faq-list').append(slot)
  return controls.question
}

export function editFaq(onEdit: () => void, signal: AbortSignal) {
  const add = element<HTMLButtonElement>('add-faq')
  add.addEventListener(
    'click',
    () => {
      if (faqRows().length >= 30) return
      const focus = appendFaq()
      renumber()
      focus.focus()
      onEdit()
    },
    { signal },
  )
  element('faq-list').addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return
      const row = event.target.closest('[data-remove]')?.closest<HTMLElement>('.faq-row')
      if (!row) return
      const { question, answer } = faqControls(row)
      if ((question.value || answer.value) && !confirm('Hapus pertanyaan ini dari draf?')) return
      row.remove()
      renumber()
      add.focus()
      onEdit()
    },
    { signal },
  )
}

export function fillContent(value: Content) {
  if ('name' in value) {
    for (const key of profileKeys) input(key).value = value[key] ?? ''
    input('confirmWhatsappNumber').value = ''
    input('clear-whatsapp').checked = false
  } else {
    for (const { key } of ruleFields) input(key).value = value.policies[key]?.toString() ?? ''
    element('faq-list').replaceChildren()
    value.faq.forEach(appendFaq)
    renumber()
  }
}

function profile(value: Settings): Settings {
  const next = {
    version: value.version,
    name: field('name'),
    location: field('location') || null,
    opensAt: field('opensAt'),
    closesAt: field('closesAt'),
    orderCutoff: field('orderCutoff'),
    whatsappNumber: field('whatsappNumber') || null,
  }
  const changed = next.whatsappNumber !== value.whatsappNumber
  const repeat = changed && !!next.whatsappNumber
  const remove = changed && !next.whatsappNumber
  const confirmNumber = input('confirmWhatsappNumber')
  const clear = input('clear-whatsapp')
  element('contact-change').hidden = !changed
  element('confirm-number').hidden = !repeat
  element('remove-number').hidden = !remove
  confirmNumber.disabled = !repeat
  clear.disabled = !remove
  if (!repeat) confirmNumber.value = ''
  if (!remove) clear.checked = false
  clear.required = remove
  confirmNumber.required = repeat
  confirmNumber.setCustomValidity(
    repeat && confirmNumber.value !== next.whatsappNumber
      ? 'Nomor konfirmasi harus sama dengan nomor baru.'
      : '',
  )
  input('closesAt').setCustomValidity(
    next.opensAt >= next.closesAt ? 'Jam tutup harus setelah jam buka.' : '',
  )
  return next
}

function policies(value: Policies): Policies {
  const next = { ...value.policies }
  for (const { key } of ruleFields) {
    if (key === 'leadDays51To200' && !field(key)) next[key] = null
    else next[key] = Number(field(key))
  }
  const faq = faqRows().map((row) => {
    const { question, answer, pending } = faqControls(row)
    return {
      question: question.value.trim(),
      answer: answer.value.trim(),
      pending: pending.checked,
    }
  })
  return { version: value.version, policies: next, faq }
}

export function readContent(saved: Content) {
  const draft = 'name' in saved ? profile(saved) : policies(saved)
  for (const control of element('content-inputs').querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement
  >('input:not([type]),textarea')) {
    control.setCustomValidity(
      control.value && !control.value.trim()
        ? 'Isi dengan teks atau kosongkan kolom opsional.'
        : '',
    )
  }
  const { title, lines } = preview(draft)
  element('preview-title').textContent = title
  showLines('preview-lines', lines)
  return draft
}
