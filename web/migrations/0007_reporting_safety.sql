-- Batalkan operasi atomik jika angka rupiah baru tidak bisa dinyatakan secara
-- tepat oleh API. Periode WIB memakai rentang indeks detik UTC yang sama dengan laporan.
CREATE TRIGGER safe_monthly_cash AFTER INSERT ON payments
BEGIN
  SELECT RAISE(ABORT,'REPORT_PRECISION') WHERE EXISTS (
    SELECT sum(amount_idr) AS net FROM payments
    WHERE paid_at >= unixepoch(NEW.paid_at,'unixepoch','+7 hours','start of month','-7 hours')
      AND paid_at < unixepoch(NEW.paid_at,'unixepoch','+7 hours','start of month','+1 month','-7 hours')
    HAVING net NOT BETWEEN -9007199254740991 AND 9007199254740991
       OR sum(CASE WHEN type IN ('deposit','settlement') THEN amount_idr END) > 9007199254740991
       OR sum(CASE WHEN type='refund' THEN amount_idr END) < -9007199254740991
       OR sum(CASE WHEN type='adjustment' THEN amount_idr END) NOT BETWEEN -9007199254740991 AND 9007199254740991
  );
END;
CREATE TRIGGER safe_monthly_sales AFTER UPDATE OF status ON orders
WHEN NEW.status='completed' AND OLD.status<>'completed'
BEGIN
  SELECT RAISE(ABORT,'REPORT_PRECISION') WHERE (
    SELECT sum(final_amount_idr) FROM orders
    WHERE status='completed'
      AND completed_at >= unixepoch(NEW.completed_at,'unixepoch','+7 hours','start of month','-7 hours')
      AND completed_at < unixepoch(NEW.completed_at,'unixepoch','+7 hours','start of month','+1 month','-7 hours')
  )>9007199254740991;
END;

-- Pencarian antrean menurut tanggal kebutuhan dan pelacakan unggahan.
CREATE INDEX order_needed_wib ON orders(needed_on,status,created_at DESC);
CREATE INDEX order_activity ON orders(status,created_at DESC);
CREATE INDEX media_upload_actor ON media_uploads(actor_id,created_at);
