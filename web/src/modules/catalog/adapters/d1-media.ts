// Hanya ID media katalog yang boleh diminta. Nama objek privat tidak berasal dari URL.
export class PublishedMedia {
  constructor(
    private readonly db: D1Database,
    private readonly objects: R2Bucket,
  ) {}
  async read(id: string) {
    const media = await this.db
      .prepare(
        `
      SELECT object_key AS objectKey, content_type AS contentType FROM media m
      WHERE m.id = ? AND m.archived_at IS NULL AND EXISTS (
        SELECT 1 FROM products p WHERE p.photo_id = m.id
          AND p.archived_at IS NULL AND p.published_at <= unixepoch()
        UNION ALL
        SELECT 1 FROM promotions a WHERE a.photo_id = m.id
          AND a.archived_at IS NULL AND a.published_at <= unixepoch()
          AND a.starts_at <= unixepoch() AND a.ends_at > unixepoch()
      )`,
      )
      .bind(id)
      .first<{ objectKey: string; contentType: string }>()
    if (!media) return null
    const object = await this.objects.get(media.objectKey)
    return object ? { body: object.body, contentType: media.contentType } : null
  }
}
