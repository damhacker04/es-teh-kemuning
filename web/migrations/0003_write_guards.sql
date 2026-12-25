-- Hindari menyimpan baris penjaga. RAISE(ABORT) membatalkan transaksi D1.
CREATE TABLE write_guards (affected INTEGER NOT NULL) STRICT;
CREATE TRIGGER check_affected BEFORE INSERT ON write_guards
BEGIN
  SELECT RAISE(ABORT, 'WRITE_CONFLICT') WHERE NEW.affected IS NOT 1;
  SELECT RAISE(IGNORE);
END;

CREATE TRIGGER require_active_actor BEFORE INSERT ON audit_log
WHEN NOT EXISTS (SELECT 1 FROM admins WHERE id = NEW.actor_id AND active = 1 AND role = 'owner')
BEGIN
  SELECT RAISE(ABORT, 'ACTOR_REVOKED');
END;
CREATE TRIGGER preserve_audit_update BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE');
END;
CREATE TRIGGER preserve_audit_delete BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE');
END;
CREATE TRIGGER preserve_audit_insert BEFORE INSERT ON audit_log
WHEN EXISTS (SELECT 1 FROM audit_log WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE');
END;
CREATE INDEX actor_history ON audit_log(actor_id,created_at DESC);
CREATE INDEX entity_history ON audit_log(entity,entity_id,created_at DESC);

-- Hapus foto dari tampilan seketika. Objek privat disimpan sementara untuk pemulihan.
ALTER TABLE media ADD COLUMN width INTEGER;
ALTER TABLE media ADD COLUMN height INTEGER;
ALTER TABLE media ADD COLUMN purged_at INTEGER;
CREATE INDEX media_active ON media(archived_at, created_at DESC);
CREATE TABLE media_uploads (
  id TEXT PRIMARY KEY,
  object_key TEXT UNIQUE NOT NULL,
  actor_id TEXT NOT NULL REFERENCES admins(id),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE INDEX pending_uploads ON media_uploads(created_at);

CREATE TRIGGER prevent_media_in_use BEFORE UPDATE OF archived_at ON media
WHEN NEW.archived_at IS NOT NULL AND (
  EXISTS (SELECT 1 FROM products WHERE photo_id = OLD.id AND archived_at IS NULL)
  OR EXISTS (SELECT 1 FROM promotions WHERE photo_id = OLD.id AND archived_at IS NULL)
)
BEGIN
  SELECT RAISE(ABORT, 'MEDIA_IN_USE');
END;
