-- Snapshot aturan tersedia untuk permintaan baru. Versi lama memakai aturan awal.
ALTER TABLE orders ADD COLUMN policy_snapshot TEXT
  CHECK (policy_snapshot IS NULL OR json_valid(policy_snapshot));
ALTER TABLE orders ADD COLUMN requested_needed_on TEXT;
ALTER TABLE orders ADD COLUMN deposit_basis TEXT
  CHECK (deposit_basis IN ('withShipping', 'withoutShipping'));

-- Catatan pembayaran tetap boleh menaikkan versi setelah konfirmasi.
CREATE TRIGGER keep_order_agreement
BEFORE UPDATE OF needed_on, shipping_idr, adjustment_idr, adjustment_reason,
                 final_amount_idr, deposit_due_idr, deposit_basis ON orders
WHEN OLD.status <> 'requested' OR NEW.status <> 'confirmed'
BEGIN
  SELECT RAISE(ABORT, 'WRITE_CONFLICT');
END;

CREATE TRIGGER keep_request_snapshot
BEFORE UPDATE OF id, reference, source, idempotency_key, request_fingerprint,
                 catalog_version, policy_version, policy_snapshot, requested_needed_on,
                 purpose, delivery, notes, created_at ON orders
BEGIN
  SELECT RAISE(ABORT, 'WRITE_CONFLICT');
END;

CREATE TRIGGER resolve_only_requested_items
BEFORE UPDATE OF resolved_size, resolved_unit_price_idr ON order_items
WHEN OLD.size <> 'pending' OR NEW.resolved_size IS NULL OR NEW.resolved_unit_price_idr IS NULL
  OR NOT EXISTS (SELECT 1 FROM orders WHERE id = OLD.order_id AND status = 'requested')
BEGIN
  SELECT RAISE(ABORT, 'WRITE_CONFLICT');
END;

CREATE TRIGGER immutable_order_items_after_confirmation
BEFORE INSERT ON order_items
WHEN NOT EXISTS (SELECT 1 FROM orders WHERE id = NEW.order_id AND status = 'requested')
BEGIN
  SELECT RAISE(ABORT, 'WRITE_CONFLICT');
END;

CREATE TRIGGER keep_order_lines
BEFORE DELETE ON order_items
BEGIN
  SELECT RAISE(ABORT, 'WRITE_CONFLICT');
END;

CREATE INDEX order_dates ON orders(needed_on, created_at DESC, id);
CREATE INDEX initial_web_keys ON orders(idempotency_key COLLATE NOCASE, created_at)
  WHERE source = 'web';
