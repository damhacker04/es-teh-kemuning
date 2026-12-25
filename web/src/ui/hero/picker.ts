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
  const photo = element<HTMLImageElement>('product-photo')
  const order = element<HTMLAnchorElement>('order')
  const canvas = element<HTMLCanvasElement>('model')
  const prev = element<HTMLButtonElement>('prev')
  const next = element<HTMLButtonElement>('next')
  const dots = element('dots')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const hero = element('hero')
  const motion = element<HTMLButtonElement>('motion')
  const scenery = element('scenery')
  element('flavor-count').textContent = flavors.length + ' rasa'
  element('flavor-number').textContent = String(flavors.length)
  let index = 0
  let paused = false
  let visible = true
  let scene: Promise<Awaited<ReturnType<typeof model>>> | undefined
  let generation = 0
  let transition: Animation[] = []
  let previous: Node | null = null
  let lost = false
  const stopped = () => paused || reduce.matches || !visible || document.hidden

  function finish() {
    for (const animation of transition) animation.cancel()
    transition = []
    previous?.parentNode?.removeChild(previous)
    previous = null
  }

  function rotateScenery(slug: string, direction: number, animate: boolean) {
    finish()
    const source = document.getElementById('scene-' + slug) ? slug : 'original'
    if (animate) {
      const outgoing = scenery.cloneNode(true) as SVGUseElement
      outgoing.removeAttribute('id')
      outgoing.classList.add('former')
      scenery.before(outgoing)
      previous = outgoing
      const settings = {
        duration: 1400,
        easing: 'cubic-bezier(.65,0,.35,1)',
        fill: 'both' as const,
      }
      const turn = (n: number) => 'rotate(' + n * 45 + 'deg)'
      const enter = scenery.animate(
        [{ transform: turn(direction) }, { transform: turn(0) }],
        settings,
      )
      const exit = outgoing.animate(
        [{ transform: turn(0) }, { transform: turn(-direction) }],
        settings,
      )
      transition = [enter, exit]
      enter.onfinish = () => {
        if (transition.includes(enter)) finish()
      }
    }
    scenery.setAttribute('href', '#scene-' + source)
    element('main').dataset.theme = source
  }

  // Jangan timpa foto atau rasa baru bila pemuatan WebGL sebelumnya baru selesai.
  async function showCup(id: number, direction: number) {
    if (lost || reduce.matches || !window.WebGL2RenderingContext || id !== generation) return
    if (!scene && (!visible || document.hidden)) return
    try {
      scene ??= import('./model').then(({ model }) => model(canvas, reduce))
      const change = await scene
      const flavor = flavors[index]
      if (!lost && flavor && id === generation && photo.hidden && !reduce.matches) {
        change(flavor.slug, flavor.productName, name, stopped() ? 0 : direction)
      }
    } catch {
      lost = true
      canvas.hidden = true
    }
  }

  function syncMotion() {
    const stop = stopped()
    hero.classList.toggle('paused', stop)
    motion.disabled = reduce.matches
    motion.setAttribute('aria-pressed', String(paused || reduce.matches))
    motion.setAttribute('aria-label', paused ? 'Lanjutkan animasi' : 'Jeda animasi')
    motion.textContent = paused ? '▷' : 'Ⅱ'
    if (stop) finish()
    if (reduce.matches) canvas.hidden = true
    if (!art.classList.contains('has-photo')) void showCup(generation, 0)
  }

  function choose(i: number) {
    const before = index
    const first = !art.dataset.flavor
    index = (i + flavors.length) % flavors.length
    if (!first && index === before) return
    const flavor = flavors[index]
    if (!flavor) return
    const id = ++generation
    const direction =
      (index - before + flavors.length) % flavors.length <= flavors.length / 2 ? 1 : -1
    const animate = !first && !stopped()
    const { slug, productName } = flavor
    rotateScenery(slug, direction, animate)
    element('flavorName').textContent = productName
    const prices = flavor.variants.flatMap((v) => (v.unitPriceIdr === null ? [] : [v.unitPriceIdr]))
    element('price').textContent = prices.length
      ? 'Mulai ' + money(Math.min(...prices))
      : 'Harga menunggu konfirmasi'
    order.href = '/pesan?rasa=' + encodeURIComponent(slug)
    order.hidden = false
    for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-order]'))
      link.href = order.href
    art.dataset.flavor = slug
    element<HTMLImageElement>('tea').src = illustration(slug)
    Array.from(dots.children).forEach((dot, j) => {
      dot.setAttribute('aria-pressed', String(index === j))
      if (index === j && dots.scrollWidth > dots.clientWidth) {
        const rect = dot.getBoundingClientRect()
        dots.scrollLeft +=
          rect.left + rect.width / 2 - (dots.getBoundingClientRect().left + dots.clientWidth / 2)
      }
    })
    photo.hidden = true
    photo.onload = photo.onerror = null
    photo.removeAttribute('src')
    art.classList.toggle('has-photo', !!flavor.photoId)
    element('art-note').textContent = 'Ilustrasi kemasan sementara'
    if (flavor.photoId) {
      canvas.hidden = true
      photo.alt = productName
      photo.onload = () => {
        if (id !== generation) return
        photo.hidden = false
        element('art-note').textContent = ''
      }
      photo.onerror = () => {
        if (id !== generation) return
        art.classList.remove('has-photo')
        void showCup(id, 0)
      }
      photo.src = photoURL(flavor.photoId)
    } else void showCup(id, animate ? direction : 0)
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
  prev.onclick = () => choose(index - 1)
  next.onclick = () => choose(index + 1)
  motion.onclick = () => {
    paused = !paused
    syncMotion()
  }
  document.addEventListener('keydown', (event) => {
    if (!visible || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.target !== document.body && !hero.contains(event.target as Node)) return
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    choose(index + (event.key === 'ArrowRight' ? 1 : -1))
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
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) choose(index + (dx < 0 ? 1 : -1))
  }
  art.onlostpointercapture = () => {
    start = undefined
  }
  canvas.addEventListener('webglcontextlost', () => {
    lost = true
    canvas.hidden = true
  })
  new IntersectionObserver(([entry]) => {
    const showing = !!entry?.isIntersecting
    if (showing === visible) return
    visible = showing
    syncMotion()
  }).observe(art)
  document.addEventListener('visibilitychange', syncMotion)
  reduce.addEventListener('change', syncMotion)
  motion.disabled = reduce.matches
  motion.setAttribute('aria-pressed', String(reduce.matches))
  choose(0)
}
element('flavorName').textContent = 'Memuat menu…'
void picker().catch(() => {
  unavailable('Menu belum bisa dimuat', 'Periksa koneksi, lalu coba lagi.')
})
