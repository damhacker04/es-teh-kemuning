-- Skema awal D1. Terapkan migrasi bernomor melalui Wrangler.
-- ID teks dibuat aplikasi. Waktu berupa detik UTC, kecuali tanggal kebutuhan WIB.
-- Worker memeriksa akses, skema input, versi katalog, aturan usaha dan transisi.
-- Simpan perubahan yang saling terkait dalam satu D1 batch. Jangan gunakan REPLACE.

CREATE TABLE admins (
  id TEXT PRIMARY KEY,
  access_subject TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role = 'owner'),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;

CREATE TABLE media (
  id TEXT PRIMARY KEY,
  object_key TEXT NOT NULL UNIQUE, -- kunci objek R2, bukan URL bertanda tangan
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  uploaded_by TEXT NOT NULL REFERENCES admins(id),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  archived_at INTEGER
) STRICT;

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  photo_id TEXT REFERENCES media(id),
  published_at INTEGER, -- NULL selama draf
  archived_at INTEGER
) STRICT;

-- Enam rasa awal yang belum pasti mendapat satu varian pending per produk.
-- Arsipkan varian itu saat pilihan ukuran dan harga sudah disahkan.
CREATE TABLE product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  size TEXT NOT NULL CHECK (size IN ('kecil', 'medium', 'besar', 'pending')),
  volume_ml INTEGER CHECK (volume_ml > 0),
  unit_price_idr INTEGER CHECK (unit_price_idr > 0),
  archived_at INTEGER,
  CHECK ((size = 'pending' AND volume_ml IS NULL AND unit_price_idr IS NULL)
      OR (size <> 'pending' AND volume_ml IS NOT NULL AND unit_price_idr IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX active_variant ON product_variants(product_id, size) WHERE archived_at IS NULL;

CREATE TABLE promotions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  photo_id TEXT REFERENCES media(id),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL CHECK (ends_at > starts_at),
  published_at INTEGER, -- hanya tampil jika terbit, aktif dan belum diarsipkan
  archived_at INTEGER
) STRICT;

-- Validasi struktur JSON di aplikasi. Naikkan versi terkait saat publikasi.
CREATE TABLE site_settings (
  id TEXT PRIMARY KEY CHECK (id = 'public'),
  name TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL,
  content_json TEXT NOT NULL CHECK (json_valid(content_json)), -- jam, lokasi, FAQ
  policies_json TEXT NOT NULL CHECK (json_valid(policies_json)),
  catalog_version INTEGER NOT NULL DEFAULT 1 CHECK (catalog_version > 0),
  policy_version INTEGER NOT NULL DEFAULT 1 CHECK (policy_version > 0)
) STRICT;

-- Kunci dan isi sama mengembalikan referensi lama. Kunci sama, isi beda ditolak.
-- Referensi adalah kode pencocokan dengan WhatsApp, tidak memberi akses baca.
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web', 'admin')),
  idempotency_key TEXT NOT NULL UNIQUE,
  request_fingerprint TEXT NOT NULL,
  catalog_version INTEGER NOT NULL CHECK (catalog_version > 0),
  policy_version INTEGER NOT NULL CHECK (policy_version > 0),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN
    ('requested', 'confirmed', 'preparing', 'ready', 'completed', 'rejected', 'cancelled', 'expired')),
  purpose TEXT NOT NULL CHECK (purpose IN ('biasa', 'acara')),
  delivery TEXT NOT NULL CHECK (delivery IN ('ambil', 'antar')),
  needed_on TEXT NOT NULL CHECK (length(needed_on) = 10 AND date(needed_on, '+0 days') IS needed_on),
  notes TEXT CHECK (length(notes) <= 500),
  shipping_idr INTEGER CHECK (shipping_idr >= 0),
  adjustment_idr INTEGER NOT NULL DEFAULT 0, -- perubahan harga, terpisah dari koreksi kas
  adjustment_reason TEXT,
  final_amount_idr INTEGER CHECK (final_amount_idr > 0),
  deposit_due_idr INTEGER CHECK (deposit_due_idr IS NULL OR
    (final_amount_idr IS NOT NULL AND deposit_due_idr BETWEEN 0 AND final_amount_idr)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  completed_at INTEGER,
  CHECK (adjustment_idr = 0 OR length(trim(coalesce(adjustment_reason, ''))) > 0),
  CHECK (status NOT IN ('confirmed', 'preparing', 'ready', 'completed') OR final_amount_idr IS NOT NULL),
  CHECK ((status = 'completed') = (completed_at IS NOT NULL))
) STRICT;
CREATE INDEX order_queue ON orders(status, needed_on);
CREATE INDEX order_history ON orders(created_at);
CREATE INDEX completed_orders ON orders(completed_at) WHERE status = 'completed';

CREATE TRIGGER start_requested BEFORE INSERT ON orders
WHEN NEW.status <> 'requested'
BEGIN
  SELECT RAISE(ABORT, 'Pesanan harus dimulai sebagai permintaan');
