# Dapoer Ibu17 · Alur pesanan, pembayaran dan data

[Arsitektur](arsitektur.md) · [SQL referensi](model-data.sql) · [Tes lokal](../tests/model-data.test.mjs) · [Operasi](pemeliharaan.md)

## 1. Dari pilihan pelanggan ke antrean pemilik

```mermaid
sequenceDiagram
    actor C as Pelanggan
    participant U as Website
    participant A as API Worker
    participant D as D1
    participant W as WhatsApp
    actor O as Om Agus
    U->>A: Minta katalog dan kebijakan terbit
    A-->>U: Data publik dan revisi
    C->>U: Tinjau dan pilih Simpan permintaan
    U->>A: Item, kebutuhan, revisi, kunci unik dan token anti-bot
    A->>D: Minta katalog dan aturan terkini
    D-->>A: Data dan revisi aktif
    A->>A: Validasi ulang harga dan syarat
    alt Harga atau kebijakan berubah
        A-->>U: 409, tampilkan perbedaan dan minta tinjauan baru
    else Permintaan valid
        A->>D: Satu transaksi berisi pesanan, item dan riwayat
        D-->>A: Tersimpan
        A-->>U: Kode dan ringkasan, menunggu konfirmasi
        C->>W: Pilih buka lalu kirim pesan berisi kode
        W-->>O: Pesan dari pelanggan
        O->>A: Cari kode di dasbor setelah login
        A-->>O: Rincian asli dan riwayat
        O->>W: Sepakati rincian dengan pelanggan
        O->>A: Konfirmasi nominal dan tanggal kebutuhan
        A->>D: Catat status, versi dan aktor
    end
```

**Keputusan penting** · Formulir disimpan hanya ketika pelanggan memilih menyimpan. Klik WhatsApp tidak membuktikan pesan terkirim. Kode acak berfungsi untuk mencocokkan chat dengan permintaan. Tidak ada endpoint publik yang membuka detail, riwayat atau status berdasarkan kode tersebut.

**Teks yang diusulkan sebelum menyimpan**

> Kami menyimpan pilihan minuman, cara penerimaan, tanggal kebutuhan dan catatan untuk menyiapkan permintaanmu. Setelah mendapat kode, kirim kode itu lewat WhatsApp agar Om Agus bisa mengonfirmasi pesanan. Sampaikan alamat lengkap dan informasi pembayaran lewat chat.

Draf bawaan cukup memuat kode dan ringkasan singkat tanpa alamat atau catatan pribadi. Tampilkan rincian lengkap untuk diperiksa di layar. Jika aplikasi WhatsApp atau clipboard gagal, teks kode tetap bisa dipilih. Sebelum rilis, perbarui penjelasan penggunaan data pada halaman Ketentuan karena rancangan lama hanya memakai browser.

### Kasus gagal dan pengulangan

| Peristiwa | Perilaku yang diharapkan |
|---|---|
| Pelanggan menekan dua kali, atau respons hilang | Gunakan kunci idempotensi acak yang sama untuk niat pemesanan yang sama. Jika sudah tersimpan dan isi sama, kembalikan kode yang sama. Jika isi berubah dengan kunci yang sama, respons 409. |
| Pemeriksaan anti-bot kedaluwarsa | Ambil token baru dengan kunci permintaan semula. Keluarkan token sekali pakai dari perhitungan sidik data. Jangan memercayai hasil verifikasi browser. |
| Harga berubah ketika halaman masih terbuka | Tunjukkan harga terbaru dan minta pelanggan meninjau ulang. Gunakan kunci baru setelah pelanggan menyetujui perubahan. Riwayat tersimpan tidak ikut berubah. |
| Koneksi terputus | Jika hasil penyimpanan belum jelas, tampilkan “Status penyimpanan belum diketahui”. Coba ulang dengan kunci semula. Hindari membuat permintaan pengganti otomatis. |
| Server tidak tersedia | Sediakan kontak WhatsApp manual. Jelaskan bahwa catatan belum terverifikasi di sistem. Om Agus mencari permintaan yang mungkin sudah masuk sebelum mencatatnya manual. |
| Pelanggan tidak mengirim chat | Biarkan di antrean permintaan. Pemilik boleh menandainya kedaluwarsa. Jangan membuat pesanan terkonfirmasi, tagihan atau penjualan. |
| Dua halaman admin mengedit data bersamaan | Kirim versi yang dibaca. Tolak pembaruan lama dengan 409 dan tampilkan keadaan terbaru. Pembayaran dan perubahan status harus ikut batal jika pemeriksaan versi gagal. |

