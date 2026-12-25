import type { Owner, OwnerDirectory, OwnerSession } from '../application/owner'

export class D1Owners implements OwnerDirectory {
  constructor(private readonly db: D1Database) {}

  async activeOwner(subject: string, session: OwnerSession) {
    const row = await this.db
      .prepare(
        `SELECT id, display_name AS displayName, role,
        (revoked_before >= ? OR EXISTS (
          SELECT 1 FROM revoked_admin_sessions WHERE fingerprint = ? AND admin_id = admins.id
        )) AS revoked
        FROM admins WHERE access_subject = ? AND active = 1 AND role = 'owner'`,
      )
      .bind(session.issuedAt, session.fingerprint, subject)
      .first<Owner & { revoked: number }>()
    if (!row) return null
    if (row.revoked) return 'revoked' as const
    return { id: row.id, role: row.role, displayName: row.displayName }
  }

  async revoke(ownerId: string, session: OwnerSession) {
    await this.db
      .prepare(
        'INSERT INTO revoked_admin_sessions (fingerprint,admin_id,expires_at) VALUES (?,?,?) ON CONFLICT(fingerprint) DO NOTHING',
      )
      .bind(session.fingerprint, ownerId, session.expiresAt)
      .run()
  }

  async clean() {
    await this.db
      .prepare('DELETE FROM revoked_admin_sessions WHERE expires_at <= unixepoch()')
      .run()
  }
}
