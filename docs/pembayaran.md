# Mencatat pembayaran QRIS

Gunakan [halaman Pembayaran](http://127.0.0.1:8787/pembayaran) setelah masuk sebagai pemilik lokal. Selama pengujian, gunakan data fiktif. Aplikasi mencatat hasil pemeriksaan mutasi merchant secara manual. Tombol simpan tidak menagih pelanggan, memindahkan dana atau mengirim pengembalian.

## Mencari pesanan

Masukkan kode lengkap seperti `D17-K7M4P9` dan pilih **Cari**. Anda juga bisa memilih **Periksa pembayaran** dari rincian pesanan. Konfirmasikan total akhir dan ongkir terlebih dahulu jika pesanan masih berupa permintaan.

- **Riwayat QRIS** mengikuti bulan transaksi dalam WIB. Kas bersih menjumlahkan penerimaan, pengembalian dan koreksi bertanda. DP bulan lalu tetap masuk riwayat pesanan, meski pelunasan baru diterima bulan ini.
- **Perlu diperiksa** mencakup seluruh periode. Pilih **Belum lunas**, **Kelebihan bayar** atau **Dana pesanan batal** untuk membuka pesanan yang masih perlu ditindaklanjuti.

## Mencatat uang masuk

1. Pilih **Catat uang muka** untuk DP yang belum terpenuhi atau **Catat pelunasan** untuk pembayaran tagihan. Periksa jumlah yang disarankan terhadap mutasi merchant.
2. Isi rupiah yang benar-benar masuk, referensi transaksi yang unik dan waktu penerimaan dalam WIB. Jika pelanggan membayar sebagian, masukkan jumlah yang diterima. Sisa tagihan akan tetap terlihat.
3. Periksa angka di **Setelah disimpan**. Cocokkan referensi, nominal dan waktu sekali lagi. Centang verifikasi dan simpan. Pastikan transaksi terlihat dalam riwayat.
4. Bila pesanan sudah lunas dan ada transfer kedua yang benar-benar berbeda, pilih **Catat penerimaan tambahan** di rincian pembayaran. Gunakan referensi baru. Pilih penerimaan kedua itu saat mencatat pengembalian.

## Mengoreksi atau mencatat pengembalian

**Koreksi** memperbaiki catatan yang keliru. Pilih transaksi asli dan masukkan nominal sebenarnya tanpa tanda minus. Jika Rp125.000 semestinya Rp120.000, sistem mencatat selisih −Rp5.000. Jika nominal sebenarnya diperbarui lagi menjadi Rp122.000, koreksi berikutnya hanya +Rp2.000. Alasan dan waktu koreksi wajib diisi. Setiap koreksi memerlukan verifikasi login dalam 10 menit terakhir.

**Catat pengembalian** digunakan sesudah dana benar-benar dikirim kembali. Pilih penerimaan asal, isi jumlah yang dikembalikan, waktu dan alasan. Tambahkan referensi baru jika diberikan merchant. Pengembalian dapat dilakukan sebagian sampai sisa dana penerimaan habis. Untuk memperbaiki salah catat pengembalian, pilih **Koreksi** pada transaksi pengembalian itu.

Membatalkan pesanan menghentikan penagihan. Dana yang masih dipegang tetap tercatat sampai ada pengembalian atau koreksi yang sah. Menyelesaikan pesanan juga tidak membuat pembayaran otomatis.

## Saat koneksi putus atau data berubah

- Jika hasil simpan belum diketahui, pertahankan formulir dan buka riwayat di tab baru. Bila perlu, pilih **Coba lagi dengan data yang sama** pada formulir semula. Percobaan ini memakai kunci dan isi yang sama untuk mencegah pencatatan ganda.
- Jika sesi berakhir, tab ditutup, referensi bentrok atau saldo berubah, masuk kembali bila diperlukan lalu periksa riwayat sebelum melanjutkan. Formulir tidak menyimpan data merchant secara permanen di browser.
- Jika aplikasi tidak mendapat bukti waktu masuk untuk koreksi, periksa konfigurasi autentikasi bersama pengelola akses. Jangan memasukkan informasi pribadi pelanggan ke kolom alasan.

## Catatan pengembang

Menu [Laporan](laporan.md) memadukan kas QRIS dengan pengeluaran operasional. Catat pengembalian hanya di Pembayaran agar tidak dihitung dua kali.

Antarmuka di `web/src/ui/admin/payments/` menggunakan [API keuangan](api-finance.md). Pratinjau dan pencatatan memakai aturan saldo dan validasi di `web/src/modules/payments/domain/`. Server memeriksa sesi, izin, token CSRF, versi pesanan dan transaksi terkait. D1 menyimpan mutasi, peristiwa dan audit secara atomik. Tidak ada migrasi baru untuk antarmuka ini.

Sebelum rilis, uji klaim waktu login bertanda tangan `auth_time` atau `custom.auth_time` pada Cloudflare Access sesuai [panduan sesi](backend.md). Pengujian lokal menggunakan identitas simulasi. Lihat [petunjuk pemeriksaan proyek](../README.md) untuk menjalankan tes.
