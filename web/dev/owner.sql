-- Hanya basis data lokal. Tidak dijalankan oleh migrasi deployment.
INSERT INTO admins(id, access_subject, display_name, role)
VALUES ('local-owner', 'local-only', 'Om Agus (lokal)', 'owner')
ON CONFLICT(id) DO NOTHING;
