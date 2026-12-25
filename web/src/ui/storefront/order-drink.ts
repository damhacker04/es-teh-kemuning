import type { Variant } from '../../modules/orders/domain/types'
import { element, money, textNode } from '../shared/display'
import { groupFlavors, illustration, photoURL, sizeName } from './catalog'
import { flavorDescription } from './flavor-description'
import { replacePicture, selectionFeedback } from './order-motion'

const button = (id: string) => element<HTMLButtonElement>(id)

export function describe(item: Variant) {
  return [item.productName, sizeName(item), money(item.unitPriceIdr)].join(' · ')
}

export function cup(slug: string, name: string, photoId?: string, preview = false) {
  const picture = document.createElement('span')
  picture.className = 'order-cup'
  const image = new Image(270, 351)
  if (preview) {
    image.id = 'cup'
    image.fetchPriority = 'high'
  }
  picture.append(image)
  const fallback = () => {
    image.onerror = null
    image.alt = preview ? 'Ilustrasi ' + name : ''
    image.src = illustration(slug)
    picture.classList.remove('photo')
    if (!preview) return
    picture.append(textNode('b', 'es teh'))
    if (slug === 'original-kampul' || slug === 'hijau-kampul') {
      const lemon = new Image(70, 70)
      lemon.alt = ''
      lemon.src = '/brand/lemon.svg'
      lemon.className = 'lemon'
      picture.append(lemon)
    }
  }
  if (photoId && preview) {
    // Tetap tampilkan ilustrasi saat foto asli lambat atau gagal dimuat.
    fallback()
    const photo = new Image(270, 351)
    photo.alt = name
    photo.fetchPriority = 'high'
    photo.onload = () => {
      if (!picture.isConnected || picture.hasAttribute('data-exiting')) return
      photo.id = 'cup'
      picture.classList.add('photo')
      picture.replaceChildren(photo)
    }
    photo.src = photoURL(photoId)
  } else if (photoId) {
    picture.classList.add('photo')
    image.alt = preview ? name : ''
    image.onerror = fallback
    image.src = photoURL(photoId)
  } else fallback()
  return picture
}

export function stepper(
  field: HTMLInputElement,
  minus: HTMLButtonElement,
  plus: HTMLButtonElement,
  change: () => void,
) {
  function sync() {
    const valid = field.validity.valid
    field.setAttribute('aria-invalid', String(!valid))
    minus.disabled = field.disabled || !valid || field.valueAsNumber <= 1
    plus.disabled = field.disabled || !valid || field.valueAsNumber >= 9999
  }
  field.oninput = () => {
    sync()
    change()
  }
  function step(delta: number) {
    field.valueAsNumber += delta
    field.dispatchEvent(new Event('input', { bubbles: true }))
    if ((delta < 0 ? minus : plus).disabled) field.focus({ preventScroll: true })
  }
  minus.onclick = () => step(-1)
  plus.onclick = () => step(1)
  sync()
}

function option(label: string, action: () => void) {
  const choice = document.createElement('button')
  choice.type = 'button'
  choice.textContent = label
  choice.onclick = action
  return choice
}

