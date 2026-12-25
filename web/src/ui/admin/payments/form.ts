import type { OrderDetail, PaymentEntry } from '../../../contracts/order-view'
import type { PaymentInput, PaymentType } from '../../../modules/payments/domain/ledger'
import { MutationError } from '../../../shared/errors'
import { element } from '../../shared/display'
import { AdminError, adminRequest, protectDraft } from '../api'
import { serverNow } from '../session'
import { ledgerUrl } from './actions'
import { configureForm, renderPreview } from './form-display'
import { PaymentFieldError, paymentInput } from './form-values'

type PaymentResult = Pick<PaymentEntry, 'id' | 'orderId' | 'version' | 'type' | 'amountIdr'>
type State = 'editing' | 'sending' | 'uncertain' | 'conflict'

export function startPaymentForm(
  order: OrderDetail,
  type: PaymentType,
  target: PaymentEntry | null,
  signal: AbortSignal,
  done: (message: string) => void,
  back: () => void,
) {
  if (signal.aborted) return () => false
  const form = element<HTMLFormElement>('pay-form')
  const fields = element<HTMLFieldSetElement>('pay-fields')
  const save = element<HTMLButtonElement>('pay-save')
  const check = element<HTMLAnchorElement>('pay-check')
  check.href = ledgerUrl(order.id)
  const retry = element<HTMLButtonElement>('pay-retry')
  const reload = element<HTMLButtonElement>('pay-reload')
  const cancel = element<HTMLButtonElement>('pay-cancel')
  const error = element('pay-error')
  const inputs = configureForm(order, type, target, serverNow())
  const saveLabel = save.textContent
  let state: State = 'editing'
  let invalid: HTMLElement | undefined
  let changed = false
  let pending: Readonly<PaymentInput> | undefined
  const dirty = () => changed || !!pending
  protectDraft(dirty, signal)

  function clearError() {
    invalid?.removeAttribute('aria-errormessage')
    invalid?.removeAttribute('aria-invalid')
    invalid = undefined
    error.hidden = true
    save.before(error)
  }
  function report(message: string, field?: HTMLElement) {
    invalid = field
    field?.setAttribute('aria-invalid', 'true')
    field?.setAttribute('aria-errormessage', error.id)
    field?.closest('label')?.after(error)
    error.textContent = message
    error.hidden = false
    if (field) field.focus()
    else error.focus()
  }
  function controls(next: State) {
    state = next
    clearError()
    const sending = state === 'sending'
    fields.disabled = save.disabled = state !== 'editing'
    save.textContent = sending ? 'Menyimpan…' : saveLabel
    save.hidden = cancel.hidden = state === 'uncertain' || state === 'conflict'
    cancel.disabled = sending
    check.hidden = retry.hidden = state !== 'uncertain'
    reload.hidden = !save.hidden
    form.setAttribute('aria-busy', String(sending))
  }

  // Jangan buat kunci atau isi baru selama hasil transaksi pertama belum pasti.
  const key = crypto.randomUUID()
  async function send(body: Readonly<PaymentInput>) {
    const replay = !!pending
    pending = body
    controls('sending')
    try {
      const result = await adminRequest<PaymentResult>(
        '/api/orders/' + encodeURIComponent(order.id) + '/payments',
        {
          method: 'POST',
          idempotencyKey: key,
          body,
          signal,
        },
      )
      if (
        typeof result.id !== 'string' ||
        !result.id ||
        result.orderId !== order.id ||
        result.version !== body.version + 1 ||
        result.type !== type ||
        result.amountIdr !== body.amountIdr
      )
        throw new AdminError(0, '')
    } catch (cause) {
      if (signal.aborted) return
      if (cause instanceof AdminError && (cause.status === 409 || cause.status === 404)) {
        controls('conflict')
        report(cause.message)
      } else if (
        !(cause instanceof AdminError) ||
        !cause.status ||
        cause.status === 408 ||
        cause.status >= 500 ||
        replay
      ) {
        controls('uncertain')
        report(
          'Hasil penyimpanan belum diketahui. Periksa riwayat di tab baru. Jika transaksi belum tercatat, coba lagi di sini.',
        )
      } else {
        pending = undefined
        controls('editing')
        inputs.verified.checked = false
        report(cause.message)
      }
      return
    }
    if (signal.aborted) return
    pending = undefined
    changed = false
    done('Transaksi ' + order.reference + ' sudah tercatat.')
  }

  controls('editing')
  renderPreview(order, type, target, inputs.amount.value)
  form.addEventListener(
    'input',
    (event) => {
      if (state !== 'editing') return
      clearError()
      changed = true
      if (event.target !== inputs.verified) inputs.verified.checked = false
      if (event.target === inputs.amount) renderPreview(order, type, target, inputs.amount.value)
    },
    { signal },
  )
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (state !== 'editing') return
      clearError()
      try {
        const input = paymentInput(
          order,
          type,
          target,
          {
            amount: inputs.amount.value,
            reference: inputs.reference.value,
            reason: inputs.reason.value,
            time: inputs.time.value,
            verified: inputs.verified.checked,
          },
          serverNow(),
        )
        void send(Object.freeze(input))
      } catch (cause) {
        if (cause instanceof PaymentFieldError) report(cause.message, inputs[cause.field])
        else if (cause instanceof MutationError) report(cause.message)
        else throw cause
      }
    },
    { signal },
  )
  cancel.addEventListener('click', back, { signal })
  reload.addEventListener('click', back, { signal })
  retry.addEventListener(
    'click',
    () => {
      if (state === 'uncertain' && pending) void send(pending)
    },
    { signal },
  )
  return dirty
}
