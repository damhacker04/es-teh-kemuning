import { element } from '../shared/display'

// Perubahan pilihan dan harga selalu sinkron. Hanya transisi visual yang bisa dibatalkan.
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const running = new Map<HTMLElement, Animation>()

function cancel(target: HTMLElement) {
  running.get(target)?.cancel()
  running.delete(target)
}

export function settleOrderMotion() {
  for (const target of running.keys()) cancel(target)
  document.querySelector('#selected-picture [data-exiting]')?.remove()
}

reduced.addEventListener('change', () => {
  if (reduced.matches) settleOrderMotion()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) settleOrderMotion()
})
window.addEventListener('pagehide', settleOrderMotion)

function play(target: HTMLElement, frames: Keyframe[], duration: number, cleanup?: () => void) {
  cancel(target)
  if (reduced.matches || document.hidden || !target.animate) return cleanup?.()
  const animation = target.animate(frames, { duration, easing: 'cubic-bezier(.22,1,.36,1)' })
  running.set(target, animation)
  const done = () => {
    if (running.get(target) === animation) running.delete(target)
    cleanup?.()
  }
  void animation.finished.then(done, done)
}

function rise(target: HTMLElement) {
  play(
    target,
    [
      { opacity: 0.24, transform: 'translateY(7px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    360,
  )
}

export function selectionFeedback(target: HTMLElement) {
  play(target, [{ transform: 'scale(.97)' }, { transform: 'scale(1)' }], 260)
}

export function addedFeedback() {
  selectionFeedback(element('add-drink'))
  rise(element('feedback'))
}

// Biarkan satu gambar keluar, tanpa ID atau nama aksesibel yang sama dengan pilihan aktif.
export function replacePicture(next: HTMLElement | undefined, moving: boolean) {
  const host = element('selected-picture')
  const retiring = host.querySelector<HTMLElement>('[data-exiting]')
  if (retiring) {
    cancel(retiring)
    retiring.remove()
  }
  const old = host.firstElementChild as HTMLElement | null
  if (old) cancel(old)
  if (!next || !moving || !old || reduced.matches || document.hidden) {
    host.replaceChildren(...(next ? [next] : []))
    return
  }
  old.querySelector('#cup')?.removeAttribute('id')
  old.dataset.exiting = ''
  old.setAttribute('aria-hidden', 'true')
  host.append(next)
  play(
    old,
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateX(-28px) rotate(-4deg) scale(.94)' },
    ],
    240,
    () => old.remove(),
  )
  play(
    next,
    [
      { opacity: 0, transform: 'translateX(32px) rotate(5deg) scale(.94)' },
      { opacity: 1, transform: 'none' },
    ],
    520,
  )
  rise(element('product-title'))
  rise(element('product-description'))
}