END;

-- Guard ini berjalan di dalam transaksi yang sama dengan item dan peristiwa awal.
-- Katalog atau ketentuan bisa berubah sejak aplikasi membaca harga.
CREATE TRIGGER require_current_revision BEFORE INSERT ON orders
WHEN NOT EXISTS (
  SELECT 1 FROM site_settings WHERE id = 'public'
    AND catalog_version = NEW.catalog_version AND policy_version = NEW.policy_version
)
BEGIN
  SELECT RAISE(ABORT, 'STALE_ORDER_CATALOG');
END;

-- Ikuti diagram transaksi.md. Pembaruan versi saja tidak mengubah status.
CREATE TRIGGER allow_order_transition BEFORE UPDATE OF status ON orders
WHEN NEW.status <> OLD.status AND NOT (
     (OLD.status = 'requested' AND NEW.status IN ('confirmed', 'rejected', 'expired', 'cancelled'))
  OR (OLD.status = 'confirmed' AND NEW.status IN ('preparing', 'cancelled'))
  OR (OLD.status = 'preparing' AND NEW.status IN ('ready', 'cancelled'))
  OR (OLD.status = 'ready' AND NEW.status IN ('completed', 'cancelled'))
)
BEGIN
  SELECT RAISE(ABORT, 'Perubahan status tidak diizinkan');
END;

-- Pertahankan snapshot awal. Isi resolved_* hanya ketika harga/ukuran disepakati.
CREATE TABLE order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  variant_id TEXT NOT NULL REFERENCES product_variants(id),
  product_name TEXT NOT NULL,
  size TEXT NOT NULL CHECK (size IN ('kecil', 'medium', 'besar', 'pending')),
  volume_ml INTEGER CHECK (volume_ml > 0),
  unit_price_idr INTEGER CHECK (unit_price_idr > 0),
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 9999),
  resolved_size TEXT CHECK (resolved_size IN ('kecil', 'medium', 'besar')),
  resolved_unit_price_idr INTEGER CHECK (resolved_unit_price_idr > 0),
  UNIQUE (order_id, variant_id),
  CHECK ((size = 'pending' AND volume_ml IS NULL AND unit_price_idr IS NULL)
      OR (size <> 'pending' AND volume_ml IS NOT NULL AND unit_price_idr IS NOT NULL))
) STRICT;
CREATE TRIGGER preserve_item_snapshot
BEFORE UPDATE OF order_id, variant_id, product_name, size, volume_ml, unit_price_idr, qty ON order_items
BEGIN
  SELECT RAISE(ABORT, 'Rincian awal pesanan harus tetap utuh');
END;

-- Cegah harga usang, perubahan publikasi, dan varian yang sudah diarsipkan.
-- IS membandingkan NULL pada baris dengan harga dan ukuran tertunda.
CREATE TRIGGER require_published_variant BEFORE INSERT ON order_items
WHEN NOT EXISTS (
  SELECT 1 FROM product_variants AS v JOIN products AS p ON p.id = v.product_id
  WHERE v.id = NEW.variant_id AND v.archived_at IS NULL
    AND p.published_at <= unixepoch() AND p.archived_at IS NULL
    AND p.name = NEW.product_name AND v.size = NEW.size
    AND v.volume_ml IS NEW.volume_ml AND v.unit_price_idr IS NEW.unit_price_idr
)
BEGIN
  SELECT RAISE(ABORT, 'STALE_ORDER_CATALOG');
END;

-- Pada perintah admin, kirim version = versi_yang_dibaca + 1, bukan version = version + 1.
-- Versi usang harus menggagalkan seluruh batch, termasuk pencatatan uang dan audit.
CREATE TRIGGER require_next_version BEFORE UPDATE ON orders
WHEN NEW.version <> OLD.version + 1
BEGIN
  SELECT RAISE(ABORT, 'Versi pesanan sudah berubah');
END;

-- Konfirmasi baru boleh terjadi setelah harga, ukuran dan ongkir jelas.
CREATE TRIGGER check_confirmation BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'confirmed' AND OLD.status = 'requested'
BEGIN
  SELECT RAISE(ABORT, 'Rincian atau total belum sesuai')
  WHERE NEW.shipping_idr IS NULL OR EXISTS (
    SELECT 1 FROM order_items WHERE order_id = NEW.id AND size = 'pending'
      AND (resolved_size IS NULL OR resolved_unit_price_idr IS NULL)
  ) OR NEW.final_amount_idr IS NOT (
    SELECT sum(qty * coalesce(resolved_unit_price_idr, unit_price_idr))
      + NEW.shipping_idr + NEW.adjustment_idr FROM order_items WHERE order_id = NEW.id
  );
END;

CREATE TABLE order_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN
    ('requested', 'confirmed', 'preparing', 'ready', 'completed', 'rejected', 'cancelled', 'expired')),
  actor_id TEXT REFERENCES admins(id),
  reason TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (order_id, version),
  CHECK (actor_id IS NOT NULL OR status IN ('requested', 'expired')),
  CHECK (status NOT IN ('cancelled', 'rejected') OR length(trim(coalesce(reason, ''))) > 0)
) STRICT;

