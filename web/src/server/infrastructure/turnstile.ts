import { challengeOrigin, orderAction } from '../../shared/turnstile'

export type BotCheck = (token: string, request: Request) => Promise<boolean>

export function turnstile(secret?: string): BotCheck {
  return async (token, request) => {
    if (!token.trim() || !secret?.trim()) return false
    const response = await fetch(challengeOrigin + '/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token }),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) throw new Error('Verifikasi tidak tersedia')
    const result = await response.json<{
      success?: boolean
      hostname?: string
      action?: string
    } | null>()
    return (
      result?.success === true &&
      result.hostname === new URL(request.url).hostname &&
      result.action === orderAction
    )
  }
}
