# Backend Dapoer Ibu17

[Menjalankan aplikasi](../README.md) · [Katalog dan konten](api-management.md) · [Pesanan](api-orders.md) · [Pembayaran dan laporan](api-finance.md)

## Batas sistem

Browser pelanggan dan pemilik memakai host terpisah. Worker memeriksa origin, autentikasi dan hak akses sebelum melayani rute admin, termasuk berkas HTML. Hono memilih handler, Zod memvalidasi data, layanan aplikasi memanggil aturan domain dan adaptor D1 atau R2. [Bootstrap](../web/src/server/bootstrap.ts) merangkai implementasi dan waktu WIB.

| Host | Rute | Fungsi |
|---|---|---|
| Publik | `GET /api/storefront` | Produk, foto, harga, jadwal, aturan, FAQ, promo aktif dan dua revisi |
| Publik | `GET /api/media/:id` | Foto yang masih terhubung ke produk terbit atau promo aktif |
| Publik | `POST /api/orders?summary=1` | Permintaan baru, kode dan ringkasan dari data tersimpan |
| Admin | `GET /api/session` | Pemilik, izin, penanda lokal, waktu server, token CSRF dan waktu kedaluwarsa |
| Admin | `POST /api/auth/logout` | Mencabut sesi di D1 lalu mengembalikan tujuan keluar yang tetap |
| Admin | `GET /api/dashboard` | Antrean aktif, jumlah permintaan, pesanan hari ini, kas bersih, DP tertunda dan pelunasan jatuh tempo |
| Admin | `/api/products`, `/api/promotions`, `/api/settings`, `/api/policies` | Pengelolaan toko dan revisi publik |
| Admin | `/api/media`, `/api/media/:id` | Perpustakaan foto privat |
| Admin | `/api/orders`, `/api/orders/catalog`, `/api/orders/:id`, `/confirm`, `/transitions` | Daftar, katalog untuk pesanan manual dan pemenuhan. Dua jalur terakhir mengikuti ID pesanan |
| Admin | `/api/orders/:id/payments`, `/api/reports/*` | Riwayat penerimaan, pengembalian, koreksi dan rekonsiliasi |
| Admin | `/api/expenses`, `/api/expenses/:id/void` | Pencatatan, daftar dan pembatalan pengeluaran operasional |

[Kebijakan respons HTTP](../web/src/server/http/response-policy.ts) berlaku untuk halaman, aset, API, pengalihan dan galat. Seluruh respons admin, respons API selain foto publik serta galat memakai `private, no-store`. Hanya halaman pemesanan pelanggan yang berhasil dimuat mengizinkan skrip dan bingkai verifikasi eksternal. Lihat [bukti pengujian](pengujian-keamanan.md).

Dasbor memprioritaskan pesanan aktif yang harus disiapkan hari ini atau sudah lewat tanggalnya. `depositPending` dan `settlementDue` dapat mencakup pesanan yang sama. Yang kedua dihitung dari tanggal kebutuhan dikurangi masa pelunasan acara pada revisi yang disepakati. Kas bersih hari ini mencakup pengembalian dan koreksi bertanda. Daftar lengkap tersedia melalui API pesanan berpaginasi.

## Sesi dan operasi tulis

[Panduan akun dan MFA](operasi-pemilik.md) menjelaskan konfigurasi Access dan cara mencabut akses. Di lokal saja, buka `/login`. Formulir mengirim POST ke `/api/auth/login` dari origin admin. Worker membuat cookie HttpOnly, SameSite Strict, khusus host dengan masa satu jam. Tujuan setelah masuk terbatas pada halaman dasbor yang dikenal. Pada deployment, login ditangani Cloudflare Access dan Worker memeriksa JWT dari header `Cf-Access-Jwt-Assertion`. Server tidak menerima kata sandi atau peran dari browser.

