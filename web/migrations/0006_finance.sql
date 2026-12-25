-- Kolom opsional mempertahankan riwayat sebelum migrasi ini.
ALTER TABLE payments ADD COLUMN operation_key TEXT;
ALTER TABLE payments ADD COLUMN order_version INTEGER CHECK (order_version > 1);
CREATE UNIQUE INDEX payment_operation ON payments(operation_key);
CREATE UNIQUE INDEX payment_version ON payments(order_id, order_version);
CREATE UNIQUE INDEX payment_reference_normalized ON payments(upper(trim(merchant_reference)));
CREATE INDEX payment_related ON payments(related_payment_id);
CREATE INDEX payment_history ON payments(order_id, paid_at DESC, id DESC);

-- REPLACE bisa melewati trigger DELETE. Lindungi juga seluruh indeks unik baru.
CREATE TRIGGER keep_payment_operations BEFORE INSERT ON payments
BEGIN
  SELECT RAISE(ABORT, 'WRITE_CONFLICT') WHERE
    EXISTS (SELECT 1 FROM payments WHERE operation_key=NEW.operation_key) OR
    EXISTS (SELECT 1 FROM payments WHERE order_id=NEW.order_id AND order_version=NEW.order_version);
  SELECT RAISE(ABORT, 'payment_reference_normalized') WHERE EXISTS (
    SELECT 1 FROM payments WHERE upper(trim(merchant_reference))=upper(trim(NEW.merchant_reference))
  );
END;

-- Saldo tiap penerimaan harus memperhitungkan koreksi refund yang terkait.
-- Koreksi selalu mengacu ke transaksi asli agar rantai tidak bercabang tanpa batas.
CREATE VIEW payment_ledger AS
SELECT p.*,
  p.amount_idr + coalesce((
    SELECT sum(a.amount_idr) FROM payments a
    WHERE a.related_payment_id=p.id AND a.type='adjustment'
  ),0) AS corrected_idr,
  CASE WHEN p.type IN ('deposit','settlement') THEN
    p.amount_idr + coalesce((
      SELECT sum(c.amount_idr) FROM payments c WHERE c.related_payment_id=p.id
    ),0) + coalesce((
      SELECT sum(a.amount_idr) FROM payments f JOIN payments a ON a.related_payment_id=f.id
      WHERE f.related_payment_id=p.id AND f.type='refund'
    ),0)
  END AS refundable_idr
FROM payments p;

CREATE TRIGGER payment_related_limit BEFORE INSERT ON payments
WHEN NEW.type IN ('refund','adjustment')
BEGIN
  SELECT RAISE(ABORT, 'PAYMENT_LIMIT') WHERE NOT EXISTS (
    SELECT 1 FROM payment_ledger target
    JOIN payment_ledger receipt ON receipt.id=CASE WHEN target.type='refund'
      THEN target.related_payment_id ELSE target.id END
    WHERE target.id=NEW.related_payment_id AND target.order_id=NEW.order_id
      AND receipt.order_id=NEW.order_id AND receipt.refundable_idr + NEW.amount_idr >= 0
      AND NEW.paid_at >= target.paid_at
      AND (target.type IN ('deposit','settlement') OR
        (target.type='refund' AND NEW.type='adjustment' AND target.corrected_idr + NEW.amount_idr <= 0))
  );
END;
