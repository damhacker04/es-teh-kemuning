-- Jumlah positif adalah dana keluar. Pembatalan mengecualikan salah catat dari
-- periode asal tanpa mencatat uang masuk atau menghapus riwayatnya.
CREATE TABLE operating_expenses (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN
    ('ingredients','packaging','transport','wages','utilities','fees','other')),
  amount_idr INTEGER NOT NULL CHECK (amount_idr BETWEEN 1 AND 9007199254740991),
  spent_at INTEGER NOT NULL CHECK (spent_at > 0 AND spent_at <= recorded_at),
  note TEXT NOT NULL CHECK (length(trim(note)) BETWEEN 1 AND 240),
  operation_key TEXT NOT NULL UNIQUE,
  actor_id TEXT NOT NULL REFERENCES admins(id),
  recorded_at INTEGER NOT NULL DEFAULT (unixepoch()),
  voided_at INTEGER,
  void_reason TEXT,
  void_key TEXT UNIQUE,
  void_actor_id TEXT REFERENCES admins(id),
  CHECK ((voided_at IS NULL AND void_reason IS NULL AND void_key IS NULL AND void_actor_id IS NULL)
    OR (voided_at IS NOT NULL AND voided_at >= recorded_at
      AND void_reason IS NOT NULL AND length(trim(void_reason)) BETWEEN 1 AND 240
      AND void_key IS NOT NULL AND void_actor_id IS NOT NULL))
) STRICT;
CREATE INDEX expense_period ON operating_expenses(spent_at DESC, id DESC);
CREATE INDEX active_expenses ON operating_expenses(spent_at, category, amount_idr)
  WHERE voided_at IS NULL;

-- REPLACE juga harus ditolak. Kunci pengiriman dipakai hanya sekali, termasuk
-- bila jenis operasi kedua berbeda atau sasarannya adalah catatan lain.
CREATE TRIGGER keep_expense_insert BEFORE INSERT ON operating_expenses
BEGIN
  SELECT RAISE(ABORT,'WRITE_CONFLICT') WHERE NEW.voided_at IS NOT NULL
    OR EXISTS (SELECT 1 FROM operating_expenses
      WHERE id=NEW.id OR operation_key=NEW.operation_key OR void_key=NEW.operation_key);
END;
CREATE TRIGGER keep_expense_update BEFORE UPDATE ON operating_expenses
BEGIN
  SELECT RAISE(ABORT,'WRITE_CONFLICT') WHERE OLD.voided_at IS NOT NULL OR NEW.voided_at IS NULL
    OR NEW.id IS NOT OLD.id OR NEW.category IS NOT OLD.category
    OR NEW.amount_idr IS NOT OLD.amount_idr OR NEW.spent_at IS NOT OLD.spent_at
    OR NEW.note IS NOT OLD.note OR NEW.operation_key IS NOT OLD.operation_key
    OR NEW.actor_id IS NOT OLD.actor_id OR NEW.recorded_at IS NOT OLD.recorded_at
    OR EXISTS (SELECT 1 FROM operating_expenses
      WHERE operation_key=NEW.void_key OR void_key=NEW.void_key);
END;
CREATE TRIGGER keep_expense_delete BEFORE DELETE ON operating_expenses
BEGIN
  SELECT RAISE(ABORT,'EXPENSE_IMMUTABLE');
END;

-- Semua nilai positif. Batas laporan setahun juga melindungi agregat bulan dan hari.
CREATE TRIGGER safe_annual_expenses AFTER INSERT ON operating_expenses
BEGIN
  SELECT RAISE(ABORT,'REPORT_PRECISION') WHERE (
    SELECT sum(amount_idr) FROM operating_expenses
    WHERE voided_at IS NULL
      AND spent_at >= unixepoch(NEW.spent_at,'unixepoch','+7 hours','start of year','-7 hours')
      AND spent_at < unixepoch(NEW.spent_at,'unixepoch','+7 hours','start of year','+1 year','-7 hours')
  ) > 9007199254740991;
END;
