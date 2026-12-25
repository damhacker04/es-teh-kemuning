import { challengeOrigin, orderAction } from '../../shared/turnstile'

type Widget = {
  render: (
    target: HTMLElement,
    config: {
      sitekey: string
      action: typeof orderAction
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
  if (!siteKey) {
    ready('')
    return () => ready('')
  }

  // Kegagalan memuat verifikasi tidak boleh menghapus ringkasan atau catatan.
  const key = siteKey
  const slot = document.createElement('div')
  const notice = document.createElement('p')
  notice.setAttribute('role', 'status')
  const retry = document.createElement('button')
  retry.type = 'button'
  retry.className = 'outline'
  retry.textContent = 'Ulangi verifikasi'
  target.replaceChildren(slot, notice, retry)
  let widgetId: string | undefined
  let script: HTMLScriptElement | undefined
  function failed() {
    ready(null)
    notice.textContent = 'Verifikasi belum berhasil. Periksa koneksi dan coba lagi.'
    retry.hidden = false
  }
  function start() {
    ready(null)
    notice.textContent = 'Menunggu verifikasi…'
    retry.hidden = true
    const widget = (window as Window & { turnstile?: Widget }).turnstile
    if (widget) {
      try {
        if (widgetId !== undefined) widget.reset(widgetId)
        else
          widgetId = widget.render(slot, {
            sitekey: key,
            action: orderAction,
            size: 'flexible',
            callback: (token) => {
              notice.textContent = ''
              retry.hidden = true
              ready(token)
            },
            'expired-callback': start,
            'error-callback': failed,
          })
      } catch {
        failed()
      }
      return
    }
    script?.remove()
    const current = document.createElement('script')
    script = current
    current.src = challengeOrigin + '/turnstile/v0/api.js?render=explicit'
    const timeout = window.setTimeout(() => {
      if (current === script) failed()
    }, 15000)
    current.onerror = () => {
      window.clearTimeout(timeout)
      if (current === script) failed()
    }
    current.onload = () => {
      window.clearTimeout(timeout)
      if (current !== script) return
      if (!('turnstile' in window) || !window.turnstile) failed()
      else start()
    }
    document.head.appendChild(current)
  }
  retry.onclick = start
  start()
  return start
}