## 2. Kontrak API yang diusulkan

Dua host memakai satu Worker, masing-masing dengan jalur API relatif terhadap host tersebut. Gunakan daftar host dan rute yang eksplisit. Tolak API admin di domain publik sekalipun URL diketahui. Batasi ukuran badan, jumlah baris dan waktu respons. Pakai skema validasi input yang menolak properti tidak dikenal.

| Host dan metode | Rute | Batas data |
|---|---|---|
| Publik GET | `/api/storefront` | Hanya data terbit, foto, aturan, nomor publik dan versi. Cache pendek, keluarkan masa kedaluwarsa promo dari cache tepat waktu. |
| Publik GET | `/api/media/:publicId` | Hanya berkas yang sedang dipublikasikan. Tolak jalur objek dari input. Cache URL versi dengan kebijakan penarikan foto. |
| Publik POST | `/api/orders` | Kunci idempotensi dan token Turnstile. Terima pilihan, tanggal, cara, keperluan dan catatan. Server menetapkan harga, status, referensi dan waktu. |
| Admin GET | `/api/session`, `/api/dashboard` | Identitas aktif, izin serta ringkasan antrean. |
| Admin GET/POST/PATCH/DELETE | `/api/products`, `/api/products/:id`, `/api/promotions`, `/api/promotions/:id` | Varian dan foto terkait. Penghapusan produk memakai arsip agar referensi transaksi utuh. Naikkan revisi saat menerbitkan. |
| Admin POST/DELETE | `/api/media`, `/api/media/:id` | Unggahan tervalidasi, objek baru dan penghapusan aman bila tidak dipakai. |
| Admin GET/PATCH | `/api/settings`, `/api/policies` | Pengaturan publik, FAQ dan kebijakan. Perubahan nomor memerlukan verifikasi ulang dan audit. |
| Admin GET/POST | `/api/orders` | Daftar dengan paginasi dan filter atau pencatatan chat manual oleh pemilik. Input manual mengikuti aturan harga dan duplikasi yang sama. |
| Admin GET/POST | `/api/orders/:id`, `/api/orders/:id/confirm`, `/api/orders/:id/transitions` | Lihat detail, sepakati nominal atau ubah status dengan versi dan alasan. |
| Admin GET/POST | `/api/orders/:id/payments` | Lihat riwayat atau buat entri pembayaran, koreksi atau pengembalian. Tidak ada edit atau hapus penerimaan lama. |
| Admin GET | `/api/reports/sales`, `/api/reports/cashflow`, `/api/reports/balances` | Periode WIB terbatas, agregasi dan rincian bagi pemilik. Tidak ada cache bersama. |

Untuk seluruh API admin, verifikasi sesi Access dan identitas aktif. Mutasi juga memerlukan pemeriksaan origin dan CSRF. Kode respons utama adalah 201 untuk pembuatan, 200 untuk pengulangan sukses, 401/403 untuk akses, 409 untuk konflik, 422 untuk input, 429 untuk pembatasan dan 503 untuk ketidaktersediaan sementara. Jangan mengembalikan SQL, kunci atau stack trace.

## 3. Model relasional

```mermaid
erDiagram
    ADMINS ||--o{ MEDIA : mengunggah
    MEDIA o|--o{ PRODUCTS : foto
    MEDIA o|--o{ PROMOTIONS : ilustrasi
    PRODUCTS ||--o{ PRODUCT_VARIANTS : memiliki
    PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : asal
    ORDERS ||--|{ ORDER_ITEMS : berisi
    ORDERS ||--|{ ORDER_EVENTS : riwayat
    ORDERS ||--o{ PAYMENTS : menerima
    ADMINS o|--o{ ORDER_EVENTS : mencatat
    ADMINS ||--o{ PAYMENTS : memverifikasi
    ADMINS ||--o{ AUDIT_LOG : melakukan
    PAYMENTS o|--o{ PAYMENTS : mengoreksi
    SITE_SETTINGS {
      string id PK
      int catalog_version
      int policy_version
      string policies_json
    }
    ORDERS {
      string id PK
      string reference UK
      string idempotency_key UK
      string status
      int version
      int final_amount_idr
    }
    PAYMENTS {
      string id PK
      string order_id FK
      string merchant_reference UK
      int amount_idr
      int paid_at
    }
```