export function drinkPicker(add: (variant: Variant, qty: number) => string) {
  const flavor = element<HTMLSelectElement>('flavor')
  const variant = element<HTMLSelectElement>('variant')
  const qty = element<HTMLInputElement>('qty')
  const feedback = element('feedback')
  const drink = element('drink')
  const sizes = element('size-options')
  const options = element('flavor-options')
  let groups = groupFlavors([])
  let preferred: Variant['size'] = 'medium'
  function current() {
    return groups.get(flavor.value)?.variants.find((item) => item.id === variant.value)
  }

  function price() {
    const item = current()
    button('add-drink').disabled = !item || !qty.validity.valid
    element('add-price').textContent =
      !item || !qty.validity.valid
        ? ''
        : item.unitPriceIdr === null
          ? ' · Harga dikonfirmasi'
          : ' · ' + money(item.unitPriceIdr * qty.valueAsNumber)
    feedback.textContent = qty.validity.valid ? '' : 'Isi jumlah bulat antara 1 dan 9.999 cup.'
  }

  stepper(qty, button('qty-minus'), button('qty-plus'), price)

  function showSize() {
    const selected = current()
    for (const choice of sizes.querySelectorAll('button')) {
      choice.setAttribute('aria-pressed', String(choice.dataset.size === selected?.size))
    }
    if (selected && selected.size !== 'pending') preferred = selected.size
    price()
  }
  variant.onchange = showSize

  function showFlavor(previous?: string, moving = false) {
    const product = groups.get(flavor.value)
    const choices = product?.variants ?? []
    const selected =
      choices.find((item) => item.id === previous) ??
      choices.find((item) => item.size === preferred) ??
      choices.find((item) => item.size === 'medium') ??
      choices[0]
    for (const choice of options.querySelectorAll('button')) {
      choice.setAttribute('aria-pressed', String(choice.dataset.slug === flavor.value))
    }
    element('product-title').textContent = product?.productName ?? 'Pilih rasa lain'
    element('product-description').textContent = flavorDescription(flavor.value)
    element('preview').dataset.slug = flavor.value
    replacePicture(product && cup(product.slug, product.productName, product.photoId, true), moving)
    variant.replaceChildren()
    sizes.replaceChildren()
    variant.disabled = !selected || selected.size === 'pending'
    variant.hidden = variant.disabled
    element('size-label').textContent = variant.disabled ? 'Ukuran dan harga' : 'Ukuran'
    for (const item of choices) {
      variant.add(new Option(sizeName(item) + ' · ' + money(item.unitPriceIdr), item.id))
      if (item.size === 'pending') {
        const warning = textNode(
          'p',
          'Menunggu konfirmasi. Tambahkan jumlah cup yang diinginkan. Om Agus akan memastikan ukuran dan harga.',
        )
        warning.className = 'notice'
        sizes.append(warning)
        continue
      }
      const size = option('', () => {
        if (variant.value === item.id) return
        variant.value = item.id
        showSize()
        selectionFeedback(size)
      })
      size.dataset.size = item.size
      size.append(
        textNode('strong', item.size.charAt(0).toUpperCase() + item.size.slice(1)),
        textNode('span', item.volumeMl + ' ml'),
        textNode('span', money(item.unitPriceIdr)),
      )
      sizes.append(size)
    }
    if (selected) variant.value = selected.id
    showSize()
    if (!selected)
      feedback.textContent = 'Rasa yang dipilih sudah tidak tersedia. Silakan pilih rasa lain.'
  }
  function choose() {
    showFlavor(undefined, true)
    const url = new URL(location.href)
    url.searchParams.set('rasa', flavor.value)
    url.hash = ''
    history.replaceState(history.state, '', url)
  }
  flavor.onchange = choose
  drink.onsubmit = (event) => {
    event.preventDefault()
    const selected = current()
    if (!selected || !qty.validity.valid) return
    feedback.textContent = add(selected, qty.valueAsNumber)
  }

  return (variants: Variant[], slug: string | null) => {
    const previous = variant.value
    groups = groupFlavors(variants)
    flavor.replaceChildren()
    options.replaceChildren()
    element('flavor-count').textContent = groups.size + ' varian teh'
    for (const item of groups.values()) {
      const label = item.productName.replace(/^Es Teh /i, '').trim() || item.productName
      flavor.add(new Option(label, item.slug))
      const choice = option(label, () => {
        if (item.slug === flavor.value) return
        flavor.value = item.slug
        choose()
        selectionFeedback(choice)
      })
      choice.dataset.slug = item.slug
      options.append(choice)
    }
    if (slug !== null && !groups.has(slug)) {
      const prompt = new Option('Pilih rasa lain', '', true, true)
      prompt.disabled = true
      flavor.prepend(prompt)
    }
    if (slug !== null) flavor.value = groups.has(slug) ? slug : ''
    showFlavor(previous)
  }
}
