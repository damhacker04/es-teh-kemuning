-- Versi formulir terpisah dari revisi bersama yang diperiksa ketika pelanggan menyimpan.
ALTER TABLE products ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0);
ALTER TABLE promotions ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0);
ALTER TABLE site_settings ADD COLUMN settings_version INTEGER NOT NULL DEFAULT 1 CHECK (settings_version > 0);
UPDATE site_settings SET content_json = json_insert(content_json, '$.faq', json('[]'))
WHERE id = 'public';

CREATE INDEX active_products_order ON products(display_order, id) WHERE archived_at IS NULL;
CREATE INDEX active_promotions_schedule ON promotions(starts_at DESC, ends_at) WHERE archived_at IS NULL;

-- Pemeriksaan berlangsung dalam batch yang sama dengan penautan foto. Referensi
-- tidak boleh diarahkan ke objek yang telah diarsipkan oleh tab admin lain.
CREATE TRIGGER product_photo_insert BEFORE INSERT ON products
WHEN NEW.photo_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM media WHERE id = NEW.photo_id AND archived_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'UNAVAILABLE_PHOTO');
END;
CREATE TRIGGER product_photo_update BEFORE UPDATE OF photo_id ON products
WHEN NEW.photo_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM media WHERE id = NEW.photo_id AND archived_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'UNAVAILABLE_PHOTO');
END;
CREATE TRIGGER promotion_photo_insert BEFORE INSERT ON promotions
WHEN NEW.photo_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM media WHERE id = NEW.photo_id AND archived_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'UNAVAILABLE_PHOTO');
END;
CREATE TRIGGER promotion_photo_update BEFORE UPDATE OF photo_id ON promotions
WHEN NEW.photo_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM media WHERE id = NEW.photo_id AND archived_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'UNAVAILABLE_PHOTO');
END;
