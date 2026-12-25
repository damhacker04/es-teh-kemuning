-- Kredensial admin dan nomor WhatsApp tidak ikut disemai.
-- Nomor kosong menandai kontak belum dikonfigurasi. Jangan buat tautan untuk nilai ini.
INSERT INTO site_settings (id, name, whatsapp_number, content_json, policies_json)
VALUES (
  'public', 'Dapoer Ibu17', '',
  '{"timeZone":"Asia/Jakarta","opensAt":"08:00","closesAt":"17:30","orderCutoff":"15:00","location":null}',
  '{"minimumMedium":50,"depositPercent":50,"settlementDaysBefore":1,"leadDaysFor50":1,"leadDays51To200":null,"leadDaysOver200":7,"specialPriceAboveMedium":200}'
);

INSERT INTO products (id, slug, name, display_order, published_at) VALUES
  ('original', 'original', 'Es Teh Original', 1, unixepoch()),
  ('hijau', 'hijau', 'Es Teh Hijau', 2, unixepoch()),
  ('original-kampul', 'original-kampul', 'Es Teh Original Kampul', 3, unixepoch()),
  ('hijau-kampul', 'hijau-kampul', 'Es Teh Hijau Kampul', 4, unixepoch()),
  ('leci', 'leci', 'Es Teh Leci', 5, unixepoch()),
  ('apel', 'apel', 'Es Teh Apel', 6, unixepoch()),
  ('jasmine', 'jasmine', 'Es Teh Jasmine', 7, unixepoch()),
  ('blackcurrant', 'blackcurrant', 'Es Teh Blackcurrant', 8, unixepoch());

INSERT INTO product_variants (id, product_id, size, volume_ml, unit_price_idr) VALUES
  ('original-kecil', 'original', 'kecil', 480, 3000),
  ('original-medium', 'original', 'medium', 540, 5000),
  ('original-besar', 'original', 'besar', 660, 7000),
  ('hijau-kecil', 'hijau', 'kecil', 480, 3000),
  ('hijau-medium', 'hijau', 'medium', 540, 5000),
  ('hijau-besar', 'hijau', 'besar', 660, 7000),
  ('original-kampul-pending', 'original-kampul', 'pending', NULL, NULL),
  ('hijau-kampul-pending', 'hijau-kampul', 'pending', NULL, NULL),
  ('leci-pending', 'leci', 'pending', NULL, NULL),
  ('apel-pending', 'apel', 'pending', NULL, NULL),
  ('jasmine-pending', 'jasmine', 'pending', NULL, NULL),
  ('blackcurrant-pending', 'blackcurrant', 'pending', NULL, NULL);