- `site_settings` memuat revisi publik saat ini. Simpan nomor revisi pada permintaan dan rekam perubahan terstruktur yang diperlukan untuk menelusuri keputusan. Bila perlu mereproduksi teks lama persis, tambahkan arsip revisi kebijakan sebelum peluncuran. Angka versi sendiri tidak menyimpan isi lama.
- `order_items` menyimpan salinan nama, ukuran, volume dan nominal saat diajukan. Varian yang belum pasti berharga `NULL`. Isi hasil kesepakatan pada kolom `resolved_*` terpisah. Harga dan nama di katalog saat ini tidak boleh mengubah riwayat.
- `orders` menyimpan nilai final, ongkir, penyesuaian beserta alasan, kebutuhan DP, versi dan waktu selesai. ID internal, kode publik dan kunci idempotensi mempunyai tujuan berbeda. Jangan menjadikan salah satunya kredensial.
- `order_events` menjelaskan perubahan per versi. `audit_log` mencatat aksi admin. Hindari duplikasi catatan pelanggan dalam log. `payments` menyimpan arus dana berurutan. Berkas produk berada di R2, D1 menyimpan kunci objek dan metadata.
- Waktu transaksi berupa detik UTC. Tanggal kebutuhan berupa tanggal kalender WIB. Semua nominal berupa bilangan bulat rupiah. Validasi batas aman sebelum perkalian dan penjumlahan.

### Penulisan atomik

Gunakan pernyataan berparameter dengan [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/). D1 mengelola transaksi. Jika satu pernyataan gagal, seluruh batch batal. Tidak perlu mengirim perintah transaksi manual.

1. Validasi ulang data dan identitas. Normalisasi item dengan menggabungkan kombinasi sama. Hitung sidik data dari nilai bisnis yang telah dinormalisasi. Untuk pengulangan identik, cek hasil sebelumnya sebelum memeriksa revisi katalog terkini.
2. Untuk permintaan baru, periksa revisi **di dalam operasi tulis**, misalnya lewat `INSERT … SELECT` yang hanya menghasilkan baris dari revisi yang cocok. Gunakan ID internal baru per percobaan. Kegagalan kunci asing pada item jika induk tidak dibuat harus membatalkan batch. Tangani konflik kunci unik secara terpisah dengan membaca ulang dan memeriksa isi.
3. Untuk mutasi admin, pakai ID internal dan versi berikut yang dihitung dari versi yang ditinjau. Gunakan pemeriksaan versi yang menggagalkan batch saat sudah berubah. Pembaruan yang memengaruhi nol baris bukan kesalahan SQL dengan sendirinya. Jangan meneruskan entri uang atau audit jika pembaruan prasyarat tidak berhasil.
4. Saat konfirmasi, simpan dulu ukuran dan harga yang disepakati untuk baris tertunda dalam batch yang sama. Tetapkan ongkir secara eksplisit, termasuk nol untuk pengambilan. Simpan status, waktu, versi, riwayat dan audit sebagai satu kesatuan. Setelah konfirmasi, kunci rincian dan nilai final terhadap pengeditan biasa.
5. Gunakan referensi transaksi merchant unik untuk penerimaan. Setiap aksi uang memakai ID operasi stabil saat dicoba ulang, termasuk koreksi. Cocokkan ID, aktor dan isi sebelum mengembalikan sukses ulangan. Jangan mengubah saldo dua kali.
6. D1 dan R2 tidak berbagi transaksi. Unggah objek privat dengan nama baru, pastikan valid, lalu publikasikan referensi lewat D1. Jika gagal, pertahankan foto lama dan bersihkan berkas yatim secara terjadwal. Jangan menghapus objek yang masih dirujuk versi aktif atau dibutuhkan untuk pemulihan.

Skema contoh membantu menguji kontrak. Aturan peran, izin, transisi, jam, kebijakan usaha, pencocokan ulang nilai, batas pengembalian dan pemeriksaan versi lintas operasi tetap wajib di layanan aplikasi.

## 4. Status dan pembayaran

```mermaid
stateDiagram-v2
    [*] --> requested
    requested --> confirmed
    requested --> rejected
    requested --> expired
    requested --> cancelled
    confirmed --> preparing
    preparing --> ready
    ready --> completed
    confirmed --> cancelled
    preparing --> cancelled
    ready --> cancelled
    completed --> [*]
    rejected --> [*]
    cancelled --> [*]
    expired --> [*]
```

