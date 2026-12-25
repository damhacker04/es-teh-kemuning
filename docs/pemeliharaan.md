# Dapoer Ibu17 · Stack, biaya, keamanan dan operasi

Harga diperiksa 25 Desember 2026 WIB. [Arsitektur](arsitektur.md) · [Alur dan model transaksi](transaksi.md)

**Anggaran awal yang disarankan Rp26.400 per tahun** untuk satu domain `.my.id`. Asumsi satu usaha, satu pemilik, aset produk ringan, paket gratis mencukupi, cadangan pada media terpisah yang sudah dimiliki dan pemeliharaan mandiri. Ini estimasi operasional, bukan tagihan tetap atau janji biaya nol untuk semua skala.

## 1. Teknologi dan batas paket

| Bagian | Pilihan | Biaya dan batas penting |
|---|---|---|
| Web pelanggan dan admin | [Astro](https://developers.cloudflare.com/workers/framework-guides/web-apps/astro/), TypeScript strict, HTML semantik, CSS responsif. Situs statis dengan data publik dinamis. | Rp0 lisensi framework. Halaman publik dan dasbor memakai komponen bersama. |
| Visual | CSS, Web Animations API, [GSAP](https://gsap.com/pricing/) dan [Three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE). | Rp0 untuk penggunaan ini. Muat 3D hanya di Beranda. Pertahankan lisensi aset dan sumber. |
| API dan hosting | [Cloudflare Workers dan Static Assets](https://developers.cloudflare.com/workers/platform/pricing/), TypeScript, Hono untuk rute dan middleware, Zod untuk kontrak. | Free 100.000 permintaan Worker per hari dan 10 ms CPU per pemanggilan. Permintaan aset statis yang melewati Worker tanpa menjalankan fungsi gratis. Uji CPU API, unggahan dan laporan. |
| Database | [D1](https://developers.cloudflare.com/d1/platform/pricing/) dengan SQL berparameter dan migrasi versi. | Free 5 juta baris dibaca dan 100.000 baris ditulis per hari. [Batas](https://developers.cloudflare.com/d1/platform/limits/) 500 MB per database, total 5 GB per akun. Hitung indeks dan audit juga. |
| Foto | [R2 Standard](https://developers.cloudflare.com/r2/pricing/) privat dengan kunci objek berversi. | 10 GB-bulan, 1 juta operasi kelas A dan 10 juta operasi kelas B/bulan pada kuota gratis. Egress R2 gratis. Perlu [aktivasi langganan dan checkout](https://developers.cloudflare.com/r2/get-started/) serta metode pembayaran bila diminta. Kelebihan kuota dapat ditagihkan. |
| Identitas | [Cloudflare Access Free](https://www.cloudflare.com/plans/zero-trust-services/), [akun Google](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/google/) pemilik dan [MFA](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/independent-mfa/). | Rp0 untuk skenario satu pemilik. Tidak memerlukan Google Workspace atau layanan email untuk reset kata sandi aplikasi. |
| Pencegahan spam | [Turnstile Free](https://developers.cloudflare.com/turnstile/plans/), [validasi server](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) dan [pembatasan permintaan](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). | Turnstile Free hingga 20 widget dengan verifikasi tak terbatas. Request ke API tetap mengonsumsi kuota Worker. |
| Chat dan lokasi | [WhatsApp Click to Chat](https://faq.whatsapp.com/5913398998672934), [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) ketika titik disahkan. | Rp0 biaya API untuk tautan. Pengiriman chat tetap dilakukan pelanggan. |
| Pembayaran | QRIS merchant yang dimiliki usaha, diperiksa manual oleh Om Agus. | Tidak ada biaya langganan gateway dalam rancangan ini. MDR bergantung pada kategori merchant dan nominal. |
| Pengembangan | Node.js LTS, npm, TypeScript, Astro Check, ESLint, Prettier, Wrangler, Vitest, [Workers Vitest](https://developers.cloudflare.com/workers/testing/vitest-integration/), Playwright dan Lighthouse. | Rp0 biaya lisensi untuk tooling ini. Node dipakai untuk pengembangan dan build. Worker menjadi runtime API. |
| Rilis | Git, [GitHub Free privat](https://github.com/pricing), [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/). | Paket Free mencakup 3.000 menit build per bulan. Uji browser lokal atau dalam kuota CI yang tersedia. |
| Cadangan | [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/), ekspor SQL dan salinan foto terpisah. | Pemulihan D1 7 hari pada Free, 30 hari pada Paid. Cadangan di luar akun menggunakan kapasitas yang sudah dimiliki. Hitung tambahan bila perlu membeli media atau ruang. |

**Tahap pengembangan.** Satu proyek Workers melayani aset Astro dan API, sesuai [panduan Cloudflare untuk aplikasi baru](https://developers.cloudflare.com/pages/). Paket, simulasi layanan dan konfigurasi awal sudah tersedia untuk [pengembangan lokal](../README.md). Setelan `run_worker_first` saat ini meneruskan setiap permintaan aset melalui Worker untuk menjaga pemisahan host. Perhitungkan permintaan ini dalam kuota Workers. Akun, domain dan layanan produksi belum diaktifkan.

## 2. Anggaran

### Nama domain

Gunakan satu domain aktif di Cloudflare dengan host utama dan subdomain `admin`. [Cloudflare Access untuk host publik](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) membutuhkan domain dalam zona aktif untuk konfigurasi ini. [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) dapat dipakai untuk percobaan terpisah dengan data fiktif. Gunakan domain usaha untuk produksi.

Contoh harga [HostNesia Indonesia](https://client.hostnesia.id/index.php?rp=/domain/pricing), dengan asumsi tarif tetap. Biaya subdomain admin tidak dihitung sebagai pembelian domain kedua.

| Alamat | Tahun pertama | Perpanjangan per tahun | Cadangan per bulan | Total 3 tahun jika tarif tetap |
|---|---:|---:|---:|---:|
| `.my.id` | Rp26.400 | Rp26.400 | Rp2.200 | Rp79.200 |
| `.com` | Rp195.000 | Rp246.000 | Rp20.500 | Rp687.000 |
| `.id` | Rp252.000 | Rp258.000 | Rp21.500 | Rp768.000 |

Periksa ketersediaan nama, syarat pendaftaran, pajak, biaya transaksi dan harga akhir saat membeli. Estimasi bulanan untuk domain adalah cadangan perpanjangan tahunan dibagi 12. Belum ada domain yang didaftarkan.

### Skenario pemeliharaan dengan domain .my.id

| Skenario | Rata-rata bulanan | Total tahunan |
|---|---:|---:|
| Pengembangan lokal dengan data uji dan alat yang sudah dimiliki | Rp0 | Rp0 |
| Produksi Free dengan perawatan mandiri | **Rp2.200** | **Rp26.400** |
| Produksi Free dan 2–4 jam jasa per bulan | Rp202.200–Rp402.200 | Rp2.426.400–Rp4.826.400 |
| Workers Paid minimum, perawatan mandiri | Rp87.200 | Rp1.046.400 |
| Workers Paid minimum dan 2–4 jam jasa per bulan | Rp287.200–Rp487.200 | Rp3.446.400–Rp5.846.400 |

- **Asumsi tenaga** · Rp100.000 per jam sebagai contoh, 2–4 jam per bulan untuk pembaruan paket, uji pemesanan, pemeriksaan akun, cadangan dan rekonsiliasi. Ini tambahan waktu untuk sistem admin dan transaksi. Biaya pembuatan yang disepakati Rp0 terpisah dari perawatan. Belum ada kontrak jasa baru.
- **Asumsi kurs** · Rp17.000/US$ untuk simulasi, bukan kurs transaksi. [Workers Paid](https://developers.cloudflare.com/workers/platform/pricing/) minimum US$5 per akun per bulan berarti Rp85.000 per bulan sebelum pajak, selisih kurs dan kelebihan kuota. Tambahkan domain tahunan sekali. Harga dan pemakaian R2 ditagih terpisah jika melebihi kuota.
- **Di luar tabel** · Internet, perangkat, waktu operator pesanan, aset berbayar, perbaikan insiden besar, fitur baru, cadangan berbayar, pajak dan biaya QRIS. Jika sudah punya domain yang sesuai, kurangi biaya pendaftaran baru dan tetap anggarkan perpanjangan domain yang ada.

### Biaya transaksi QRIS

Periksa kategori merchant yang tercatat pada penyedia QRIS. Berdasarkan [Bank Indonesia](https://www.bi.go.id/id/fungsi-utama/sistem-pembayaran/ritel/kanal-layanan/qris/default.aspx), merchant reguler Usaha Mikro dikenai MDR 0% untuk transaksi sampai Rp500.000 dan 0,3% untuk transaksi di atas Rp500.000. Untuk usaha kecil, menengah dan besar reguler tarifnya 0,7%. Tarif diterapkan per transaksi yang diproses.

Contoh satu pembayaran Rp600.000 menimbulkan MDR Rp1.800 pada kategori mikro reguler atau Rp4.200 pada kategori kecil reguler. Kategori Dapoer Ibu17 belum diverifikasi. Laporan contoh mencatat nominal pelanggan. Cocokkan potongan dengan laporan settlement penyedia ketika menghitung hasil bersih.

### Mengendalikan biaya

- Pantau CPU per rute dan jumlah request, baris D1 yang dipindai dan ditulis, ukuran DB, operasi R2 dan menit build. Buat peringatan internal saat penggunaan mendekati 70–80% sebagai ambang evaluasi awal. Kuota dapat dibagi dengan proyek lain pada akun yang sama.
- Contoh perencanaan, 50 pesanan per hari × 30 hari × 6 KiB per pesanan sekitar 8,8 MiB per bulan. Asumsi 6 KiB mencakup baris terkait, indeks dan riwayat. Ukur ulang dari ukuran database nyata. Foto berada di R2. Kuota baris berbeda dari jumlah pesanan.
- Untuk laporan, batasi periode dan jumlah data yang dibaca. Lakukan paginasi dan pakai indeks. Gunakan cache khusus katalog terbit dan aset berversi. Jangan menjalankan Worker untuk setiap aset publik tanpa alasan.
- Jika CPU 10 ms sering terlampaui setelah optimasi, database mendekati 500 MB atau dibutuhkan pemulihan sampai 30 hari, evaluasi paket Paid. Kuota gratis yang habis bisa menyebabkan permintaan gagal. Siapkan alur WhatsApp manual dan kontak di luar website untuk gangguan penuh.

## 3. Kontrol keamanan dan pengujian

Gunakan [OWASP Top 10:2025](https://top10.owasp.org/2025/0x00_2025-Introduction/) sebagai acuan risiko. Ini syarat verifikasi sebelum rilis. Belum ada audit produksi.

| Risiko | Keputusan desain dan bukti yang dicari |
|---|---|
| A01 · Akses | Lindungi seluruh host admin termasuk API lewat Access. API memvalidasi [token Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) dengan pustaka terpelihara, memeriksa penerbit, audiens, kedaluwarsa serta identitas admin aktif untuk setiap aksi. Tolak secara bawaan. Uji sesi tanpa izin dan akun dicabut. |
| A02 · Konfigurasi | Wajib HTTPS. Pisahkan rute publik dan admin. Matikan alamat alternatif produksi [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) dan [URL preview](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) atau lindungi setara. Jangan simpan respons admin di cache bersama. |
| A03 · Rantai pasok | Simpan lockfile, gunakan `npm ci`, tinjau perubahan dependensi, notifikasi dan hasil audit. Batasi rahasia CI dan pisahkan preview dengan data fiktif. |
| A04 · Perlindungan data | Gunakan binding dan secret Worker. Jangan menaruh token di bundel klien. Batasi akses ke cadangan terenkripsi. Hindari alamat, bukti bayar dan nomor pelanggan pada alur web awal. |
| A05 · Injeksi | SQL berparameter, validasi Zod dan daftar nilai yang sah pada server. Tampilkan catatan sebagai teks. Batasi pengaturan konten agar tidak menerima HTML atau skrip bebas. Periksa parameter URL dan tujuan tautan. |
| A06 · Desain | Versi katalog, pemeriksaan ulang harga dan kuantitas di server, kunci idempotensi dan transaksi atomik. Uji nominal berubah, klik ganda, status ilegal dan pembayaran duplikat. |
| A07 · Autentikasi | Akun pemilik yang diizinkan secara eksplisit, MFA, sesi terbatas, pemulihan cadangan dan pencabutan akun. Perubahan nomor WhatsApp dan koreksi nominal membutuhkan konfirmasi serta autentikasi ulang yang masih baru. |
| A08 · Integritas | Uji konflik dua tab, jejak historis harga, transaksi merchant unik, validasi foto, aktivasi promo dan pemulihan. Pisahkan versi kode, migrasi basis data dan berkas. |
| A09 · Logging | Catat ID operasi, aktor, target, waktu dan jenis perubahan. Peringatkan kegagalan berulang, perubahan kontak, anomali pembayaran dan kegagalan cadangan. Hindari draf, catatan, token, URL chat dan data pelanggan di log. |
| A10 · Kegagalan | Uji gangguan D1, R2, login, WhatsApp dan WebGL. Gagal memeriksa akses berarti akses ditolak. Beri status penyimpanan yang jujur, sediakan ulang aman dan prosedur manual. |

### Rincian untuk pengembang

- **Pemilahan rute** · Pastikan permintaan ke jalur API masuk ke Worker sebelum aset statis melalui [aturan routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/). Pisahkan jalur aset dasbor. Shell admin tidak memuat rahasia atau data pelanggan. Lindungi semua rute admin dan periksa host dalam kode. Gunakan otorisasi di tiap handler sesuai [panduan OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
- **Browser dan API** · Batasi CORS pada origin tepat. Tolak mutasi lintas origin, gunakan token CSRF untuk mutasi berbasis cookie dan tetapkan `Cache-Control: no-store` untuk respons privat. Jangan melakukan perubahan melalui GET. Lihat [OWASP CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
- **CSP** · Uji kebijakan pelaporan terlebih dahulu. Batasi sumber lokal, izinkan hanya sumber yang diperlukan Turnstile dan alur login. Gunakan `frame-ancestors`, `nosniff` dan `Referrer-Policy: no-referrer`. Uji header untuk HTML statis dan respons Worker. Jangan menonaktifkan perlindungan karena animasi. Lihat [OWASP CSP](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html).
- **Foto** · Batasi akses pengunggah, jumlah file, dimensi, ukuran dan tipe gambar raster. Periksa isi aktual di server, tolak SVG/HTML dan nama jalur kiriman pengguna, buat nama objek baru, hapus metadata sensitif dan publikasikan hanya objek yang lolos. Uji beban pada CPU Free sebelum mengaktifkan pemrosesan gambar. Lihat [OWASP File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
- **Retensi dan transparansi** · Minta persetujuan pemilik atas lama penyimpanan permintaan tak terkonfirmasi, catatan, bukti transaksi dan audit sebelum peluncuran. Pisahkan masa simpan data operasional dari transaksi. Bersihkan catatan yang tidak lagi dibutuhkan termasuk dari salinan sesuai siklus cadangan. Perbarui FAQ privasi sebelum menyimpan permintaan nyata.

## 4. Perawatan dan pemulihan

| Waktu | Tindakan |
|---|---|
| Setiap hari operasi | Om Agus mencocokkan kode chat, antrean, pesanan selesai, DP dan pelunasan dengan catatan merchant. Periksa catatan yang tertunda. |
| Setiap rilis | Pengembang meninjau perubahan, menjalankan pemeriksaan tipe, lint, uji unit, integrasi Worker, build dan E2E di staging. Cek login, izin, header, harga, kode pesanan, status dan laporan di HP. Gunakan data uji. |
| Setiap malam dan sebelum migrasi | Jadwalkan [ekspor D1](https://developers.cloudflare.com/d1/best-practices/import-export-data/) dan salinan inkremental R2 beserta daftar objek ke media privat terpisah. Pastikan hasil terenkripsi, terbaca dan ada peringatan bila gagal. Jangan masukkan data produksi ke Git atau artefak CI umum. |
| Bulanan | Tinjau pemakaian dan tagihan, advisori, akses pengelola, hasil cadangan, performa serta pengujian alur inti. Tangani insiden penting segera. |
| Triwulanan | Pulihkan contoh ke lingkungan terpisah. Cocokkan jumlah transaksi, nominal, relasi dan foto. Ukur waktu pulih dan latih prosedur pesanan manual. |
| Sebelum masa aktif habis | Pastikan registrasi domain dan akses pemulihan dipegang usaha. Atur pengingat perpanjangan dan cek metode pembayaran. |

**Target awal yang diusulkan** · Maksimum kehilangan data 24 jam jika harus mengandalkan ekspor harian di luar akun, dengan target layanan pulih dalam 4 jam. Target ini perlu divalidasi dalam latihan dan disepakati dengan pemilik. Selama gangguan, catat permintaan lewat WhatsApp secara manual kemudian rekonsiliasi.

1. Hentikan sementara penulisan yang bermasalah. Jika akses diduga disalahgunakan, cabut sesi dan token terkait. Simpan bukti minimum yang diperlukan.
2. Jika hanya kode yang bermasalah, lakukan [rollback Worker](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) ke versi kompatibel dengan skema dan binding. Rollback kode tidak memulihkan D1 atau R2. Gunakan perubahan skema bertahap yang tetap kompatibel dengan versi sebelumnya.
3. Untuk kerusakan data, cadangkan keadaan terkini, periksa waktu terakhir yang benar, lalu evaluasi Time Travel atau pemulihan ekspor ke lingkungan terisolasi. Pastikan perubahan valid sesudah titik pemulihan dicatat untuk dimasukkan kembali. Pulihkan foto secara terpisah.
4. Cocokkan transaksi dengan laporan merchant, jumlah item, versi harga dan riwayat pesanan. Uji akses dan fungsi inti sebelum membuka kembali penulisan. Catat tindakan pencegahan dan informasikan hasil kepada pemilik.