-- Hanya mutasi merchant yang sudah diverifikasi. Satu baris per penerimaan,
-- pengembalian nyata atau koreksi pencatatan. Pembatalan tidak menghapus kas.
CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  type TEXT NOT NULL CHECK (type IN ('deposit', 'settlement', 'refund', 'adjustment')),
  amount_idr INTEGER NOT NULL CHECK (amount_idr <> 0),
  merchant_reference TEXT UNIQUE CHECK (length(trim(merchant_reference)) > 0),
  related_payment_id TEXT CHECK (related_payment_id <> id),
  reason TEXT,
  actor_id TEXT NOT NULL REFERENCES admins(id),
  paid_at INTEGER NOT NULL,
  recorded_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (order_id, id),
  FOREIGN KEY (order_id, related_payment_id) REFERENCES payments(order_id, id),
  CHECK ((type IN ('deposit', 'settlement') AND amount_idr > 0
          AND merchant_reference IS NOT NULL AND related_payment_id IS NULL)
     OR (type IN ('refund', 'adjustment') AND related_payment_id IS NOT NULL
          AND length(trim(coalesce(reason, ''))) > 0 AND (type <> 'refund' OR amount_idr < 0)))
) STRICT;
CREATE INDEX payment_period ON payments(paid_at);
-- Koreksi dan pengembalian tetap dapat dicatat setelah pembatalan.
CREATE TRIGGER require_confirmed_receipt BEFORE INSERT ON payments
WHEN NEW.type IN ('deposit', 'settlement') AND NOT EXISTS (
  SELECT 1 FROM orders WHERE id = NEW.order_id
    AND status IN ('confirmed', 'preparing', 'ready', 'completed')
)
BEGIN
  SELECT RAISE(ABORT, 'Status pesanan tidak menerima pembayaran');
END;

-- SQLite REPLACE bisa menghapus baris lama tanpa memicu trigger DELETE.
CREATE TRIGGER no_payment_replacement BEFORE INSERT ON payments
WHEN EXISTS (SELECT 1 FROM payments WHERE id = NEW.id OR merchant_reference = NEW.merchant_reference)
BEGIN
  SELECT RAISE(ABORT, 'ID atau merchant_reference sudah tercatat');
END;
CREATE TRIGGER no_payment_edit BEFORE UPDATE ON payments
BEGIN
  SELECT RAISE(ABORT, 'Buat entri koreksi');
END;
CREATE TRIGGER no_payment_delete BEFORE DELETE ON payments
BEGIN
  SELECT RAISE(ABORT, 'Riwayat pembayaran harus tetap utuh');
END;

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES admins(id),
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;

-- Hitung kas per pesanan dahulu. Hindari perkalian baris item dengan pembayaran.
CREATE VIEW order_balances AS
WITH balances AS (
  SELECT o.id AS order_id, o.status, o.final_amount_idr,
         coalesce(sum(p.amount_idr), 0) AS net_paid_idr
  FROM orders o LEFT JOIN payments p ON p.order_id = o.id
  GROUP BY o.id, o.status, o.final_amount_idr
)
SELECT *,
  CASE WHEN status NOT IN ('cancelled', 'rejected', 'expired')
       THEN final_amount_idr - net_paid_idr END AS balance_idr,
  CASE WHEN net_paid_idr < 0 OR net_paid_idr > final_amount_idr THEN 'review'
       WHEN final_amount_idr IS NULL THEN 'pending_total'
       WHEN net_paid_idr = 0 THEN 'unpaid'
       WHEN net_paid_idr = final_amount_idr THEN 'paid'
       ELSE 'partial' END AS payment_status
FROM balances;

-- Nilai pesanan selesai (termasuk ongkir) berbeda dari arus kas.
CREATE VIEW monthly_sales AS
SELECT strftime('%Y-%m', completed_at, 'unixepoch', '+7 hours') AS month_wib,
       count(*) AS completed_orders, sum(final_amount_idr) AS sales_idr
FROM orders WHERE status = 'completed' GROUP BY month_wib;

-- Pengembalian bernilai negatif. Bulan kas mengikuti tanggal mutasi merchant.
CREATE VIEW monthly_cashflow AS
SELECT strftime('%Y-%m', paid_at, 'unixepoch', '+7 hours') AS month_wib,
       sum(CASE WHEN type IN ('deposit', 'settlement') THEN amount_idr ELSE 0 END) AS received_idr,
       sum(CASE WHEN type = 'refund' THEN amount_idr ELSE 0 END) AS refunds_idr,
       sum(CASE WHEN type = 'adjustment' THEN amount_idr ELSE 0 END) AS adjustments_idr,
       sum(amount_idr) AS net_cash_idr
FROM payments GROUP BY month_wib;
