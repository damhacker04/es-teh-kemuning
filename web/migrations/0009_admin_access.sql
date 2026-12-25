-- Batas pencabutan dalam detik UTC. Jangan simpan JWT, cookie, IP atau email.
ALTER TABLE admins ADD COLUMN revoked_before INTEGER NOT NULL DEFAULT 0
  CHECK (revoked_before >= 0);

CREATE TABLE revoked_admin_sessions (
  fingerprint TEXT PRIMARY KEY CHECK (length(fingerprint) = 64),
  admin_id TEXT NOT NULL REFERENCES admins(id),
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX revoked_admin_expiry ON revoked_admin_sessions(expires_at);

CREATE TABLE admin_access_events (
  id INTEGER PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id),
  event TEXT NOT NULL CHECK (event IN ('provision','disable','reactivate','revoke','logout')),
  occurred_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE INDEX admin_access_history ON admin_access_events(admin_id, occurred_at DESC);

-- Identitas tidak boleh dipindah ke akun lain. Pemilik lama bisa dinonaktifkan.
CREATE TRIGGER protect_owner_identity BEFORE UPDATE ON admins
WHEN NEW.id <> OLD.id OR NEW.access_subject <> OLD.access_subject
  OR NEW.revoked_before < OLD.revoked_before
BEGIN
  SELECT RAISE(ABORT, 'OWNER_IDENTITY_IMMUTABLE');
END;

CREATE TRIGGER log_owner_created AFTER INSERT ON admins
BEGIN
  INSERT INTO admin_access_events (admin_id, event) VALUES (NEW.id, 'provision');
END;

-- Tetap putuskan sesi lama jika perubahan status dilakukan langsung di D1.
CREATE TRIGGER log_owner_status AFTER UPDATE OF active ON admins
WHEN OLD.active <> NEW.active
BEGIN
  UPDATE admins SET revoked_before = max(revoked_before, unixepoch()) WHERE id = NEW.id;
  INSERT INTO admin_access_events (admin_id, event)
    VALUES (NEW.id, CASE NEW.active WHEN 1 THEN 'reactivate' ELSE 'disable' END);
END;

CREATE TRIGGER log_session_cutoff AFTER UPDATE OF revoked_before ON admins
WHEN NEW.revoked_before > OLD.revoked_before
BEGIN
  INSERT INTO admin_access_events (admin_id, event) VALUES (NEW.id, 'revoke');
END;

CREATE TRIGGER log_admin_logout AFTER INSERT ON revoked_admin_sessions
BEGIN
  INSERT INTO admin_access_events (admin_id, event) VALUES (NEW.admin_id, 'logout');
END;
