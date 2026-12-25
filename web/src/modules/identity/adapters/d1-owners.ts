import type { Owner, OwnerDirectory } from '../application/owner'

export class D1Owners implements OwnerDirectory {
  constructor(private readonly db: D1Database) {}

  activeOwner(subject: string) {
    return this.db
      .prepare(
        "SELECT id, display_name AS displayName, role FROM admins WHERE access_subject = ? AND active = 1 AND role = 'owner'",
      )
      .bind(subject)
      .first<Owner>()
  }
}
