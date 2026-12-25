import { catalog, groupFlavors, illustration, photoURL } from '../storefront/catalog'
import { element, money, textNode } from '../shared/display'
import type { model } from './model'

function unavailable(title: string, message: string) {
  element('flavorName').textContent = title
  element('price').textContent = message
  element('order').hidden = true
  element('reload-menu').hidden = false
}

async function picker() {
  const { variants, promotions, policies } = await catalog()
  element('minimum').textContent =
    'Mulai dari ' +
    policies.minimumMedium +
    ' cup Medium untuk acara atau pengantaran. Pastikan jadwal dengan Om Agus sebelum hari acara.'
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
  const photo = element<HTMLImageElement>('product-photo')
  const order = element<HTMLAnchorElement>('order')
  const canvas = element<HTMLCanvasElement>('model')
  const prev = element<HTMLButtonElement>('prev')
  const next = element<HTMLButtonElement>('next')
  const dots = element('dots')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let index = 0
  let scene: Promise<ReturnType<typeof model>> | undefined

  // Foto terbit diutamakan. Muat WebGL hanya saat gelas ilustrasi dibutuhkan.
  async function showCup(slug: string, animate: boolean) {
    if (reduce.matches || !window.WebGL2RenderingContext) {
      canvas.hidden = true
      return
    }
    try {
      scene ??= import('./model').then(({ model }) => model(canvas, reduce))
      const change = await scene
      if (art.dataset.flavor === slug && photo.hidden) change(slug, animate && !reduce.matches)
    } catch {
      canvas.hidden = true
    }
  }

  function choose(i: number) {
    const animate = art.dataset.flavor !== undefined
    index = (i + flavors.length) % flavors.length
    const flavor = flavors[index]
    if (!flavor) return
    const { slug, productName } = flavor
    element('flavorName').textContent = productName
    const prices = flavor.variants.flatMap((v) => (v.unitPriceIdr === null ? [] : [v.unitPriceIdr]))
    element('price').textContent = prices.length
      ? 'Mulai ' + money(Math.min(...prices))
      : 'Harga menunggu konfirmasi'
    order.href = '/pesan?rasa=' + encodeURIComponent(slug)
    order.hidden = false
    art.dataset.flavor = slug
    element<HTMLImageElement>('tea').src = illustration(slug)
    Array.from(dots.children).forEach((dot, j) =>
      dot.setAttribute('aria-pressed', String(index === j)),
    )
    photo.hidden = true
    photo.onload = photo.onerror = null
    photo.removeAttribute('src')
    if (flavor.photoId) {
      canvas.hidden = true
      photo.alt = productName
      photo.onload = () => {
        photo.hidden = false
      }
      photo.onerror = () => {
        void showCup(slug, animate)
      }
      photo.src = photoURL(flavor.photoId)
    } else void showCup(slug, animate)
  }
  flavors.forEach((v, i) => {
    const dot = document.createElement('button')
    dot.ariaLabel = v.productName
    dot.onclick = () => choose(i)
    dots.appendChild(dot)
  })
  prev.disabled = next.disabled = flavors.length < 2
  prev.onclick = () => choose(index - 1)
  next.onclick = () => choose(index + 1)
  element('hero').onkeydown = (event) => {
    if (event.key === 'ArrowRight') choose(index + 1)
    if (event.key === 'ArrowLeft') choose(index - 1)
  }
  let start = 0
  art.onpointerdown = (event) => {
    start = event.clientX
    art.setPointerCapture(event.pointerId)
  }
  art.onpointerup = (event) => {
    const delta = event.clientX - start
    if (Math.abs(delta) > 45) choose(index + (delta < 0 ? 1 : -1))
  }
  choose(0)
}
void picker().catch(() => {
  unavailable('Menu belum bisa dimuat', 'Periksa koneksi, lalu coba lagi.')
})
