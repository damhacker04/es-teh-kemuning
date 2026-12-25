# Pengujian keamanan tiga fase

Gunakan panduan ini untuk meninjau perubahan pada aplikasi Dapoer Ibu17 sebelum rilis. Pengujian otomatis menggunakan data fiktif, Worker lokal, D1 dan R2 simulasi. Hasilnya berlaku untuk versi kode yang diuji. Konfigurasi akun Cloudflare, domain dan layanan merchant asli memerlukan verifikasi tersendiri.

## Menjalankan seluruh pemeriksaan

Gunakan Node.js 24 dan npm 11 dari direktori `web/`. Di PowerShell dengan Chrome terpasang, jalankan

```powershell
npm ci
$env:PW_CHANNEL = 'chrome'
npm run security
```

Untuk Chromium bawaan Playwright, jalankan `npx playwright install chromium` dan biarkan `PW_CHANNEL` kosong. Sisakan port 8788 untuk server tes. Jangan ubah hasil build selama pengujian browser.

1. Audit dependensi memeriksa laporan npm untuk lockfile. Ambang kegagalan CI adalah tingkat tinggi. Tinjau juga peringatan lain yang muncul.
2. Tes dari direktori akar memeriksa model referensi dan daftar berkas yang dilacak Git. Pastikan berkas baru yang hendak diterbitkan sudah masuk daftar tersebut.
3. `npm run verify` memeriksa tipe, lint, arsitektur dan format, lalu menjalankan tes unit, operasi pemilik, integrasi Worker, build, `test:security` dan simulasi bundel Worker.
4. Playwright menjalankan skenario desktop dan simulasi layar HP. Setiap eksekusi memakai data baru di `.wrangler/e2e/`. CI mengerjakan tahapan yang sama dalam [langkah terpisah](../.github/workflows/ci.yml).

Untuk mengulang pemeriksaan templat, artefak dan pemulihan saja, jalankan `npm run build` lalu `npm run test:security`. Jangan gunakan basis data, foto, kredensial, mutasi merchant atau catatan pelanggan asli dalam tes. Laporkan temuan sensitif melalui [jalur privat](../.github/SECURITY.md).

## Matriks pemeriksaan

| Fase | Hasil yang harus dipenuhi | Bukti pengujian |
|---|---|---|
| 1 · Situs pelanggan | Harga dan aturan berasal dari server. Pengiriman berulang dengan kunci yang sama menghasilkan satu pesanan. Verifikasi yang gagal atau tidak tersedia tidak membuat pesanan. | [Batas HTTP](../web/tests/integration/http.test.ts) · [Verifikasi pesanan](../web/tests/integration/order-verification.test.ts) · [Alur pelanggan](../web/tests/e2e/order-flow.spec.ts) |
| 1 · Privasi | Nama, promo dan catatan tampil sebagai teks. Tab menyimpan draf minimal tanpa catatan. Tujuan WhatsApp mengikuti kontak terbit. Pesan hanya membawa ringkasan yang diizinkan. | [Browser](../web/tests/e2e/security-controls.spec.ts) · [Pesanan dan WhatsApp](../web/tests/e2e/order-flow.spec.ts) |
| 2 · Identitas dan izin | Hanya pemilik aktif yang memperoleh izin. Sesi yang dicabut berhenti berlaku. Perubahan memerlukan token CSRF. Koreksi nominal dan perubahan kontak memerlukan autentikasi terbaru. Logout membersihkan tampilan privat di tab lain. | [Identitas](../web/tests/unit/cloudflare-access.test.ts) · [Izin](../web/tests/integration/route-permissions.test.ts) · [Pencabutan](../web/tests/integration/access.test.ts) · [Sesi browser](../web/tests/e2e/session.spec.ts) |
| 2 · Katalog dan media | Perubahan versi tidak menimpa harga lama. Foto melewati validasi dan pengodean ulang. Publik hanya dapat mengambil foto yang masih terkait produk terbit atau promo aktif. | [Pengelolaan](../web/tests/integration/management.test.ts) · [Media](../web/tests/integration/security-media.test.ts) |
| 3 · Pesanan dan kas | Peralihan status, pembayaran, koreksi, pengembalian dan pembatalan biaya mengikuti aturan domain. Pencatatan berulang tidak menggandakan mutasi. Kegagalan audit membatalkan perubahan terkait. | [Pesanan](../web/tests/integration/order-management.test.ts) · [Pembayaran](../web/tests/integration/finance.test.ts) · [Biaya](../web/tests/integration/expenses.test.ts) |
| 3 · Laporan | Bukti pelanggan, ringkasan penjualan, laporan gabungan dan audit tidak memuat catatan pribadi atau referensi merchant. Rincian mutasi pemilik memuat referensi untuk rekonsiliasi. CSV mengikuti periode dan tidak memuat catatan pribadi. | [Privasi transaksi](../web/tests/integration/finance-privacy.test.ts) · [Laporan](../web/tests/integration/reports.test.ts) · [Ekspor CSV](../web/tests/e2e/reports.spec.ts) |
| Semua fase | Templat rilis terpisah dari simulasi. Hanya berkas yang disetujui masuk ke build. Respons privat dan galat dilarang masuk cache. Gangguan D1, R2 dan aset menghasilkan pesan umum. | [Konfigurasi](../web/tests/config-security.test.mjs) · [Build](../web/tests/build-security.test.mjs) · [Respons HTTP](../web/tests/integration/response-policy.test.ts) |
| Semua fase | Migrasi mempertahankan transaksi lama. Salinan SQLite dapat dibuka kembali, relasinya valid, dan status pemilik serta saldo cocok dengan waktu pencadangan. | [Migrasi](../web/tests/integration/upgrade.test.ts) · [Pemulihan](../web/tests/recovery.test.mjs) |

