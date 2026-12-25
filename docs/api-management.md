# Pengelolaan katalog dan informasi toko

Lihat [panduan pemilik](produk.md), [arsitektur](arsitektur.md), [alur transaksi](transaksi.md) dan [skema permintaan](../web/src/contracts/management.ts). Semua jalur di bawah memakai host admin kecuali `GET /api/storefront` dan foto yang sudah terbit di host publik.

## Membaca dan mengubah data

Gunakan sesi pemilik. Ambil `csrfToken` dari `GET /api/session`. Untuk operasi tulis, kirim JSON dari origin admin dengan header `X-CSRF-Token`. Pertahankan versi yang dibaca saat formulir dibuka. Setelah berhasil, gunakan `id` dan `version` dari respons untuk memuat ulang data. Bila menerima HTTP 409, bandingkan perubahan dengan versi terbaru sebelum menyimpan lagi.

| Jalur | Operasi | Data |
| --- | --- | --- |
| `/api/products` | GET, POST | Daftar `products` mencakup draf. Daftar `variants` memuat pilihan yang terbit. |
| `/api/products/:id` | GET, PATCH, DELETE | PATCH menerima `version` dan kolom yang berubah. Jika `variants` dikirim, sertakan seluruh ukuran yang ingin dipertahankan. |
| `/api/promotions` | GET, POST | Setiap promo berisi `title`, `description`, `photoId`, `published`, `startsAt` dan `endsAt`. Waktu dalam detik Unix. |
| `/api/promotions/:id` | GET, PATCH, DELETE | Promo muncul saat terbit dan waktu berada dalam rentang mulai inklusif hingga akhir eksklusif. |
| `/api/settings` | GET, PATCH | Kirim profil lengkap dengan versi, nama, kontak, lokasi dan jam dalam format `HH:MM` WIB. |
| `/api/policies` | GET, PATCH | Kirim `version`, aturan lengkap `policies` dan daftar `faq`. Setiap pertanyaan memakai `question`, `answer` dan `pending`. |

DELETE menerima badan `{"version":1}` dengan nomor versi aktual. Pengarsipan melepaskan foto dari entitas dan mempertahankan riwayat pesanan. Slug produk lama tetap dicadangkan. Foto harus masih aktif saat ditautkan. Satu foto dapat tampil selama ada produk terbit atau promo aktif lain yang merujuknya.

## Contoh draf produk

Kirim ke `POST /api/products` untuk membuat draf. Nama dan angka di bawah hanya untuk pengujian lokal.

```json
{
  "name": "Minuman uji",
  "slug": "minuman-uji",
  "displayOrder": 9,
  "photoId": null,
  "published": false,
  "variants": [{ "size": "medium", "volumeMl": 540, "unitPriceIdr": 5000 }]
}
```

Gunakan `kecil`, `medium`, `besar` masing-masing paling banyak satu kali. Untuk ukuran dan harga yang belum pasti, gunakan satu varian `{"size":"pending","volumeMl":null,"unitPriceIdr":null}`. Terbitkan dengan PATCH berisi `version` dan `published: true`.

## Ketersediaan dan jeda harga

| Isian | Daftar privat | Menu pelanggan |
| --- | --- | --- |
| `published: false` | Draf beserta seluruh ukuran yang tersimpan | Tidak tampil |
| Terbit, hanya varian `pending` | Menunggu harga | Bisa diminta tanpa ukuran atau harga pasti |
| Terbit, ukuran berharga, `pricesPaused: true` | Harga dan ukuran tersimpan | Hanya satu varian `pending` |
| Terbit, ukuran berharga, `pricesPaused: false` | Harga dan ukuran aktif | Ukuran beserta harga per cup |

Terapkan migrasi `0010` sebelum memperbarui Worker. `pricesPaused` opsional dan tidak dikirim pada respons produk bila bernilai salah. Untuk menjeda, kirim `{"version":1,"pricesPaused":true}` ke PATCH produk yang punya ukuran berharga. Untuk mengaktifkan kembali, kirim `false` dengan versi terbaru. Hanya varian sementara untuk permintaan tanpa harga yang diarsipkan saat harga aktif kembali. ID ukuran yang dipertahankan tetap sama. Varian `pending` saja tidak boleh dijeda. Penulisan pesanan memeriksa revisi publik dan menolak ukuran berharga yang dijeda di tingkat database.

Alamat `slug` tetap setelah produk dibuat. Perubahan nama tidak memutus tautan pelanggan. PATCH yang mengubah alamat ditolak dengan 422. Pengarsipan tetap mencadangkan alamat tersebut. Jalankan `npm run test:workers -- tests/integration/price-visibility.test.ts` untuk memeriksa alur jeda dan pengaktifan kembali.

## Kontak dan revisi

Gunakan `published: false` untuk menarik produk sementara. DELETE mengarsipkan produk beserta varian aktif dan mempertahankan slug agar tautan lama tidak beralih ke produk lain. Pemulihan produk arsip belum tersedia lewat API.

- Mengubah nomor memerlukan sesi yang baru diautentikasi dan isian `confirmWhatsappNumber` yang sama dengan nomor baru. Gunakan angka berawalan 62. Untuk menghapus kontak, kedua nilai wajib `null`. Konfirmasi ini memeriksa isian dan sesi pemilik. Pastikan tujuan WhatsApp yang sebenarnya lewat uji manual sebelum peluncuran.
- Perubahan profil, produk terbit dan promo terbit menaikkan `catalogVersion`. Perubahan aturan atau FAQ menaikkan `policyVersion`. Sistem memeriksa keduanya saat pelanggan menyimpan. Perubahan jam mempertahankan FAQ dan sebaliknya.
- `GET /api/storefront` hanya menyertakan produk terbit, hingga delapan promo aktif, informasi publik dan revisi yang sesuai. Tampilkan isi FAQ sebagai teks. Gunakan nilai kebijakan terstruktur untuk minimum, tenggat, DP dan harga khusus.
- Jalankan `npm run test:workers -- tests/integration/management.test.ts` dari `web/` untuk menguji publikasi, konflik versi, pelestarian harga, perubahan kontak dan aturan menggunakan D1 lokal.
