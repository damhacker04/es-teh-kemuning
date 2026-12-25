import type { ExpenseEntry, ExpensePage } from '../../../contracts/expenses'
import { expenseCategories } from '../../../modules/expenses/domain/expense'
import { element, money, textNode } from '../../shared/display'
import { adminRequest } from '../api'
import { button, node, problem, timestamp } from '../orders/presentation'
import { pager } from '../payments/display'
import { expenseEditor } from './expense-form'

function expenseRow(entry: ExpenseEntry, open: (entry: ExpenseEntry) => void) {
  const row = node('li', 'expense-row')
  row.dataset.expenseId = entry.id
  const detail = node('div', 'expense-detail')
  detail.append(
    textNode('strong', expenseCategories[entry.category]),
    textNode('small', timestamp(entry.spentAt)),
    textNode('p', entry.note),
  )
  const value = node('strong', 'expense-value', money(entry.amountIdr))
  row.append(detail, value)
  if (entry.voidedAt !== null) {
    row.classList.add('expense-voided')
    row.append(node('strong', 'expense-badge', 'Dibatalkan'))
    detail.append(
      textNode('small', 'Dibatalkan ' + timestamp(entry.voidedAt) + ' · ' + entry.voidReason),
    )
  } else {
    const action = button('Batalkan catatan', 'expense-void-' + entry.id, () => open(entry), true)
    action.dataset.action = 'void'
    action.setAttribute('aria-controls', 'expense-form')
    detail.id = 'expense-entry-' + entry.id
    action.setAttribute('aria-describedby', detail.id)
    row.append(action)
  }
  return row
}

export function startExpenses(
  session: AbortSignal,
  saved: (spentAt: number) => void,
  reconcile: () => void,
) {
  const list = element('expense-list')
  const title = element('expense-title')
  let period = ''
  let page = 1
  let request: AbortController | undefined
  const editor = expenseEditor(
    session,
    (spentAt) => {
      page = 1
      saved(spentAt)
    },
    () => {
      void read(page)
      reconcile()
    },
  )

  function go(next: number) {
    title.focus()
    void read(next)
  }
  async function read(next: number) {
    request?.abort()
    request = new AbortController()
    const signal = AbortSignal.any([session, request.signal])
    page = next
    const query = new URLSearchParams({ period, page: String(page), limit: '10' })
    list.setAttribute('aria-busy', 'true')
    list.replaceChildren(textNode('p', 'Memuat pengeluaran…'))
    try {
      const data = await adminRequest<ExpensePage>('/api/expenses?' + query, { signal })
      if (signal.aborted) return
      if (page > 1 && !data.rows.length) return void read(1)
      if (!data.total) {
        list.replaceChildren(textNode('p', 'Belum ada pengeluaran pada periode ini.'))
        return
      }
      const rows = document.createElement('ol')
      rows.append(...data.rows.map((row) => expenseRow(row, editor.open)))
      list.replaceChildren(rows)
      pager(list, 'expense', data, go)
    } catch (error) {
      if (signal.aborted) return
      const message = node('p', 'error', problem(error))
      message.setAttribute('role', 'alert')
      list.replaceChildren(
        message,
        button('Coba lagi', 'expense-reload', () => go(next), true),
      )
    } finally {
      if (!signal.aborted) list.removeAttribute('aria-busy')
    }
  }

  return {
    open: () => editor.open(),
    editing: () => !element('expense-form').hidden,
    load(value: string) {
      if (session.aborted) return
      if (value !== period) {
        element('expense-success').hidden = true
        page = 1
        period = value
      }
      void read(page)
    },
  }
}
