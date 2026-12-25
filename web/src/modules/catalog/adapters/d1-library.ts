import type { MediaLibrary, Photo } from '../application/media'
import { assertChanged, audit } from '../../../server/infrastructure/writes'
import { MutationError } from '../../../shared/errors'

const key = (id: string) => 'catalog/' + id + '.webp'

export class D1Library implements MediaLibrary {
  constructor(
    private db: D1Database,
    private bucket: R2Bucket,
  ) {}
  async reserve(id: string, actorId: string) {
    await this.db
      .prepare('INSERT INTO media_uploads(id,object_key,actor_id) VALUES (?,?,?)')
      .bind(id, key(id), actorId)
      .run()
  }
  async put(id: string, photo: Photo) {
    const result = await this.bucket.put(key(id), photo.bytes, {
      httpMetadata: { contentType: photo.contentType },
      onlyIf: { etagDoesNotMatch: '*' },
    })
    if (!result) throw new MutationError(409, 'Objek sudah tersedia.')
  }
  async complete(id: string, actorId: string, photo: Photo) {
    await this.db.batch([
      this.db
        .prepare(
          `DELETE FROM media_uploads WHERE id=? AND actor_id=?
        AND created_at > unixepoch()-3600`,
        )
        .bind(id, actorId),
      assertChanged(this.db),
      this.db
        .prepare(
          `INSERT INTO media(id,object_key,uploaded_by,content_type,size_bytes,width,height)
        VALUES(?,?,?,?,?,?,?)`,
        )
        .bind(
          id,
          key(id),
          actorId,
          photo.contentType,
          photo.bytes.length,
          photo.width,
          photo.height,
        ),
      audit(this.db, actorId, 'upload', 'media', id),
    ])
  }
  async list(page: number, limit: number) {
    const { results } = await this.db
      .prepare(
        `SELECT id,width,height,size_bytes AS sizeBytes,
      content_type AS contentType,created_at AS createdAt,1 AS version,
      (EXISTS(SELECT 1 FROM products WHERE photo_id=m.id AND archived_at IS NULL)
        OR EXISTS(SELECT 1 FROM promotions WHERE photo_id=m.id AND archived_at IS NULL)) AS attached
      FROM media m WHERE archived_at IS NULL ORDER BY created_at DESC,id LIMIT ? OFFSET ?`,
      )
      .bind(limit + 1, (page - 1) * limit)
      .all<{ attached: number }>()
    return {
      page,
      limit,
      hasMore: results.length > limit,
      media: results.slice(0, limit).map((row) => ({ ...row, attached: !!row.attached })),
    }
  }
  async preview(id: string) {
    const objectKey = await this.db
      .prepare('SELECT object_key FROM media WHERE id=? AND archived_at IS NULL')
      .bind(id)
      .first<string>('object_key')
    if (!objectKey) return null
    return this.bucket.get(objectKey)
  }
  async archive(id: string, actorId: string) {
    await this.db.batch([
      this.db
        .prepare('UPDATE media SET archived_at=unixepoch() WHERE id=? AND archived_at IS NULL')
        .bind(id),
      assertChanged(this.db),
      audit(this.db, actorId, 'archive', 'media', id),
    ])
  }

  async clean() {
    // Penyelesaian unggahan menolak reservasi yang berusia lebih dari satu jam.
    // Hanya bersihkan unggahan gagal setelah satu hari. Foto arsip tetap privat.
    const { results } = await this.db
      .prepare(
        `SELECT id, object_key AS objectKey FROM media_uploads u
      WHERE created_at<unixepoch()-86400 AND NOT EXISTS(SELECT 1 FROM media m WHERE m.object_key=u.object_key)
      ORDER BY created_at LIMIT 30`,
      )
      .all<{ id: string; objectKey: string }>()
    if (!results.length) return 0
    await this.bucket.delete(results.map((row) => row.objectKey))
    await this.db.batch(
      results.map((row) => this.db.prepare('DELETE FROM media_uploads WHERE id=?').bind(row.id)),
    )
    return results.length
  }
}
