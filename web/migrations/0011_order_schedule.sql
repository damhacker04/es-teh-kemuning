-- Jam lokal WIB. NULL berarti belum disepakati, termasuk untuk data lama.
ALTER TABLE orders ADD COLUMN manual_channel TEXT
  CHECK (manual_channel IS NULL OR (source='admin' AND manual_channel IN ('whatsapp','stand')));
ALTER TABLE orders ADD COLUMN needed_time TEXT
  CHECK (needed_time IS NULL OR (needed_time GLOB '[0-2][0-9]:[0-5][0-9]' AND needed_time < '24:00'));
ALTER TABLE orders ADD COLUMN requested_needed_time TEXT
  CHECK (requested_needed_time IS NULL OR (source='admin' AND requested_needed_time GLOB '[0-2][0-9]:[0-5][0-9]' AND requested_needed_time < '24:00'));

CREATE TRIGGER protect_order_request_time BEFORE UPDATE OF manual_channel, requested_needed_time ON orders
WHEN NEW.manual_channel IS NOT OLD.manual_channel OR NEW.requested_needed_time IS NOT OLD.requested_needed_time
BEGIN
  SELECT RAISE(ABORT,'Asal dan jam permintaan awal tidak boleh diubah');
END;

CREATE TRIGGER keep_order_agreement_time BEFORE UPDATE OF needed_time ON orders
WHEN OLD.status <> 'requested' OR NEW.status <> 'confirmed'
BEGIN
  SELECT RAISE(ABORT, 'WRITE_CONFLICT');
END;
