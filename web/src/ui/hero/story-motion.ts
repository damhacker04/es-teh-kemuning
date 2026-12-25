// Gerak dekorasi bersifat opsional. Isi dan tautan terlihat tanpa GSAP.
export function animateStory() {
  if (!window.IntersectionObserver) return
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const pause = document.getElementById('motion')
  const allowed = () =>
    !reduce.matches && !document.hidden && pause?.getAttribute('aria-pressed') !== 'true'
  const playing = new Set<() => void>()
  const stop = () => {
    for (const finish of playing) finish()
  }

  async function reveal(node: HTMLElement) {
    if (!allowed()) return
    const motion = await import('gsap').catch(() => null)
    if (!motion || !allowed() || node.getBoundingClientRect().bottom <= 0) return
    // Animasikan translate secara terpisah agar rotasi khas ilustrasi tidak tertimpa.
    const state = { offset: 14 }
    const tween = motion.gsap.to(state, {
      offset: 0,
      duration: 0.52,
      ease: 'power2.out',
      onUpdate() {
        node.style.translate = '0 ' + state.offset + 'px'
        node.style.opacity = String(1 - state.offset / 50)
      },
      onComplete: finish,
    })
    function finish() {
      tween.kill()
      node.style.removeProperty('translate')
      node.style.removeProperty('opacity')
      playing.delete(finish)
    }
    playing.add(finish)
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          observer.unobserve(entry.target)
          void reveal(entry.target as HTMLElement)
        }
    },
    { threshold: 0.08 },
  )
  const selector =
    '.postcard, .companions .still-cup, .tea-table, #promotions article, .moments .stamp, .walk .still-cup'
  document.querySelectorAll(selector).forEach((node) => observer.observe(node))
  reduce.addEventListener('change', stop)
  pause?.addEventListener('click', stop)
  document.addEventListener('visibilitychange', stop)
  window.addEventListener('pagehide', stop)
}
