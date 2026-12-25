import { catalog, photoURL } from '../storefront/catalog'
import { element, money, textNode } from '../shared/display'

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
      img.alt = ''
      img.loading = 'lazy'
      img.src = photoURL(promo.photoId)
      img.onerror = () => img.remove()
      panel.append(img)
    }
    panel.append(textNode('h2', promo.title), textNode('p', promo.description))
    offers.append(panel)
  }
  offers.hidden = !promotions.length
  if (!variants.length) {
    element('flavorName').textContent = 'Menu belum tersedia'
    element('price').textContent = 'Silakan cek lagi nanti.'
    element('order').hidden = true
    return
  }
  const flavors = Array.from(new Map(variants.map((v) => [v.slug, v])).values())
  const art = element('art')
  const prev = element<HTMLButtonElement>('prev')
  const next = element<HTMLButtonElement>('next')
  const dots = element('dots')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let index = 0
  const scene: { change?: (slug: string, animate: boolean) => void } = {}

  function choose(i: number) {
    index = (i + flavors.length) % flavors.length
    const flavor = flavors[index]
    if (!flavor) return
    const { slug, productName } = flavor
    element('flavorName').textContent = productName
    const prices = variants
      .filter((v) => v.slug === slug)
      .flatMap((v) => (v.unitPriceIdr === null ? [] : [v.unitPriceIdr]))
    element('price').textContent = prices.length
      ? 'Mulai ' + money(Math.min(...prices))
      : 'Harga menunggu konfirmasi'
    element<HTMLAnchorElement>('order').href = '/pesan?rasa=' + encodeURIComponent(slug)
    art.dataset.flavor = slug
    element<HTMLImageElement>('tea').src = slug.startsWith('hijau')
      ? '/brand/hijau.svg'
      : '/brand/original.svg'
    Array.from(dots.children).forEach((dot, j) =>
      dot.setAttribute('aria-pressed', String(index === j)),
    )
    const photo = element<HTMLImageElement>('product-photo')
    photo.hidden = true
    photo.removeAttribute('src')
    if (flavor.photoId) {
      photo.onload = () => {
        photo.hidden = false
      }
      photo.onerror = () => {
        photo.hidden = true
      }
      photo.src = photoURL(flavor.photoId)
    }
    scene.change?.(slug, !reduce.matches)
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
  if (reduce.matches || !window.WebGL2RenderingContext) return
  const { model } = await import('./model')
  scene.change = model(element<HTMLCanvasElement>('model'), reduce)
  scene.change(art.dataset.flavor ?? 'original', false)
}
void picker().catch(() => {
  /* The illustration and order link remain available. */
})
