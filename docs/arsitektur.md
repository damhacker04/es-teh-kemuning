# Dapoer Ibu17 · Desain sistem terpadu

**Satu rilis mencakup website pelanggan, dasbor Om Agus dan pengelolaan pesanan.** Revisi 25 Desember 2026 WIB. Dokumen ini menggantikan rancangan awal yang hanya meneruskan draf ke WhatsApp. Desain visual publik tetap mengacu pada [Figma yang disetujui](https://www.figma.com/design/nhNGEkI8siBkmHzUnLiDvr/Website-Dapoer-Ibu17?node-id=18-110).

[Alur dan model data](transaksi.md) · [Skema SQL contoh](model-data.sql) · [Stack, biaya, keamanan dan pemulihan](pemeliharaan.md)

> Desain UI/UX tersedia di Figma untuk [dasbor desktop](https://www.figma.com/design/nhNGEkI8siBkmHzUnLiDvr/Website-Dapoer-Ibu17?node-id=105-543), [dasbor HP](https://www.figma.com/design/nhNGEkI8siBkmHzUnLiDvr/Website-Dapoer-Ibu17?node-id=105-544) dan [alur pelanggan](https://www.figma.com/design/nhNGEkI8siBkmHzUnLiDvr/Website-Dapoer-Ibu17?node-id=131-498). [Panduan pengembangan](../README.md) menjelaskan fitur yang sudah berjalan dan cara menguji dua peran secara lokal. Dokumen ini memuat target rilis lengkap. Verifikasi akun asli, pengelolaan pembayaran, persetujuan informasi privasi dan uji penerimaan Om Agus masih diperlukan.

## 1. Keputusan arsitektur

Gunakan **monolit modular**. Satu repositori, satu artefak aplikasi dan satu basis data transaksi. Modul mempunyai batas yang jelas dan bisa diuji terpisah. Ini memudahkan satu pengembang menelusuri perubahan katalog hingga laporan tanpa mengoperasikan beberapa layanan mandiri.

- **Publik** · Astro menghasilkan halaman dan aset statis. Browser mengambil katalog, promo, jam dan ketentuan yang sudah terbit dari API. Perubahan Om Agus tidak memerlukan build atau akses Git. Aset gelas dan ilustrasi tetap dapat dimuat dari CDN.
- **Admin** · Antarmuka responsif pada subdomain `admin` yang dilindungi Cloudflare Access. Login Google akun yang diizinkan, MFA, lalu pemeriksaan akun aktif dan izin oleh API. Pemilik cukup menggunakan browser di HP.
- **Server** · Satu Cloudflare Worker menjalankan API TypeScript untuk kedua antarmuka. Server menentukan harga, status, dan hak akses. Hanya server yang mengakses D1 dan R2 lewat binding. Hasil yang tersimpan di D1 menjadi acuan riwayat.
- **Pembayaran** · Verifikasi QRIS dilakukan pemilik berdasarkan transaksi merchant. Sistem mencatat DP, pelunasan, pengembalian aktual dan koreksi. Pesan WhatsApp dan tangkapan layar tidak berwenang mengubah status pembayaran.
- **Asumsi lingkup** · Riwayat, status dan laporan berada di dasbor admin. Pelanggan tidak perlu akun dan menerima kabar melalui WhatsApp. Promo berupa informasi terjadwal. Otomatisasi diskon, bot pesan, pembayaran otomatis dan stok waktu nyata perlu aturan tersendiri.

### Diagram konteks

```mermaid
flowchart TB
  C["Pelanggan · HP atau desktop"] --> SITE["Situs publik Astro"]
  O["Om Agus"] --> LOGIN["Cloudflare Access · Google dan MFA"]
  LOGIN --> ADMIN["Dasbor dan API pada host admin"]
  subgraph App["Satu aplikasi di Cloudflare Workers"]
    SITE -->|"Baca publik, simpan permintaan"| PUB["API publik"]
    ADMIN -->|"Sesi dan izin setiap aksi"| PRIV["API admin"]
    PUB --> CORE["Modul aplikasi dan aturan bisnis"]
    PRIV --> CORE
  end
  CORE -->|"Transaksi dan riwayat"| DB[("D1 · SQLite")]
  CORE -->|"Foto produk"| FILES[("R2 · objek privat")]
  DB -.-> BACKUP["Cadangan terenkripsi di lokasi terpisah"]
  FILES -.-> BACKUP
  SITE -->|"Sesudah kode tersimpan, klik pelanggan"| WA["WhatsApp"]
  WA -->|"Kode dan kesepakatan"| O
  QR["Mutasi QRIS merchant"] -->|"Diperiksa manual"| O
```

### Peta fitur

```text
Dapoer Ibu17
├── Pelanggan · domain utama
│   ├── /                  Beranda, delapan rasa, hero 3D, promo
│   ├── /pesan             Keranjang, rincian, tinjau dan simpan permintaan
│   │   └── Hasil          Kode, salin, buka WhatsApp, coba lagi
│   ├── /ketentuan         FAQ dan kebijakan layanan
│   └── 404                Bantuan kembali ke menu
├── Om Agus · admin.<domain> · login dan MFA
│   ├── /                  Antrean hari ini, jatuh tempo dan ringkasan
│   ├── /produk            Buat, baca, ubah, arsipkan, ukuran dan harga
│   ├── /media             Unggah, pratinjau, ganti dan hapus foto tak terpakai
│   ├── /promo             Isi, periode aktif, pratinjau dan penerbitan
│   ├── /pengaturan        Identitas, kontak, jam layanan dan lokasi
│   ├── /ketentuan         Aturan terstruktur, FAQ dan status konfirmasi
│   ├── /pesanan           Cari kode, filter tanggal, input manual, riwayat
│   │   └── /:id           Rincian, total disepakati, proses dan pembatalan
│   ├── /pembayaran        DP, pelunasan, pengembalian dan koreksi
│   └── /laporan           Pesanan selesai, arus kas dan sisa tagihan
└── Layanan internal · tidak terbuka untuk browser
    ├── D1                 Katalog, aturan, permintaan, transaksi dan audit
    └── R2                 Foto dan versi berkas
```

### Perjalanan pelanggan dan pemilik

1. Pelanggan memilih rasa. Halaman menampilkan harga yang diketahui, jumlah yang masih perlu konfirmasi serta syarat yang relevan. Isian sampai langkah tinjau tetap lokal.
2. Tampilkan data yang akan disimpan dan tombol **Simpan permintaan**. Setelah pemeriksaan server dan transaksi berhasil, tampilkan **Permintaan tercatat** beserta kode dan keterangan **Menunggu konfirmasi Om Agus**. Pisahkan tombol **Kirim kode lewat WhatsApp** dan **Salin**.
3. Jika tidak ada chat, permintaan tetap dalam antrean belum terkonfirmasi dan belum dihitung sebagai penjualan. Tanpa nomor pelanggan di situs, pemilik tidak dapat menghubungi pelanggan yang berhenti pada langkah ini. Sediakan tindakan menutup permintaan kedaluwarsa.
4. Om Agus membuka antrean, mencari kode, mencocokkan rincian, lalu menetapkan jadwal, ongkir dan harga final yang disepakati. Untuk pesanan lewat chat saja, cari dahulu sebelum input manual agar tidak tercatat dua kali.
5. Saat dana terverifikasi, Om Agus mencatat referensi, nominal dan waktu. Selama penyiapan, ia memperbarui status sampai selesai. Dasbor memisahkan penjualan dari penerimaan kas.

**Kenyamanan di HP.** Pertahankan data formulir saat ada kesalahan. Tampilkan perubahan harga lama dan baru secara berdampingan. Utamakan antrean berdasarkan tanggal kebutuhan, tombol lanjutan yang sah dan satu area konfirmasi untuk tindakan penting. Tampilkan sisa tagihan dan riwayat di detail pesanan. Beri peringatan jika data sudah berubah di perangkat lain.

## 2. Struktur kode dan Clean Architecture

Aplikasi di `web/` berada dalam repositori proyek bersama dokumentasi dan pengujian. Pohon berikut menunjukkan struktur yang dituju sepanjang pengembangan. Direktori prototipe dan acuan desain hanya tersedia di ruang kerja awal.

```text
es-teh-kemuning/
├── docs/                         Acuan sistem, biaya, skema dan prosedur
├── tests/                        Kontrak awal prototipe dan contoh data
├── design-reference/             Sumber acuan Figma
├── hero-prototype/               Prototipe yang sudah disetujui
└── web/                          Target aplikasi produksi
    ├── src/
    │   ├── pages/                Halaman Astro, termasuk shell admin
    │   ├── ui/
    │   │   ├── storefront/       Pemilih produk, keranjang dan FAQ
    │   │   ├── admin/            Daftar, formulir, detail dan laporan
    │   │   ├── hero/             Three.js dan animasi opsional
    │   │   └── shared/           Komponen, gaya, fokus dan format rupiah
    │   ├── modules/
    │   │   ├── catalog/          Produk, harga dan media
    │   │   ├── content/          Promo, informasi usaha dan ketentuan
    │   │   ├── orders/
    │   │   │   ├── domain/      cart.ts, pricing.ts, eligibility.ts, status.ts
    │   │   │   ├── application/ submit.ts, confirm.ts, transition.ts, ports.ts
    │   │   │   └── adapters/    d1-orders.ts, whatsapp-draft.ts
    │   │   ├── payments/         Setoran, koreksi dan saldo
    │   │   ├── reports/          Penjualan, arus kas dan piutang
    │   │   └── identity/         Aktor, izin dan verifikasi identitas
    │   ├── contracts/            Skema Zod publik dan admin yang terpisah
    │   ├── server/
    │   │   ├── http/             Rute publik, admin dan middleware
    │   │   ├── infrastructure/   Binding D1, R2, Access dan Turnstile
    │   │   └── bootstrap.ts      Sambungkan port dengan adaptor
    │   └── shared/               Tipe uang, waktu dan kesalahan umum
    ├── migrations/               Perubahan skema D1 berurutan
    ├── tests/                    Unit, kontrak, integrasi dan E2E
    ├── public/                   Hanya aset publik yang diaudit
    ├── astro.config.mjs
    ├── wrangler.jsonc            Konfigurasi Worker dan binding per lingkungan
    ├── tsconfig.json
    ├── package.json
    └── package-lock.json
```

Susunan `orders/` menjadi contoh bagi modul lain. Buat subfolder jika sudah ada perilaku yang perlu dipisah. Pisahkan bundel admin, pelanggan dan server. Jangan mengimpor akses basis data atau kunci layanan dari kode browser.

### Arah impor

```mermaid
flowchart LR
  UI["UI dan handler HTTP"] --> UC["Application · kasus penggunaan"]
  UC --> DM["Domain · aturan murni"]
  UC --> P["Port milik aplikasi"]
  AD["Adaptor D1, R2, Access"] --> P
  P --> DM
  B["Bootstrap server"] --> UC
  B --> AD
```

| Lapisan | Tanggung jawab dan batas |
|---|---|
| Domain | Fungsi TypeScript murni. Hitung jumlah, harga, aturan waktu dan transisi status. Terima waktu sebagai nilai. Tanpa Astro, DOM, SQL atau jaringan. |
| Application | Menjalankan satu tindakan bisnis. Contohnya `SubmitOrder` membaca katalog terbit, menjalankan aturan dan meminta satu penyimpanan atomik. |
| Port dan adaptor | Kontrak milik aplikasi, dengan implementasi D1, R2, identitas dan akses browser. Adaptor mengubah bentuk data dan kesalahan platform menjadi hasil yang dimengerti aplikasi. |
| Antarmuka | Formulir, handler API dan respons. Validasi skema, autentikasi dan pemetaan kesalahan. Harga dan izin diputuskan ulang di server. |

Browser boleh memakai fungsi domain yang sama untuk pratinjau. Hanya modul transaksi di server yang dapat mengesahkan perubahan. Laporan membaca proyeksi data. Perubahan antar modul melalui kontrak aplikasi. Uji batas impor di CI agar tidak terjadi ketergantungan melingkar.

### SOLID yang dapat diuji

| Prinsip | Penerapan | Bukti |
|---|---|---|
| S · Single Responsibility | Pisahkan kalkulasi nominal, format WhatsApp dan pencatatan pembayaran. | Perubahan kalimat draf tidak mengubah tes saldo. |
| O · Open/Closed | Varian dan nominal berasal dari katalog. Antarmuka pembayaran menerima entri terverifikasi. | Tambah rasa lewat dasbor tanpa cabang baru di rumus harga. |
| L · Liskov Substitution | Penyimpanan memori untuk uji dan adaptor D1 sama-sama menjamin pembuatan satu permintaan per kunci. | Gunakan satu suite kontrak untuk sukses, konflik dan pengulangan. |
| I · Interface Segregation | Pisahkan `PublishedCatalogReader`, `CatalogEditor`, `OrderWriter`, `PaymentLedger` dan `ReportReader`. | Halaman publik hanya memperoleh data terbit. Laporan tidak memerlukan kemampuan menulis pembayaran. |
| D · Dependency Inversion | Aplikasi menerima kontrak dan jam dari bootstrap. SQL dan SDK tinggal di adaptor. | Tanggal WIB, pembayaran ganda dan kegagalan basis data dapat diuji tanpa layanan eksternal. |

### Contoh kontrak batas transaksi

```ts
type CreateResult =
  | { kind: "created" | "replayed", reference: string }
  | { kind: "catalogChanged" | "keyConflict" }

interface OrderWriter {
  createOnce(input: ValidatedOrder, key: string): Promise<CreateResult>
}

interface ReportReader {
  sales(period: PeriodWib): Promise<readonly SalesRow[]>
  cashflow(period: PeriodWib): Promise<readonly CashRow[]>
}
```

Tipe di atas merupakan ilustrasi. `ValidatedOrder` hanya dibuat setelah pemeriksaan ulang di server. `createOnce` mencakup kepala pesanan, item dan peristiwa awal. Menyimpan ketiganya dengan tiga panggilan independen dapat meninggalkan pesanan yang tidak lengkap.

## 3. Aturan usaha dan migrasi

| Kondisi | Hasil pada layar dan draf |
|---|---|
| Original dan Hijau | Kecil 480 ml Rp3.000, Medium 540 ml Rp5.000, Besar 660 ml Rp7.000. |
| Original Kampul, Hijau Kampul, Leci, Apel, Jasmine, Blackcurrant | Bisa diminta. Ukuran dan harga menunggu konfirmasi. Masuk jumlah seluruh cup, dikecualikan dari subtotal diketahui dan hitungan Medium. Jika seluruhnya tertunda, tampilkan “Harga belum tersedia”. |
| Rasa dan ukuran sama | Gabungkan. Jumlah harus bulat 1–9.999 per kombinasi. Tolak kelebihan dengan pesan yang bisa diperbaiki. Batas ini pengaman teknis, bukan jaminan kapasitas. |
| Acara **atau** antar | Minimal 50 Medium terkonfirmasi. Acara yang diambil sendiri tetap mengikuti minimum acara. Biasa dan ambil sendiri boleh di bawah 50. |
| Jadwal menurut **semua cup** | Tepat 50 berlaku H-1. Untuk 51–200 minta konfirmasi. Mulai 201 berlaku H-7. Tolak tanggal mustahil atau lampau. Jika terlalu dekat, tampilkan peringatan untuk konfirmasi. |
| Harga khusus menurut **Medium** | Mulai 201 Medium tampilkan informasi harga khusus. Tetap hitung harga standar, tanpa diskon otomatis. |
| Informasi usaha | Stand 08.00–17.30 WIB, batas pemesanan 15.00. Tampilkan sebagai informasi. Konfirmasi ketentuan rinci sebelum membuat penolakan berdasarkan jam. |
| Pembayaran dan ongkir | QRIS setelah konfirmasi. Acara DP 50%, pelunasan paling lambat H-1. Pemilik menetapkan ongkir, tambahan dan dasar DP. Sistem menghitung ulang total dan sisa tagihan dari nilai yang disepakati. |
| Informasi terbuka | Titik Maps, batas gratis ongkir, rincian QRIS, perubahan dan pembatalan termasuk jika penjual gagal memenuhi pesanan perlu kejelasan. Pertahankan penanda pada FAQ. |

**Contoh pembeda** · 49 Original Medium + 1 Leci menghasilkan 50 cup, 49 Medium, subtotal diketahui Rp245.000. Berlaku informasi H-1. Pengantaran belum memenuhi minimum. Untuk 200 Medium + 1 Besar, informasi H-7 berlaku dan harga khusus Medium belum berlaku.

Promosi tidak mengubah harga kecuali mekanisme dan periodenya sudah disepakati. Nilai yang belum ditentukan ditampilkan sebagai informasi yang perlu dikonfirmasi. Penerbitan FAQ harus mengambil nilai terstruktur dari revisi kebijakan yang sama dengan aturan validasi.

### Halaman dan sumber acuan

| Rute produksi | Tanggung jawab | Acuan lokal |
|---|---|---|
| `/` | Pembuka 8 rasa, pengenalan, cara pesan dan informasi usaha. Tautan tiap rasa ke `/pesan?rasa=leci` dan seterusnya. Pertahankan satu pemilih rasa tanpa mengulang galeri. | [Beranda](../web/src/pages/index.astro) · Figma 18:110 dan 18:111 |
| `/pesan` | Pilih rasa, ukuran dan jumlah. Ubah keranjang, isi detail, tinjau subtotal, simpan permintaan, salin kode atau lanjut ke WhatsApp. | [Formulir](../web/src/pages/pesan.astro) · Figma 4:49 dan 4:50 |
| `/ketentuan` | Enam kelompok, 12 tanya-jawab, dengan penanda informasi yang perlu dikonfirmasi. | [Ketentuan](../web/src/pages/ketentuan.astro) · Figma 44:554 dan 44:555 |
| `404.html` | Tampilkan status HTTP 404 untuk URL asing, dengan jalan kembali ke Beranda atau formulir. | Tambahan untuk produksi |

Prototipe lokal di `hero-prototype/` adalah acuan perilaku dan visual. HTML dibuat lewat Python dan BeautifulSoup. JavaScript, CSS, Web Animations API dan Three.js lokal menjalankan interaksi. `/review`, ekspor Figma, skrip sinkronisasi, arsip, tangkapan layar dan server pratinjau tidak ikut rilis. Jangan mengedit HTML hasil generator sebagai sumber utama.

- Beranda dan formulir menggunakan katalog D1 dari [migrasi awal delapan rasa](../web/migrations/0002_catalog.sql). Pakai ID tetap dan slug unik untuk tautan. Pemetaan grafis menggunakan ID, dengan gambar biasa untuk varian baru.
- Pertahankan transisi gelas 1,4 detik, geser, jeda, keyboard dan preferensi pengurangan gerakan. Muat Three.js hanya di Beranda dan berhenti saat tidak terlihat. Tanpa WebGL, pemilih dan tautan tetap berfungsi. Tanpa JS, sediakan kontak yang telah diverifikasi.
- Jangan menyimpan harga katalog atau status bayar sebagai kebenaran di `sessionStorage`. Pulihkan hanya pilihan per tab, validasi ulang ketika katalog berubah, dan tampilkan konfirmasi revisi sebelum menyimpan.

## 4. Urutan kerja dalam satu rilis

1. Siapkan proyek, lingkungan pengujian terpisah, skema versi awal, identitas admin dan uji aturan usaha. Rancang layar admin bersama pemilik.
2. Selesaikan satu alur dari perubahan harga di admin hingga tampil di pelanggan, penyimpanan satu permintaan dan pencarian kode oleh Om Agus.
3. Lengkapi media, promo, pengaturan, FAQ, semua status, pembayaran dan laporan. Periksa pemulihan ketika jaringan terputus di tengah aksi.
4. Sambungkan visual final, uji HP dan keamanan, latihan pemulihan serta simulasi satu hari operasi bersama Om Agus. Rilis setelah ketiga kelompok fitur siap.

### Kapan perlu perubahan skala

| Gejala | Tindakan pertama |
|---|---|
| Situs lambat di HP | Ukur ukuran gambar dan JS, optimalkan cache aset berversi dan tunda 3D. |
| Katalog banyak dibaca | Cache hanya hasil publik berumur pendek, batalkan setelah terbit, cek revisi saat simpan. |
| Laporan memberatkan kasir | Gunakan indeks dan rentang UTC terikat, paginasi, lalu ringkasan harian jika perlu. |
| CPU, penyimpanan atau jumlah baris mendekati batas | Ukur pemakaian sebenarnya dan hitung biaya naik paket. Jika antrean tulis terus menghambat operasi, evaluasi basis data yang mendukung lebih banyak penulis lewat adaptor dan uji kontrak. |
| Ada cabang atau pegawai tambahan | Tentukan pembatasan data per cabang dan peran, lalu uji akses silang sebelum membuka akses baru. |