- **Permintaan** · Periksa chat, jumlah, tanggal, ukuran, harga dan ketersediaan. Konfirmasi setelah kesepakatan dengan pelanggan. Tolak atau tutup dengan alasan jika tidak berlanjut.
- **Terkonfirmasi → diproses → siap → selesai** · Status mengikuti pemenuhan fisik. Tampilkan peringatan untuk uang muka dan tagihan terbuka. Jangan mengarang aturan blokir untuk pembayaran biasa yang belum dipastikan pemilik.
- **Pembatalan** · Memerlukan alasan. Pembatalan tidak menghapus penerimaan, otomatis mengembalikan uang atau otomatis menyatakan uang hangus. Catat pengembalian bila benar-benar terjadi. Tampilkan saldo kasus batal secara terpisah untuk rekonsiliasi.
- **Pembayaran** · Periksa transaksi merchant sebelum memasukkan referensi dan nominal. Catat `deposit` atau `settlement` positif. Catat `refund` negatif dan `adjustment` bertanda dengan alasan, pelaku dan rujukan entri lama. Koreksi tidak sama dengan transaksi pengembalian. Cegah pengembalian melebihi dana terkait.
- **DP acara** · Aturan 50% dan pelunasan paling lambat H-1. Karena dasar ongkir dan pembulatan belum pasti, minta pemilik menyetujui nominal DP dan dokumentasikan dasar kesepakatan. Jangan menghitung dari subtotal parsial.

### Definisi laporan dan contoh

| Ukuran | Aturan |
|---|---|
| Nilai pesanan selesai | Jumlah total final termasuk ongkir, sekali per pesanan pada tanggal selesai. Tidak sama dengan laba, omzet produk murni atau penerimaan kas. |
| Arus kas tercatat | Penerimaan positif, pengembalian negatif dan koreksi bertanda sesuai waktu transaksi. Belum memperhitungkan MDR dan biaya usaha. |
| Tagihan aktif | Total final dikurangi pembayaran bersih per pesanan, hanya untuk pesanan terkonfirmasi, diproses, siap atau selesai dengan saldo positif. Tampilkan selisih berlebih dan pengembalian secara terpisah. |

**Contoh.** Pesanan acara 50 Original Medium diambil sendiri, tanpa tambahan. Total disepakati Rp250.000. DP Rp125.000 pada 30 Desember, sisa Rp125.000 pada 2 Januari, pesanan selesai 3 Januari. Desember memiliki penerimaan Rp125.000 dan nilai pesanan selesai Rp0. Januari memiliki penerimaan Rp125.000, nilai pesanan selesai Rp250.000 serta saldo akhir Rp0. Jika laporan menjumlahkan transaksi melalui join mentah item dan pembayaran, satu DP dapat terhitung beberapa kali. Agregasikan dahulu per pesanan.

## 5. Verifikasi sebelum rilis

Jalankan dari folder proyek dengan Node.js 24. Uji model memakai SQLite lokal dalam memori tanpa akses akun Cloudflare.

```sh
node --test tests/model-data.test.mjs
node --test tests/prototype-order.test.mjs
```

- **Regresi dari prototipe** · Pertahankan Rp31.000 untuk 2 Original Medium + 3 Hijau Besar, jumlah 49/50/51/200/201, harga tertunda dan jam WIB. [Tes domain](../web/tests/unit/orders.test.ts) memeriksa penolakan tanggal kalender yang mustahil.
- **Integrasi** · Jalankan ulang terhadap lingkungan Worker/D1 pengujian. Uji revisi berubah di antara baca dan tulis, dua permintaan bersamaan, konflik dua tab admin, batch gagal, penolakan akses, berkas gagal, pembatalan dan periode lintas bulan.
- **Pengalaman pelanggan** · Periksa HP nyata dan ukuran 360, 390, 768, 1280 piksel, keyboard, fokus, pembaca layar, kegagalan WebGL dan clipboard, koneksi putus dan tautan chat. Cegah pengiriman pesan nyata saat uji.
- **Penerimaan pemilik** · Om Agus mencoba mengubah harga dan foto, menerbitkan promo, mencari kode, menolak permintaan, mengonfirmasi pesanan, mencatat uang, mengubah status dan mencocokkan laporan dengan transaksi contoh.
