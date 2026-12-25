# Dapoer Ibu17 · Es Teh Kemuning

[![Pemeriksaan aplikasi](https://github.com/damhacker04/es-teh-kemuning/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/damhacker04/es-teh-kemuning/actions/workflows/ci.yml)

Pelanggan menyusun pesanan, menyimpan permintaan dan menerima kode untuk konfirmasi lewat WhatsApp. Pengelola mencari kode yang sama di dasbor. Aplikasi masih dalam pengembangan dan bisa dicoba dengan data lokal.

[Kode aplikasi](web/) · [Arsitektur](docs/arsitektur.md) · [Aturan transaksi](docs/transaksi.md) · [Operasi](docs/pemeliharaan.md) · [Keamanan](.github/SECURITY.md)

Satu Cloudflare Worker melayani dua host dengan rute terpisah per peran. Astro dan TypeScript menangani antarmuka. Hono dan Zod memvalidasi permintaan, lalu D1 mencatat pesanan beserta riwayatnya. Lihat [migrasi database](web/migrations/) untuk skema lengkap.

## Menjalankan aplikasi di komputer sendiri

Gunakan Node.js 24 dan npm 11. Buka terminal di akar repositori. Tidak perlu akun Cloudflare untuk mencoba alur lokal.

```shell
cd web
npm ci
npm run dev
```

Perintah terakhir menerapkan migrasi lokal yang belum dijalankan, menambahkan pemilik untuk pengembangan, membangun halaman Astro, lalu menjalankan Wrangler di port 8787. Jangan tukar kedua nama host di bawah ini.

| Pengguna | Alamat | Yang bisa dicoba |
|---|---|---|
| Pelanggan | [localhost:8787](http://localhost:8787/) | Pilih rasa, buka formulir, ubah keranjang, tinjau dan simpan permintaan. |
| Om Agus | [127.0.0.1:8787](http://127.0.0.1:8787/) | Pilih **Masuk sebagai pemilik lokal**. Kelola produk, harga, foto, promo dan [pesanan](docs/pesanan.md). [Catat pembayaran QRIS](docs/pembayaran.md), [masukkan biaya dan periksa laporan](docs/laporan.md). Pilih **Keluar** untuk menutup sesi. |

Sesi simulasi berlaku satu jam dan dapat berakhir lebih awal jika Worker lokal dimulai ulang. Sesi ini hanya untuk data fiktif pada komputer pengembang. [Panduan akses pemilik](docs/operasi-pemilik.md) memuat pengaturan Google dan MFA di Cloudflare Access, pendaftaran pemilik serta pencabutan sesi di lingkungan terpisah.

Untuk menguji kedua sisi, pilih **Es Teh Hijau**, ukuran Medium, 50 cup untuk acara dan tanggal besok. Periksa subtotal Rp250.000, simpan sekali, lalu salin kode ke menu **Pesanan** milik Om Agus. Permintaan baru menunggu konfirmasi dan belum masuk penjualan.

Gunakan data fiktif. Wrangler menyimpan data pengembangan di `web/.wrangler/state/`. Menjalankan ulang `npm run dev` mempertahankan pesanan. Hentikan server dengan Ctrl+C. Jalankan kembali setelah mengubah UI. `npm run dev:ui` hanya menjalankan Astro dengan pembaruan otomatis tanpa API dan pemisahan host.

## Cakupan aplikasi dan API

[Website pelanggan](docs/pelanggan.md) · [Animasi dan gelas 3D](docs/animasi.md) · [Petunjuk backend, sesi, migrasi dan media](docs/backend.md) · [Panduan pengelolaan produk](docs/produk.md) · [API katalog dan konten](docs/api-management.md) · [Pesanan](docs/api-orders.md) · [Pembayaran dan laporan](docs/api-finance.md)

- **Pelanggan** — Beranda, keranjang per tab, tinjauan, penyimpanan, salin kode dan ringkasan, FAQ serta halaman bantuan. Astro, TypeScript strict dan CSS. Three.js dan GSAP hanya dimuat saat dibutuhkan di Beranda. Enam rasa dalam data awal masih menunggu harga. Setelah nomor toko dikonfigurasi, pelanggan bisa menghubungi toko dan mengirim kode sesudah permintaan tersimpan.
- **Admin** — [Produk & harga](http://127.0.0.1:8787/produk), [Media](http://127.0.0.1:8787/media) dan [Promo](http://127.0.0.1:8787/promo) terhubung ke API. Terbitkan profil, kontak dan jam lewat [Pengaturan](http://127.0.0.1:8787/pengaturan). Tinjau minimum cup, DP, tenggat dan FAQ di [Ketentuan](http://127.0.0.1:8787/ketentuan). Dasbor menampilkan antrean dan kas bersih hari ini.
- **Laporan** — [Laporan penjualan](http://127.0.0.1:8787/laporan) memisahkan omzet, kas masuk, pengembalian, koreksi, biaya operasional dan estimasi laba. Grafik dan CSV mengikuti pilihan hari, bulan atau tahun WIB. Terapkan migrasi `0012_operating_expenses.sql` sebelum memperbarui Worker.
- **Pesanan** — server menghitung ulang harga, memeriksa revisi dan menyimpan rincian permintaan sekali per kunci operasi. API pemilik mencakup pesanan manual, konfirmasi, riwayat, pembatalan, pembayaran, koreksi dan pengembalian. Laporan memisahkan penjualan selesai, kas bersih dan tagihan.

## Menambahkan fitur

```text
web/
├── src/pages/ dan src/ui/       Halaman Astro dan interaksi di browser
├── src/contracts/               Validasi Zod untuk permintaan publik dan admin
├── src/modules/                 catalog, content, orders, payments, expenses, reports, identity
│   └── orders/
│       ├── domain/              Aturan keranjang, harga, tanggal dan status
│       ├── application/         Proses bisnis serta antarmuka penyimpanan
│       └── adapters/            Implementasi D1
├── src/server/http/             Rute Hono, pemisahan host dan izin
├── src/server/bootstrap.ts      Merangkai layanan dan implementasi konkret
├── src/shared/                  Perhitungan waktu WIB
├── migrations/                  Skema dan data awal berversi
└── tests/                       Unit, integrasi Workers dan Playwright
```

Mulai dari aturan domain beserta tesnya. Gunakan antarmuka kecil di lapisan aplikasi untuk layanan luar. Pasang implementasi lewat `bootstrap.ts`. Jaga domain bebas dari Hono, objek browser dan SQL. Lihat [penyimpanan permintaan](web/src/modules/orders/application/submit.ts) dan [adaptor D1](web/src/modules/orders/adapters/d1-orders.ts) sebagai contoh. Pemeriksaan impor dan siklus dijalankan oleh `npm run lint`.

Tambahkan perubahan skema sebagai migrasi bernomor berikutnya. Jangan ubah migrasi yang telah diterapkan. Jalankan `npm run db:local` untuk basis data pengembangan. [SQL referensi](docs/model-data.sql) mendokumentasikan model awal. Gunakan migrasi di `web/migrations/` saat menjalankan aplikasi.

## Pemeriksaan sebelum menggabungkan perubahan

Jalankan dari `web/`. Kosongkan port 8788 untuk Playwright. Tes peramban menyalakan server sendiri dengan data terpisah di `.wrangler/e2e/run-*/` untuk setiap eksekusi. Pengembangan di port 8787 dapat tetap berjalan. Selesaikan build sebelum menjalankan Playwright agar berkas tidak berubah di tengah tes.

```shell
npm audit --audit-level=high
node --test ../tests/model-data.test.mjs ../tests/public-files.test.mjs
npm run verify
npx playwright install chromium
npm run test:e2e
```

Jika Chrome sudah tersedia di Windows, lewati instalasi Chromium dan atur `$env:PW_CHANNEL = 'chrome'` di PowerShell sebelum menjalankan tes peramban.

- Untuk menjalankan seluruh rangkaian di atas setelah browser siap, gunakan `npm run security`. Lihat [cakupan pengujian tiga fase dan pemeriksaan sebelum rilis](docs/pengujian-keamanan.md).
- Untuk menjalankan seluruh integrasi Worker, build dan perjalanan browser, gunakan `npm run test:integration`. [Panduan integrasi dan E2E](docs/pengujian-integrasi.md) menjelaskan alur lintas fase, data pembanding, simulasi gangguan dan cara mengulang tes tertentu.
- `npm run test:security` memeriksa templat konfigurasi, hasil build dan pemulihan SQLite lokal. Perintah ini dijalankan otomatis sesudah build di dalam `npm run verify`.
- `npm run verify` memeriksa Astro, TypeScript, ESLint, batas modul, format, Vitest, operasi pemilik di SQLite dalam memori, [integrasi Workers](https://developers.cloudflare.com/workers/testing/vitest-integration/write-your-first-test/), build statis dan simulasi bundel Worker. Proses ini tidak menerbitkan aplikasi.
- `npm run format` merapikan kode. `npm run lighthouse` memeriksa Beranda saat server lokal aktif.
- [GitHub Actions](.github/workflows/ci.yml) menjalankan pemeriksaan pada pull request dan push ke `main`. Workflow hanya memiliki izin membaca isi repositori. CI memakai Chrome pada runner Linux.

Kerjakan perubahan pada cabang terpisah, perbarui cabang terhadap `main` dan buka pull request. Selesaikan percakapan review dan tunggu pemeriksaan `verify` lulus sebelum memilih squash atau rebase. Jangan sertakan data asli dalam contoh, log, tangkapan layar, maupun laporan masalah.

## Batas lingkungan dan persiapan rilis

1. `wrangler.local.jsonc` dan `src/server/local.ts` hanya untuk loopback. Identitas pemilik dan pemeriksaan bot disimulasikan. Jangan bagikan lewat tunnel, jangan terbitkan konfigurasi lokal, dan jangan jalankan `dev/owner.sql` di luar komputer pengembang.
2. Gunakan `wrangler.jsonc` sebagai templat untuk `wrangler.staging.jsonc` dan `wrangler.production.jsonc`. Pakai `src/server/worker.ts`, dua origin HTTPS berbeda tanpa garis miring akhir, D1, R2 privat dan pembatas permintaan terpisah per lingkungan. Pertahankan pemeriksaan Worker sebelum aset. Jangan sajikan `dist/` langsung sebagai situs publik.
3. Lindungi seluruh host admin dengan Cloudflare Access, akun Google yang diizinkan dan MFA. Isi `ACCESS_ISSUER` dan `ACCESS_AUD`. Daftarkan subjek pemilik terverifikasi sebagai admin aktif di D1. Worker [memeriksa token Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) dan status pemilik pada setiap permintaan admin.
4. Isi `TURNSTILE_SITE_KEY` dan simpan `TURNSTILE_SECRET_KEY` sebagai secret Worker untuk [verifikasi Turnstile di server](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/). Pastikan widget mengenali host pelanggan. Terbitkan antarmuka dan Worker dalam versi yang sama agar keduanya menggunakan tindakan `order_submit`. Jangan simpan token, rahasia atau data pelanggan di Git.
5. Pasang secret Worker `CSRF_SECRET` yang acak dan berbeda per lingkungan. Konfigurasikan waktu autentikasi tepercaya untuk perubahan kontak dan koreksi pembayaran sesuai [panduan sesi](docs/backend.md). Uji akun yang dicabut, permintaan berulang, pemulihan cadangan, kontak usaha, ketentuan dan informasi privasi bersama Om Agus.

Arsip desain, prototipe lama, keluaran build, database lokal dan konfigurasi privat dikecualikan dari Git. Aplikasi dapat dibangun tanpa direktori prototipe.

## Penggunaan materi

Repositori ini dipublikasikan sebagai portofolio. Pemilik proyek belum menetapkan lisensi terbuka untuk kode aplikasi, merek, logo atau materi desain. Untuk penggunaan ulang, hubungi pemegang hak terkait. Lisensi font dan ikon pihak ketiga tercantum di [kredit aset](web/public/brand/CREDITS.txt).
