import type { ContentReader } from '../application/storefront'

export class D1Content implements ContentReader {
  constructor(private readonly db: D1Database) {}
  async published() {
    const [settings, promotions] = await Promise.all([
      this.db
        .prepare("SELECT name, whatsapp_number AS contact FROM site_settings WHERE id='public'")
        .first<{ name: string; contact: string }>(),
      this.db
        .prepare(
          `SELECT title,description FROM promotions
        WHERE archived_at IS NULL AND published_at <= unixepoch()
          AND starts_at <= unixepoch() AND ends_at > unixepoch()
        ORDER BY starts_at DESC LIMIT 8`,
        )
        .all<{ title: string; description: string }>(),
    ])
    if (!settings) throw new Error('Pengaturan toko belum tersedia')
    return {
      name: settings.name,
      whatsappNumber: /^62[1-9]\d{7,12}$/.test(settings.contact) ? settings.contact : null,
      promotions: promotions.results,
    }
  }
}
