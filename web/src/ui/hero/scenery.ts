import { element, textNode } from '../shared/display'
import { orbitY, type turnAt } from './turn'

interface Palette {
  background: string
  tea: string
}
const original = { background: '#f5e8ee', tea: '#a9631f' }
const palette: Record<string, Palette> = {
  original,
  hijau: { background: '#eee4f1', tea: '#6f853e' },
  'original-kampul': { background: '#f4e8e0', tea: '#be792b' },
  'hijau-kampul': { background: '#eee6ec', tea: '#7b8c41' },
  leci: { background: '#f5e5eb', tea: '#b96a39' },
  apel: { background: '#f1e6e0', tea: '#b67d2d' },
  jasmine: { background: '#f3eaf0', tea: '#c39244' },
  blackcurrant: { background: '#eae1ef', tea: '#784136' },
}
export const colors = (slug: string) => (Object.hasOwn(palette, slug) ? palette[slug]! : original)

export function scenery(art: HTMLElement) {
  const main = element('main')
  const garden = document.querySelector<SVGSVGElement>('.garden')!
  const scene = document.querySelector<SVGUseElement>('#scenery')!
  const label = element('flavor-label')
  let former: SVGUseElement | undefined
  let caption: HTMLElement | undefined
  let origin = 330
  let before = original
  let after = original
  function resize() {
    origin = orbitY(art.clientWidth, art.clientHeight, garden.clientWidth)
  }
  function finish() {
    former?.remove()
    caption?.remove()
    former = undefined
    caption = undefined
    scene.removeAttribute('transform')
    label.style.removeProperty('opacity')
    label.style.removeProperty('transform')
    main.style.setProperty('--scene', after.background)
    art.dataset.transition = 'idle'
  }
  function change(slug: string, animate: boolean) {
    before = after
    after = colors(slug)
    if (animate) {
      former = scene.cloneNode(true) as SVGUseElement
      former.removeAttribute('id')
      former.classList.add('former')
      const theme = getComputedStyle(main)
      for (const prop of ['--petal', '--accent'])
        former.style.setProperty(prop, theme.getPropertyValue(prop))
      scene.before(former)
      // Hanya ada satu judul aktif dan satu aria-live, termasuk di tengah putaran.
      caption = document.createElement('div')
      caption.className = 'former-label'
      caption.setAttribute('aria-hidden', 'true')
      caption.append(
        textNode('span', element('flavorName').textContent ?? ''),
        textNode('p', element('price').textContent ?? ''),
      )
      label.before(caption)
      art.dataset.transition = 'running'
    }
    const theme = Object.hasOwn(palette, slug) ? slug : 'original'
    scene.setAttribute('href', '#scene-' + theme)
    main.dataset.theme = theme
    if (!animate) finish()
  }
  function draw(turn: ReturnType<typeof turnAt>) {
    if (!former || !caption) return
    const rotate = (angle: number) => 'rotate(' + angle + ' 600 ' + origin + ')'
    former.setAttribute('transform', rotate(turn.outgoing))
    scene.setAttribute('transform', rotate(turn.incoming))
    const channel = (start: number) => {
      const a = parseInt(before.background.slice(start, start + 2), 16)
      const b = parseInt(after.background.slice(start, start + 2), 16)
      return Math.round(a + (b - a) * turn.background)
    }
    main.style.setProperty('--scene', 'rgb(' + [1, 3, 5].map(channel).join(',') + ')')
    caption.hidden = turn.swapped
    const active = turn.swapped ? label : caption
    if (!turn.swapped) label.style.opacity = '0'
    active.style.opacity = String(turn.opacity)
    active.style.transform = 'translateY(' + turn.offset + 'px)'
  }
  return { resize, change, draw, finish }
}
