type Widget = {
  render: (
    target: HTMLElement,
    config: {
      sitekey: string
      size: 'flexible'
      callback: (token: string) => void
      'expired-callback': () => void
      'error-callback': () => void
    },
  ) => string
  reset: (id: string) => void
}

export function verification(
  siteKey: string | null,
  target: HTMLElement,
  ready: (token: string | null) => void,
) {
  let reset = () => ready('')
  if (siteKey) {
    const script = document.createElement('script')
    const unavailable = () => {
      ready(null)
      target.textContent = 'Verifikasi belum tersedia. Periksa koneksi dan muat ulang halaman.'
    }
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.onerror = unavailable
    script.onload = () => {
      const widget = (window as Window & { turnstile?: Widget }).turnstile
      if (!widget) return unavailable()
      const id = widget.render(target, {
        sitekey: siteKey,
        size: 'flexible',
        callback: ready,
        'expired-callback': () => reset(),
        'error-callback': () => ready(null),
      })
      reset = () => {
        ready(null)
        widget.reset(id)
      }
    }
    reset = () => ready(null)
    document.head.appendChild(script)
  } else ready('')
  return () => reset()
}
