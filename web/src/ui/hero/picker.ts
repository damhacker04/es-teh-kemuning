import { catalog, groupFlavors, photoURL } from '../storefront/catalog'
import { element, money, textNode } from '../shared/display'
import { createStage } from './stage'
import { directionTo } from './turn'
import { animateStory } from './story-motion'

function unavailable(title: string, message: string) {
  element('flavorName').textContent = title
  element('price').textContent = message
  element('order').hidden = true
  element('reload-menu').hidden = false
}

async function picker() {
  const { name, variants, promotions, policies } = await catalog()
  element('minimum').textContent =
    'Acara dan antar minimal ' + policies.minimumMedium + ' cup Medium. Baca ketentuan ↗'
  const offers = element('promotions')
  for (const promo of promotions) {
    const panel = document.createElement('article')
    panel.className = 'panel stack'
    if (promo.photoId) {
      const img = new Image()
      img.alt = promo.title
      img.loading = 'lazy'
      img.onerror = () => img.remove()
      img.src = photoURL(promo.photoId)
      panel.append(img)
    }
    panel.append(textNode('h2', promo.title), textNode('p', promo.description))
    offers.append(panel)
  }
  offers.hidden = !promotions.length
  if (!variants.length) {
    unavailable(
      'Menu belum tersedia',
      'Belum ada minuman yang bisa dipesan. Silakan cek lagi nanti.',
    )
    return
  }
  const flavors = Array.from(groupFlavors(variants).values())
  const art = element('art')
  const order = element<HTMLAnchorElement>('order')
  const prev = element<HTMLButtonElement>('prev')
  const next = element<HTMLButtonElement>('next')
  const dots = element('dots')
  const hero = element('hero')
  const saveData =
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
  const stage = createStage(name, art, saveData)
  if (!saveData) animateStory()
  element('flavor-count').textContent = flavors.length + ' rasa'
  element('flavor-number').textContent = String(flavors.length)
  let index = 0
  function choose(i: number, direction?: number) {
    const before = index
    const first = !art.dataset.flavor
    index = (i + flavors.length) % flavors.length
    if (!first && index === before) return
    const flavor = flavors[index]
    if (!flavor) return
    const { slug, productName } = flavor
    stage.select(flavor, direction ?? directionTo(before, index, flavors.length))
    element('flavorName').textContent = productName
    const prices = flavor.variants.flatMap((v) => (v.unitPriceIdr === null ? [] : [v.unitPriceIdr]))
    element('price').textContent = prices.length
      ? 'Mulai ' + money(Math.min(...prices))
      : 'Harga menunggu konfirmasi'
    order.href = '/pesan?rasa=' + encodeURIComponent(slug)
    order.hidden = false
    for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-order]'))
      link.href = order.href
    Array.from(dots.children).forEach((dot, j) => {
      dot.setAttribute('aria-pressed', String(index === j))
      if (index === j && dots.scrollWidth > dots.clientWidth) {
        const rect = dot.getBoundingClientRect()
        dots.scrollLeft +=
          rect.left + rect.width / 2 - (dots.getBoundingClientRect().left + dots.clientWidth / 2)
      }
    })
  }

  flavors.forEach((v, i) => {
    const dot = document.createElement('button')
    dot.type = 'button'
    dot.setAttribute('aria-label', v.productName)
    dot.title = v.productName
    dot.onclick = () => choose(i)
    dots.appendChild(dot)
  })
  prev.disabled = next.disabled = flavors.length < 2
  prev.onclick = () => choose(index - 1, -1)
  next.onclick = () => choose(index + 1, 1)
  document.addEventListener('keydown', (event) => {
    if (!stage.visible() || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.target !== document.body && !hero.contains(event.target as Node)) return
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const step = event.key === 'ArrowRight' ? 1 : -1
    choose(index + step, step)
  })
  let start: PointerEvent | undefined
  art.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    start = e
    art.setPointerCapture(e.pointerId)
  }
  art.onpointerup = (e) => {
    if (!start || start.pointerId !== e.pointerId) return
    const dx = e.clientX - start.clientX,
      dy = e.clientY - start.clientY
    start = undefined
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      const step = dx < 0 ? 1 : -1
      choose(index + step, step)
    }
  }
  art.onpointercancel = art.onlostpointercapture = () => {
    start = undefined
  }
  choose(0)
}
element('flavorName').textContent = 'Memuat menu…'
void picker().catch(() => {
  unavailable('Menu belum bisa dimuat', 'Periksa koneksi, lalu coba lagi.')
})
