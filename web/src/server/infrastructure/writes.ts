// Selalu jalankan dalam batch yang sama dengan perubahan. Trigger juga mengecek
// pemilik masih aktif saat operasi tulis dilaksanakan.
export function audit(
  db: D1Database,
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
) {
  return db
    .prepare('INSERT INTO audit_log (id,actor_id,action,entity,entity_id) VALUES (?,?,?,?,?)')
    .bind(crypto.randomUUID(), actorId, action, entity, entityId)
}

// SQLite menganggap UPDATE tanpa baris sebagai sukses. Jalankan segera setelah
// mutasi bersyarat yang semestinya hanya menyentuh satu baris.
export function assertChanged(db: D1Database) {
  return db.prepare('INSERT INTO write_guards (affected) VALUES (changes())')
}
