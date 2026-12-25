import type { Variant } from '../../../modules/orders/domain/types'
import { element, money } from '../../shared/display'
import { sizeLabels } from '../product-form'

function optionLabel(variant: Variant) {
  const { productName, size, volumeMl, unitPriceIdr } = variant
  if (size === 'pending') return productName + ' · Ukuran dan harga menyusul'
  return `${productName} · ${sizeLabels[size]} ${volumeMl} ml · ${money(unitPriceIdr)}`
}

export function manualItems(signal: AbortSignal, changed: () => void) {
  const container = element('manual-items')
  const template = element<HTMLTemplateElement>('manual-row')
  const add = element<HTMLButtonElement>('manual-add')
  const rows = () => Array.from(container.querySelectorAll<HTMLElement>('.manual-line'))
  const select = (row: HTMLElement) => row.querySelector('select')!
  const quantity = (row: HTMLElement) => row.querySelector('input')!
  let variants: Variant[] = []
  let sequence = 0

  function description(field: HTMLSelectElement) {
    const detail = field.closest('.manual-line')!.querySelector('small')!
    detail.textContent = field.value ? field.selectedOptions[0]!.text : ''
    detail.hidden = !field.value
  }

  function options(field: HTMLSelectElement) {
    const previous = field.value
    const placeholder = new Option('Pilih minuman', '')
    field.replaceChildren(placeholder, ...variants.map((v) => new Option(optionLabel(v), v.id)))
    if (previous && variants.some((v) => v.id === previous)) {
      field.value = previous
    } else if (previous) {
      placeholder.text = 'Tidak tersedia · pilih ulang'
    }
    description(field)
  }

  function updateRows() {
    const current = rows()
    add.disabled = current.length >= 100
    current.forEach((row, index) => {
      const remove = row.querySelector('button')!
      remove.hidden = current.length === 1
      remove.setAttribute('aria-label', 'Hapus minuman ' + (index + 1))
      select(row).setAttribute('aria-label', 'Produk dan ukuran ' + (index + 1))
      quantity(row).setAttribute('aria-label', 'Jumlah cup ' + (index + 1))
    })
  }

  function append() {
    const row = template.content.firstElementChild!.cloneNode(true) as HTMLElement
    const suffix = ++sequence === 1 ? '' : '-' + sequence
    const field = select(row)
    field.id = 'manual-variant' + suffix
    quantity(row).id = 'manual-qty' + suffix
    row.querySelector('small')!.id = 'manual-description' + suffix
    field.setAttribute('aria-describedby', 'manual-description' + suffix)
    row.querySelector('button')!.id = 'manual-remove' + suffix
    options(field)
    container.append(row)
    updateRows()
    return field
  }

  append()
  container.addEventListener(
    'input',
    (event) => {
      if (event.target instanceof HTMLSelectElement) description(event.target)
    },
    { signal },
  )
  add.addEventListener(
    'click',
    () => {
      append().focus()
      changed()
    },
    { signal },
  )
  container.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof HTMLButtonElement)) return
      const row = event.target.closest<HTMLElement>('.manual-line')
      if (!row || container.childElementCount <= 1) return
      const next = row.nextElementSibling ?? row.previousElementSibling
      row.remove()
      updateRows()
      next?.querySelector('select')?.focus()
      changed()
    },
    { signal },
  )

  return {
    populate(menu: Variant[]) {
      variants = menu
      for (const row of rows()) options(select(row))
    },
    read() {
      return rows().map((row) => ({
        variantId: select(row).value,
        qty: quantity(row).valueAsNumber,
      }))
    },
  }
}
