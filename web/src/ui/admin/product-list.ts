import { element, textNode } from '../shared/display'
import {
  hasActivePrices,
  type Product,
  type ProductInput,
} from '../../modules/catalog/domain/product'
import {
  cupArt,
  priceRange,
  productStatus,
  sizes,
  sizeLabels,
  variantSummary,
} from './product-form'

function productLine(product: Product) {
  const row = document.createElement('a')
  row.href = '/produk?ubah=' + encodeURIComponent(product.id)
  row.className = 'catalog-line product-line'
  row.setAttribute('aria-label', 'Ubah ' + product.name)
  const identity = document.createElement('span')
  identity.className = 'product-identity'
  const image = new Image(42, 48)
  image.loading = 'lazy'
  image.alt = ''
  image.src = product.photoId
    ? '/api/media/' + encodeURIComponent(product.photoId)
    : cupArt(product.slug)
  if (product.photoId) {
    image.className = 'product-image'
    image.onerror = () => {
      image.onerror = null
      image.src = cupArt(product.slug)
    }
  }
  const labels = document.createElement('span')
  labels.append(textNode('strong', product.name), textNode('small', priceRange(product)))
  identity.append(image, labels)
  const choices = sizes
    .filter((s) => product.variants.some((v) => v.size === s))
    .map((s) => sizeLabels[s])
  const badge = textNode('span', productStatus(product))
  row.setAttribute(
    'aria-description',
    [choices.join(', '), priceRange(product), productStatus(product)].filter(Boolean).join('. '),
  )
  badge.className = 'product-badge'
  badge.dataset.state = !product.published
    ? 'draft'
    : hasActivePrices(product)
      ? 'active'
      : 'waiting'
  const edit = textNode('span', 'Ubah')
  edit.className = 'edit-product'
  row.append(
    identity,
    textNode('span', choices.join(', ') || 'Belum ditetapkan'),
    textNode('strong', priceRange(product)),
    badge,
    edit,
  )
  return row
}

export function showProducts(products: Product[]) {
  const live = products.filter((p) => p.published)
  const priced = live.filter(hasActivePrices).length
  const drafts = products.length - live.length
  element('product-summary').textContent = [
    products.length + ' rasa',
    priced + ' harga lengkap',
    live.length - priced + ' menunggu konfirmasi',
    ...(drafts ? [drafts + ' draf'] : []),
  ].join(' · ')
  element('product-rows').replaceChildren(...products.map(productLine))
  element('catalog-empty').hidden = products.length > 0
  element('product-add').hidden = false
  element('catalog').hidden = false
}

// Perbandingan diambil dari formulir dan data terbaru tanpa menulis ke editor.
export function compareProducts(
  host: HTMLElement,
  original: ProductInput,
  next: ProductInput,
  conflict = false,
) {
  const table = document.createElement('table')
  table.className = 'price-comparison'
  function line(header: string, before: string, after: string, heading = false) {
    if (!heading && before === after) return
    const tr = table.insertRow()
    const label = textNode('th', header)
    label.setAttribute('scope', heading ? 'col' : 'row')
    tr.append(
      label,
      textNode(heading ? 'th' : 'td', before),
      textNode(heading ? 'th' : 'td', after),
    )
  }
  line(
    'Bagian',
    conflict ? 'Di server' : 'Sebelumnya',
    conflict ? 'Isian Anda' : 'Sesudahnya',
    true,
  )
  line('Nama', original.name, next.name)
  line('Urutan', String(original.displayOrder), String(next.displayOrder))
  line('Menu', original.published ? 'Tersedia' : 'Draf', next.published ? 'Tersedia' : 'Draf')
  line(
    'Harga',
    hasActivePrices(original) ? 'Aktif' : 'Belum aktif',
    hasActivePrices(next) ? 'Aktif' : 'Belum aktif',
  )
  for (const size of sizes)
    line(sizeLabels[size], variantSummary(original, size), variantSummary(next, size))
  if (original.photoId !== next.photoId)
    line(
      'Foto',
      original.photoId ? 'Terpasang' : 'Tanpa foto',
      next.photoId ? 'Foto baru' : 'Dilepas',
    )
  host.replaceChildren()
  if (table.rows.length > 1) host.append(table)
}
