export type BotCheck = (token: string, request: Request) => Promise<boolean>

export function turnstile(secret?: string): BotCheck {
  return async (token, request) => {
    if (!token || !secret) return false
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) throw new Error('Verifikasi tidak tersedia')
    const result = (await response.json()) as { success?: boolean; hostname?: string }
    return result.success === true && result.hostname === new URL(request.url).hostname
  }
}
