export interface Bindings {
  DB: D1Database
  MEDIA: R2Bucket
  ASSETS: Pick<Fetcher, 'fetch'>
  ORDER_LIMITER: RateLimit
  PUBLIC_ORIGIN: string
  ADMIN_ORIGIN: string
  ACCESS_ISSUER: string
  ACCESS_AUD: string
  TURNSTILE_SITE_KEY: string
  TURNSTILE_SECRET_KEY?: string
  CSRF_SECRET?: string
}
