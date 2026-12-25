# Panduan produk, foto dan promo

Masuk ke dasbor pemilik. Di HP, ketuk **Produk** di bagian bawah. Buka **Lainnya** untuk menemukan **Media** dan **Promo**. Untuk uji coba di komputer pengembang, mulai dari [dasbor lokal](http://127.0.0.1:8787/produk) dan gunakan data fiktif.

## Menambahkan rasa

1. Buka **Produk & harga** lalu pilih **Tambah produk**. Isi nama rasa.
2. Pilih foto dari galeri atau unggah foto baru. Jika tidak ada foto, pelanggan melihat ilustrasi gelas.
3. Isi volume dalam ml dan harga per cup untuk ukuran yang dijual. Contohnya, tulis `540` dan `5.000` untuk Medium. Angka `5000` juga diterima. Kosongkan kedua kolom untuk ukuran yang tidak dijual.
4. Buka **Alamat dan urutan di menu** bila perlu. Alamat dibuat otomatis dari nama. Pilih alamat lain bila sudah dipakai. Setelah disimpan, alamat tetap sama walaupun nama berubah. Angka urutan lebih kecil tampil lebih dahulu.
5. Pilih ketersediaan sesuai tabel, lalu simpan. Tinjau perubahan yang berdampak pada menu pelanggan dan pilih **Ya, simpan**.

| Tujuan | Tersedia di toko | Aktifkan harga di menu |
|---|---|---|
| Siapkan draf atau sembunyikan sementara | Mati | Bebas |
| Terima permintaan sambil menunggu kepastian harga | Aktif | Mati |
| Jual dengan harga per ukuran | Aktif | Aktif, isi setidaknya satu ukuran |

Mematikan harga tetap menyimpan nominal dan ukuran yang sudah diisi. Pelanggan dapat meminta rasa ini jika tersedia. Jumlahnya masuk total cup. Harga tertunda tidak masuk subtotal dan ukurannya tidak dihitung sebagai Medium sampai ada kepastian.

## Mengubah harga atau menarik produk

Pilih baris rasa. Ubah data lalu periksa perbandingan sebelum menyimpan. Harga baru berlaku untuk permintaan berikutnya. Riwayat pesanan yang sudah tersimpan tetap menggunakan nilai sebelumnya. Keranjang yang masih terbuka perlu ditinjau ulang bila katalog berubah.

Gunakan **Tersedia di toko** untuk menarik sementara. Pilih **Arsipkan produk** hanya bila rasa tidak akan dijual lagi. Arsip menghilangkan produk dari menu dan daftar pengelola. Foto tetap ada di galeri. Dasbor belum mendukung pemulihan arsip.

## Mengatur foto

**Media** menampilkan foto privat dan tanda bila foto dipakai. Gunakan JPG, PNG, WebP, atau AVIF hingga 3 MiB, maksimal 2 megapiksel dan 2.048 piksel per sisi. AVIF dikonversi di perangkat sebelum dikirim. Jika browser tidak bisa membukanya, gunakan JPG, PNG atau WebP.

Pilih **Ganti foto** atau **Lepas foto** di produk atau promo, lalu simpan. Mengunggah foto sudah menambahkannya ke galeri meskipun penyuntingan dibatalkan. Foto yang dipakai, termasuk oleh draf, perlu dilepas dari semua produk dan promo sebelum bisa diarsipkan di **Media**. Foto arsip tidak lagi ditawarkan di galeri. Salinan privat dipertahankan sesuai [panduan penyimpanan](backend.md#foto).

## Menjadwalkan promo

Isi judul, pesan dan waktu mulai serta akhir dalam WIB. Draf baru diisi dengan rentang tujuh hari yang bisa diubah. Pilih foto bila diperlukan. Cek pratinjau lalu aktifkan **Tampilkan sesuai jadwal** untuk menerbitkan. Promo tampil mulai waktu awal dan berhenti tepat pada waktu akhir. Beranda menampilkan maksimal delapan promo aktif dengan waktu mulai terbaru. Harga per cup tidak berubah otomatis.

Pilih **Ubah** pada daftar promo untuk mengatur ulang jadwal, menarik promo sebagai draf, atau mengarsipkannya.

## Mengatur informasi yang dibaca pelanggan

Di HP, buka **Lainnya**. Pilih **Pengaturan** untuk mengubah nama toko, lokasi pengambilan, WhatsApp, jam buka, jam tutup dan batas pesan dalam WIB. Periksa ejaan alamat dan urutan jam. Jam tutup harus setelah jam buka. Kosongkan alamat bila pengambilan perlu disepakati.

Untuk mengganti WhatsApp, masukkan dua kali nomor yang sama dengan awalan 62 tanpa spasi. Untuk menonaktifkan tautan, kosongkan nomor dan centang konfirmasi penghapusan. Perubahan kontak memerlukan login dalam 10 menit terakhir. Bila perlu masuk kembali, simpan perubahan lain lebih dahulu dengan mempertahankan nomor saat ini.

Pilih **Ketentuan** untuk mengatur minimum Medium bagi acara atau pengantaran, ambang harga khusus, persentase DP dan batas pelunasan. Waktu persiapan mengikuti jumlah seluruh cup. Untuk 51–200 cup, kolom kosong berarti jadwal perlu dikonfirmasi. Nilai nol berarti hari yang sama. Tambahkan hingga 30 pertanyaan beserta jawaban dan penanda bila masih memerlukan konfirmasi.

Periksa **Pratinjau pelanggan** dan pilih **Tinjau perubahan**. Baca perbandingan data sebelum dan sesudah. **Kembali** mempertahankan draf. **Terbitkan** memperbarui situs. Keranjang dengan revisi lama harus ditinjau lagi saat disimpan. Pesanan yang telah tersimpan mempertahankan rincian dan aturan sebelumnya.

Bila ada versi baru di perangkat lain atau hasil penerbitan belum diketahui, salin dahulu perubahan yang perlu dipertahankan. Pilih **Muat ulang** lalu periksa data terbaru sebelum mengedit lagi. Menutup halaman atau mengakhiri sesi dapat menghapus draf.

## Bila terjadi kendala

- **Versi berbeda.** Baca perbandingan dengan data terbaru. Catat perubahan yang ingin dipertahankan sebelum memuat ulang versi tersimpan. Sistem tidak menimpa perubahan dari perangkat lain.
- **Hasil simpan belum diketahui.** Periksa daftar di tab baru atau muat ulang daftar sebelum mengulangi. Permintaan tidak dikirim ulang otomatis.
- **Sesi berakhir.** Masuk kembali dan periksa data terakhir. Formulir yang belum tersimpan tidak disimpan permanen di perangkat.

[Kontrak API dan pengujian](api-management.md) · [Pengelolaan akses](operasi-pemilik.md) · [Panduan proyek](../README.md)