## Menjaga cakupan saat kode berubah

- Kontrak izin mencakup 36 operasi API admin dalam 11 izin pemilik. Ada 19 operasi baca dan 17 operasi perubahan. Tes juga memeriksa metode `HEAD` untuk operasi baca. Saat menambah rute, perbarui [izin domain](../web/src/modules/identity/domain/permissions.ts), [otorisasi HTTP](../web/src/server/http/authorize.ts) dan kontrak pengujian. Login simulasi diperiksa [secara terpisah](../web/tests/integration/local-access.test.ts).
- [Kebijakan respons](../web/src/server/http/response-policy.ts) hanya mengizinkan skrip dan bingkai verifikasi eksternal di halaman pemesanan yang berhasil dimuat. Formulir login lokal menggunakan `same-origin` untuk referer. Respons lainnya menggunakan `no-referrer`. Periksa perilaku UI dan animasi setelah mengubah [CSP untuk Turnstile](https://developers.cloudflare.com/turnstile/reference/content-security-policy/).
- Setiap halaman atau jenis aset baru memerlukan peninjauan daftar build. Pemeriksaan penanda sensitif bersifat terbatas. Tinjau juga isi berkas yang ditambahkan, termasuk gambar dan metadata, sebelum mengirim ke repositori publik.

## Verifikasi tersisa sebelum produksi

Lakukan di lingkungan staging terisolasi dengan akun uji resmi. Simpan bukti tersanitasi dan identitas versi yang diuji secara privat.

- [ ] Pastikan HTTPS aktif pada dua host yang berbeda, Worker memeriksa permintaan sebelum aset, bucket foto privat dan konfigurasi simulasi tidak digunakan. Cocokkan header yang diterima browser setelah melewati jaringan Cloudflare.
- [ ] Uji [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/), MFA, waktu autentikasi, pencabutan sesi dan pergantian akun di perangkat bersama sesuai [panduan pemilik](operasi-pemilik.md).
- [ ] Uji pemesanan melalui widget resmi dan [Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) pada host staging. Cocokkan tindakan `order_submit`, status tersimpan dan kode pesanan. Periksa konfigurasi pembatas permintaan dan alur ulang saat verifikasi belum selesai.
- [ ] Cocokkan penerimaan, pengembalian, biaya dan ekspor dengan catatan pembanding bersama pemilik. Pencatatan QRIS tetap memerlukan konfirmasi manual. Pengujian aplikasi tidak memindahkan dana.
- [ ] Uji pemulihan D1 dan foto R2 ke tujuan terpisah. Cocokkan saldo, status akun dan pencabutan akses terbaru sebelum mengizinkan penulisan kembali. Periksa retensi, peringatan kegagalan dan pembatasan akses ke log serta cadangan sesuai [panduan operasi](pemeliharaan.md).
