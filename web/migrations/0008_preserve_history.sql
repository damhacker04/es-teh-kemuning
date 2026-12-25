-- Tidak ada operasi edit/hapus riwayat melalui aplikasi. REPLACE pun harus ditolak.
CREATE TRIGGER keep_event_update BEFORE UPDATE ON order_events
BEGIN
  SELECT RAISE(ABORT,'EVENT_IMMUTABLE');
END;
CREATE TRIGGER keep_event_delete BEFORE DELETE ON order_events
BEGIN
  SELECT RAISE(ABORT,'EVENT_IMMUTABLE');
END;
CREATE TRIGGER keep_event_insert BEFORE INSERT ON order_events
BEGIN
  SELECT RAISE(ABORT,'EVENT_IMMUTABLE') WHERE
    EXISTS(SELECT 1 FROM order_events WHERE id=NEW.id) OR
    EXISTS(SELECT 1 FROM order_events WHERE order_id=NEW.order_id AND version=NEW.version);
  SELECT RAISE(ABORT,'WRITE_CONFLICT') WHERE NOT EXISTS(
    SELECT 1 FROM orders WHERE id=NEW.order_id AND version=NEW.version AND status=NEW.status
  );
END;

CREATE TRIGGER keep_line_identity BEFORE UPDATE OF id ON order_items
BEGIN
  SELECT RAISE(ABORT,'LINE_IMMUTABLE');
END;
CREATE TRIGGER prevent_line_replace BEFORE INSERT ON order_items
WHEN EXISTS (SELECT 1 FROM order_items WHERE id=NEW.id)
  OR EXISTS (SELECT 1 FROM order_items WHERE order_id=NEW.order_id AND variant_id=NEW.variant_id)
BEGIN
  SELECT RAISE(ABORT,'LINE_IMMUTABLE');
END;
CREATE TRIGGER keep_completion_time BEFORE UPDATE OF completed_at ON orders
WHEN NEW.completed_at IS NOT OLD.completed_at AND (OLD.status<>'ready' OR NEW.status<>'completed')
BEGIN
  SELECT RAISE(ABORT,'WRITE_CONFLICT');
END;