Hanya peran `owner` yang tersedia. [Daftar izin](../web/src/modules/identity/domain/permissions.ts) menentukan operasi sesi, ringkasan dasbor, baca dan tulis toko, pesanan, pembayaran dan pengeluaran serta baca laporan. [Pemetaan metode dan jalur](../web/src/server/http/authorize.ts) menolak jalur API admin yang belum terdaftar. Saat menambah endpoint, perbarui juga [kontrak izin](../web/tests/integration/route-permissions.test.ts).

1. Buka host admin. Di produksi lindungi semua jalurnya dengan Cloudflare Access dan MFA. Cocokkan penerbit, audiens dan subjek token dengan akun pemilik yang masih aktif di D1. Jangan menerima ID pelaku dari isi permintaan.
2. Sediakan `CSRF_SECRET` per lingkungan dari setidaknya 32 byte acak yang dikodekan sebagai teks. Gunakan pengelola secret Worker. Lingkungan lokal membuat kunci sementara ketika proses dimulai.
3. Ambil `csrfToken` dari `GET /api/session`. Simpan di memori halaman. Kirim melalui header `X-CSRF-Token` dari origin admin yang sama untuk setiap POST, PATCH dan DELETE setelah masuk. Token berlaku maksimal 30 menit dan terikat pada pemilik, host dan sesi. `expiresAt` membatasi CSRF, `sessionExpiresAt` membatasi sesi, dan `serverTime` menjadi acuan jam. Ketiganya dalam detik Unix. Muat sesi baru saat token berubah atau kedaluwarsa. Jangan memasukkan token ke URL atau log. Lihat [panduan CSRF OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
4. Perubahan nomor dan koreksi pembayaran memerlukan bukti login dalam 10 menit terakhir. Worker hanya memakai waktu autentikasi numerik bertanda tangan dalam `auth_time` atau `custom.auth_time`. Waktu penerbitan JWT sendiri tidak cukup. [Cloudflare menjelaskan cara meneruskan klaim khusus](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/). Uji dengan penyedia identitas yang dipilih sebelum rilis. Jika klaim tidak ada, operasi sensitif ditolak dengan 403. Di loopback, identitas dan waktu login disimulasikan.
5. Gunakan JSON hingga 64 KiB untuk permintaan admin selain unggah foto. Batas permintaan pelanggan 16 KiB dan 100 baris sebelum penggabungan. Pesanan dan pencatatan uang membutuhkan UUID v4 stabil di header `Idempotency-Key`. Jangan menerbitkan kunci baru saat hasil simpan belum jelas.
6. Untuk mengubah data, kirim versi yang dibaca. D1 menerapkan perubahan, pemeriksaan jumlah baris, audit dan riwayat dalam [satu batch](https://developers.cloudflare.com/d1/worker-api/d1-database/). Saat terjadi konflik versi, ambil detail terbaru dan minta pemilik meninjau ulang.
7. Untuk keluar, kirim `POST /api/auth/logout` dengan JSON `{}` dan token CSRF. Server menyimpan sidik sesi di D1 sampai kedaluwarsa dan pembersihan harian. Browser menutup tampilan privat dan berpindah ke `/login` di lokal atau `/cdn-cgi/access/logout` di host admin. [Logout Access](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/) dapat mengakhiri sesi aplikasi Access lain. Pastikan logout penyedia identitas juga sesuai kebutuhan perangkat bersama.

| Status HTTP | Tindakan klien |
|---|---|
| 200 atau 201 | Tampilkan hasil. Respons 200 juga dipakai pada pengulangan yang identik. |
| 400, 413, 415, 422 | Perbaiki format, ukuran, tipe atau isi permintaan. |
| 401 atau 403 | Periksa sesi, izin, verifikasi atau origin. Masuk kembali jika dibutuhkan. |
| 404 atau 405 | Periksa host, metode dan ketersediaan data. |
| 409 | Periksa revisi, status, referensi merchant atau kunci operasi sebelum mengirim ulang. |
| 429 atau 503 | Tunda percobaan. Jika respons tidak pasti, ulangi niat awal memakai kunci yang sama. |

## Foto

- `POST /api/media` menerima satu foto sebagai badan biner dengan `Content-Type` asli PNG, JPEG atau WebP. Batasi hingga 3 MiB, 2 juta piksel dan sisi 2048 piksel. Abaikan nama asli. Server memeriksa header dan dimensi, mendekode dan mengodekan ulang piksel ke WebP sebelum disimpan. Lihat [panduan unggahan OWASP](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
- Simpan ID dari respons. `GET /api/media?page=1&limit=20` mengembalikan foto aktif, penanda keterkaitan dan `hasMore`. Batas 50 per halaman. `GET /api/media/:id` pada host admin menampilkan pratinjau privat.
- Pasang `photoId` pada produk atau promo dan terbitkan. Untuk menggantinya, unggah foto baru dahulu. Perubahan produk yang gagal tidak melepaskan foto lama.
- Lepaskan foto dari seluruh produk atau promo, termasuk draf, sebelum `DELETE /api/media/:id` dengan badan `{"version":1}`. Operasi ini mengarsipkan foto dan menutup akses. Salinan R2 privat dipertahankan sampai kebijakan retensi disetujui. Cache foto publik sebelumnya berlaku maksimum 60 detik.
- D1 menyimpan reservasi sebelum penulisan R2. Reservasi kedaluwarsa setelah satu jam. Tugas harian pukul 02.15 WIB membersihkan maksimal 30 unggahan gagal yang berusia lebih dari 24 jam per eksekusi. Hanya objek tanpa referensi media yang dihapus. Ukur CPU dan memori saat uji staging dengan foto nyata sebelum membuka unggahan produksi.

## Migrasi dan pemeriksaan

Jalankan dari `web/`. `npm run db:local` menjalankan migrasi bernomor yang belum diterapkan dan memasang identitas lokal. `npm run test:workers` memakai basis data dan bucket pengujian yang terpisah. [Tes upgrade](../web/tests/integration/upgrade.test.ts) memulai dengan dua migrasi pertama, menyimpan data lama dan memastikan pelunasan tetap bisa dicatat setelah pembaruan.

| Migrasi | Perubahan |
|---|---|
| 0001–0002 | Skema awal dan katalog |
| 0003 | Pemeriksaan versi, audit pemilik dan reservasi foto |
| 0004 | Versi produk, promo, pengaturan dan keterkaitan foto |
| 0005 | Salinan kebijakan, tanggal kebutuhan awal, dasar DP dan riwayat pesanan |
| 0006 | Kunci operasi dan versi pembayaran, referensi merchant unik dan saldo per penerimaan |
| 0007 | Batas presisi laporan bulanan dan indeks antrean |
| 0008 | Integritas riwayat peristiwa, rincian awal dan waktu penyelesaian |
| 0009 | Batas pencabutan sesi, daftar sesi yang diakhiri dan riwayat perubahan akses |
| 0010 | Jeda harga per produk dan penolakan varian berharga yang sedang disembunyikan saat menyimpan pesanan |
| 0011 | Asal pesanan manual, jam permintaan dan jam kesepakatan dalam WIB. Data lama tetap dapat dibaca. |
| 0012 | Pengeluaran operasional, pembatalan dan riwayat perubahan untuk laporan kas. |

Sebelum menerapkan ke lingkungan yang sudah berisi transaksi, siapkan cadangan dan uji pemulihannya. Periksa referensi merchant yang hanya berbeda kapitalisasi atau spasi. Jika kueri berikut menghasilkan baris, selesaikan rekonsiliasi terlebih dahulu. Jangan menghapus catatan transaksi untuk melewati indeks unik.

```sql
SELECT upper(trim(merchant_reference)) AS normalized_ref, count(*) AS entries
FROM payments WHERE merchant_reference IS NOT NULL
GROUP BY upper(trim(merchant_reference)) HAVING count(*) > 1;
```

Verifikasi `PRAGMA foreign_key_check` tidak menghasilkan baris dan `PRAGMA quick_check` menghasilkan `ok`. Gunakan berkas staging atau produksi terpisah, tanpa `dev/owner.sql`. Penyediaan akun, migrasi jarak jauh, pengujian identitas asli, transaksi merchant dan penerapan produksi dilakukan terpisah dari pengujian lokal.
