import type { ExpenseEntry, ExpenseInput } from '../../../contracts/expenses'
import { expenseCategories } from '../../../modules/expenses/domain/expense'
import { element, money } from '../../shared/display'
import { AdminError, adminRequest, protectDraft } from '../api'
import { timestamp } from '../orders/presentation'
import { serverNow } from '../session'
import { wibInput } from '../wib-time'
import { expenseAmount, ExpenseFieldError, expenseInput, expenseText } from './expense-values'

type Submission = {
  path: string
  key: string
  body: ExpenseInput | { reason: string }
}
type State = 'editing' | 'sending' | 'uncertain' | 'conflict'

export function expenseEditor(
  session: AbortSignal,
  saved: (spentAt: number) => void,
  refresh: () => void,
) {
  const form = element<HTMLFormElement>('expense-form')
  const fields = element<HTMLFieldSetElement>('expense-fields')
  const create = element<HTMLButtonElement>('expense-open')
  const title = element('expense-action')
  const preview = element('expense-preview')
  const success = element('expense-success')
  const error = element('expense-error')
  const save = element<HTMLButtonElement>('expense-save')
  const retry = element<HTMLButtonElement>('expense-retry')
  const cancel = element<HTMLButtonElement>('expense-cancel')
  const input = {
    category: element<HTMLSelectElement>('expense-category'),
    amount: element<HTMLInputElement>('expense-amount'),
    time: element<HTMLInputElement>('expense-time'),
    note: element<HTMLInputElement>('expense-note'),
    reason: element<HTMLTextAreaElement>('expense-reason'),
  }

  let target: ExpenseEntry | null = null
  let changed = false
  let invalid: HTMLElement | undefined
  let pending: Submission | undefined
  let state: State = 'editing'
  const dirty = () => changed || !!pending
  protectDraft(dirty, session)

  function clearError() {
    invalid?.removeAttribute('aria-invalid')
    invalid?.removeAttribute('aria-errormessage')
    invalid = undefined
    error.hidden = true
    element('expense-hint').after(error)
  }

  function report(message: string, field?: HTMLElement) {
    error.textContent = message
    error.hidden = false
    if (field) {
      invalid = field
      field.setAttribute('aria-invalid', 'true')
      field.setAttribute('aria-errormessage', error.id)
      field.closest('label')?.append(error)
      field.focus()
    } else error.focus()
  }

  function controls(next: State) {
    clearError()
    state = next
    fields.disabled = save.disabled = next !== 'editing'
    cancel.disabled = next === 'sending'
    save.hidden = next === 'uncertain' || next === 'conflict'
    save.textContent =
      next === 'sending' ? 'Menyimpan…' : target ? 'Ya, batalkan catatan' : 'Simpan pengeluaran'
    retry.hidden = next !== 'uncertain'
    form.setAttribute('aria-busy', String(next === 'sending'))
  }

  function close() {
    clearError()
    pending = undefined
    target = null
    changed = false
    form.reset()
    form.hidden = true
    fields.disabled = true
    create.hidden = false
    create.setAttribute('aria-expanded', 'false')
  }

  function open(entry: ExpenseEntry | null = null) {
    if (session.aborted) return
    if (!form.hidden) {
      title.focus()
      return
    }
    target = entry
    success.hidden = true
    form.hidden = false
    create.hidden = true
    create.setAttribute('aria-expanded', 'true')
    title.textContent = entry ? 'Batalkan catatan ini?' : 'Catat pengeluaran'
    element('expense-create').hidden = !!entry
    element('expense-void').hidden = !entry
    preview.textContent = ''
    if (entry) {
      element('expense-source').textContent =
        expenseCategories[entry.category] + ' · ' + money(entry.amountIdr)
      element('expense-detail').textContent = timestamp(entry.spentAt) + ' · ' + entry.note
    } else {
      input.time.value = wibInput(serverNow())
    }
    controls('editing')
    title.focus()
    title.scrollIntoView({ block: 'start' })
  }

  async function send(request: Submission) {
    const replay = !!pending
    pending = request
    controls('sending')
    const { body, key, path } = request
    let entry: ExpenseEntry
    try {
      entry = await adminRequest<ExpenseEntry>(path, {
        method: 'POST',
        idempotencyKey: key,
        body,
        signal: session,
      })
      if (
        !entry.id ||
        ('reason' in body
          ? entry.id !== target?.id || !entry.voidedAt || entry.voidReason !== body.reason
          : entry.category !== body.category ||
            entry.amountIdr !== body.amountIdr ||
            entry.spentAt !== body.spentAt ||
            entry.note !== body.note)
      )
        throw new AdminError(0, '')
    } catch (cause) {
      if (session.aborted) return
      if (cause instanceof AdminError && (cause.status === 409 || cause.status === 404)) {
        controls('conflict')
        report(cause.message + ' Periksa kembali riwayat pengeluaran.')
        refresh()
      } else if (
        replay ||
        !(cause instanceof AdminError) ||
        !cause.status ||
        cause.status === 408 ||
        cause.status >= 500
      ) {
        controls('uncertain')
        report(
          'Hasil penyimpanan belum diketahui. Periksa riwayat pengeluaran dan coba lagi dengan data yang sama bila perlu.',
        )
        refresh()
      } else {
        pending = undefined
        controls('editing')
        report(cause.message)
      }
      return
    }
    if (session.aborted) return
    close()
    saved(entry.spentAt)
    const status =
      'reason' in body
        ? 'Catatan dibatalkan.'
        : entry.voidedAt
          ? 'Pengeluaran sudah tercatat dan dibatalkan. Periksa riwayat.'
          : 'Pengeluaran tercatat.'
    success.textContent = [
      expenseCategories[entry.category],
      money(entry.amountIdr),
      timestamp(entry.spentAt),
      status,
    ].join(' · ')
    success.hidden = false
    success.focus()
  }

  create.onclick = () => open()
  form.oninput = () => {
    if (state !== 'editing') return
    clearError()
    changed = true
    if (!target) {
      const amount = expenseAmount(input.amount.value)
      preview.textContent = amount ? 'Kas keluar ' + money(amount) : ''
    }
  }
  form.onsubmit = (event) => {
    event.preventDefault()
    if (state !== 'editing' || form.hidden) return
    clearError()
    try {
      const body = target
        ? { reason: expenseText(input.reason.value, 'reason') }
        : expenseInput(
            {
              category: input.category.value,
              amount: input.amount.value,
              time: input.time.value,
              note: input.note.value,
            },
            serverNow(),
          )
      // Simpan kunci dan isi yang sama sampai hasil pencatatan diketahui.
      void send({
        key: crypto.randomUUID(),
        path: target ? '/api/expenses/' + encodeURIComponent(target.id) + '/void' : '/api/expenses',
        body: Object.freeze(body),
      })
    } catch (cause) {
      if (cause instanceof ExpenseFieldError) report(cause.message, input[cause.field])
      else throw cause
    }
  }
  retry.onclick = () => {
    if (state === 'uncertain' && pending) void send(pending)
  }
  cancel.onclick = () => {
    if (state === 'sending') return
    if (
      dirty() &&
      !window.confirm('Tinggalkan isian ini? Periksa riwayat jika hasil simpan belum pasti.')
    )
      return
    close()
    create.focus()
  }
  return { open }
}
