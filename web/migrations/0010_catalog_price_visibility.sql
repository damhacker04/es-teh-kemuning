-- Saat harga ditunda, ukuran dengan harga tetap tersimpan secara privat.
-- Satu varian pending mewakili permintaan pelanggan sampai harga aktif lagi.
ALTER TABLE products ADD COLUMN prices_paused INTEGER NOT NULL DEFAULT 0
  CHECK (prices_paused IN (0, 1));

CREATE TRIGGER prevent_paused_price_order BEFORE INSERT ON order_items
WHEN NEW.size <> 'pending' AND EXISTS (
  SELECT 1 FROM product_variants v JOIN products p ON p.id = v.product_id
  WHERE v.id = NEW.variant_id AND p.prices_paused = 1
)
BEGIN
  SELECT RAISE(ABORT, 'STALE_ORDER_CATALOG');
END;
