import { element } from '../shared/display'
import { setDrinkIllustration, photoURL } from '../storefront/catalog'
import { colors, scenery } from './scenery'
import { cupSurface } from './surface'
import { pose, turnAt } from './turn'

type Flavor = { slug: string; productName: string; photoId?: string }
type Turn = { from: Flavor; start: number; direction: number }

export function createStage(shop: string, art: HTMLElement, saveData: boolean) {
  const hero = element('hero')
  const motion = element<HTMLButtonElement>('motion')
  const photo = element<HTMLImageElement>('product-photo')
  const tea = element<HTMLImageElement>('tea')
  const note = element('art-note')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const garden = scenery(art)
  const canvas = element<HTMLCanvasElement>('model')
  const surface = cupSurface(canvas, art, paint, showIllustration)
  let shown = false
  let paused = false
  let leaving = false
  let flavor: Flavor | undefined
  let illustrationSlug: string | undefined
  let turn: Turn | undefined
  let request = 0
  let last = 0
  let seconds = 0
  let pointer = 0
  let target = 0
  let usePhoto = false
  let attempt = 0
  const visible = () => shown && !document.hidden && !leaving
  const moving = () => visible() && !paused && !reduce.matches

  // Jangan unduh gambar setiap rasa jika model 3D sudah siap. Saat GPU
  // terputus, ambil ilustrasi yang sesuai dengan pilihan terakhir.
  function showIllustration() {
    if (!flavor || illustrationSlug === flavor.slug) return
    illustrationSlug = flavor.slug
    setDrinkIllustration(tea, flavor.slug)
  }

  function settle() {
    turn = undefined
    garden.finish()
    cancelAnimationFrame(request)
    request = 0
    last = 0
  }

  // Satu loop menggerakkan SVG dan Three.js. Batasi gerak diam; jika hanya
  // ada foto atau ilustrasi, tidak perlu loop setelah pergantian rasa selesai.
  function paint(now = performance.now()) {
    if (!visible() || !flavor) return
    const elapsed = last ? Math.max(0, now - last) : 0
    seconds += Math.min(80, elapsed) / 1000
    last = now
    pointer += (target - pointer) * (1 - Math.exp(-elapsed / 105))
    let sample = turn && turnAt(now - turn.start, turn.direction)
    if (sample?.done) {
      garden.finish()
      turn = undefined
      sample = undefined
    }
    if (sample) garden.draw(sample)
    const active = turn && !sample?.swapped ? turn.from : flavor
    let rendered = false
    if (!usePhoto && !reduce.matches && !saveData) {
      surface.prepare()
      rendered = surface.draw({
        slug: active.slug,
        name: active.productName,
        shop,
        fromColor: colors(turn?.from.slug ?? flavor.slug).tea,
        toColor: colors(flavor.slug).tea,
        mix: sample?.mix ?? 1,
        ...pose(seconds, pointer, moving(), sample),
      })
    }
    if (!request && moving() && (rendered || turn)) request = requestAnimationFrame(frame)
  }
  function frame(now: number) {
    request = 0
    if (!moving()) return
    const interval = turn || Math.abs(target - pointer) > 0.002 ? 1000 / 60 : 1000 / 24
    if (now - last < interval - 1) request = requestAnimationFrame(frame)
    else paint(now)
  }

  function sync() {
    const stop = !moving()
    hero.classList.toggle('paused', stop)
    art.dataset.motion = stop ? 'still' : 'active'
    motion.disabled = reduce.matches
    motion.setAttribute('aria-pressed', String(paused || reduce.matches))
    motion.setAttribute('aria-label', paused ? 'Lanjutkan animasi' : 'Jeda animasi')
    motion.textContent = paused ? '▷' : 'Ⅱ'
    if (stop) {
      target = pointer = 0
      settle()
      for (const effect of photo.getAnimations?.() ?? []) effect.cancel()
    }
    if (reduce.matches) {
      surface.release()
      showIllustration()
    }
    paint()
  }

  function select(next: Flavor, direction: number) {
    const from = flavor
    const animate = !!from && moving()
    settle()
    flavor = next
    if (animate) turn = { from, start: performance.now(), direction }
    garden.change(next.slug, animate)
    art.dataset.flavor = next.slug
    if (canvas.hidden || next.photoId) showIllustration()
    const id = ++attempt
    for (const effect of photo.getAnimations?.() ?? []) effect.cancel()
    photo.hidden = true
    photo.onload = photo.onerror = null
    photo.removeAttribute('src')
    note.textContent = 'Ilustrasi kemasan sementara'
    usePhoto = !!next.photoId
    if (next.photoId) {
      surface.hide()
      photo.alt = next.productName
      photo.onload = () => {
        if (id !== attempt) return
        photo.hidden = false
        note.textContent = ''
        if (animate && moving())
          photo.animate?.(
            [
              { opacity: 0.25, transform: 'translateY(8px) scale(.97)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 260, easing: 'ease-out' },
          )
      }
      photo.onerror = () => {
        if (id !== attempt) return
        usePhoto = false
        paint()
      }
      photo.src = photoURL(next.photoId)
    }
    paint()
  }

  motion.onclick = () => {
    paused = !paused
    sync()
  }
  art.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || !moving()) return
    const rect = art.getBoundingClientRect()
    target = ((event.clientX - rect.left) / rect.width - 0.5) * 0.3
  })
  art.addEventListener('pointerleave', () => {
    target = 0
  })
  function resize() {
    garden.resize()
    surface.resize()
    paint()
  }
  const size = window.ResizeObserver ? new ResizeObserver(resize) : undefined
  if (size) size.observe(art)
  else window.addEventListener('resize', resize)
  const visibility = window.IntersectionObserver
    ? new IntersectionObserver(([entry]) => {
        shown = !!entry?.isIntersecting
        sync()
      })
    : undefined
  if (visibility) visibility.observe(art)
  else shown = true
  document.addEventListener('visibilitychange', sync)
  reduce.addEventListener('change', sync)
  window.addEventListener('pagehide', (event) => {
    leaving = true
    sync()
    if (!event.persisted) {
      size?.disconnect()
      visibility?.disconnect()
      surface.release()
    }
  })
  window.addEventListener('pageshow', () => {
    leaving = false
    sync()
  })
  garden.resize()
  sync()
  return { select, visible }
}
