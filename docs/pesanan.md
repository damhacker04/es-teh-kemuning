# Mengelola pesanan

Masuk ke [dasbor lokal](http://127.0.0.1:8787/) sebagai pemilik. Gunakan data fiktif selama pengujian. Semua jam dan tanggal operasional mengikuti WIB.

## Menemukan atau mencatat pesanan

1. Buka **Pesanan**. Salin kode lengkap dari WhatsApp, misalnya `D17-K7M4P9`, lalu pilih **Cari**. Huruf kecil juga diterima. Filter tanggal memakai jadwal pengambilan atau pengantaran. **Atur ulang** menghapus semua filter.
2. Buka baris yang sesuai. Periksa jumlah, ukuran, catatan dan tanggal. Jika ada kode, cocokkan dulu sebelum membuat pesanan manual.
3. Untuk pesanan baru tanpa kode, pilih **Pesanan baru**. Tentukan sumber, minuman, jumlah, keperluan, penerimaan dan jadwal. Gunakan **Tambah minuman** untuk varian lain. Hindari menulis nama, nomor telepon, alamat dan data pembayaran di catatan.
4. Pilih **Simpan permintaan**. Setelah tersimpan, periksa kode dan rincian sebelum mengonfirmasi.

## Menyepakati dan menyiapkan

- **Konfirmasi pesanan** membuka rincian kesepakatan. Isi ukuran dan harga varian tertunda, jadwal serta ongkir pengantaran. Untuk potongan atau tambahan harga, sertakan alasan. Harga dan aturan mengacu pada permintaan saat diterima.
- Untuk acara, periksa persentase DP. Jika ada ongkir, pilih apakah ongkir ikut dihitung. Sepakati pembulatan jika hasilnya pecahan rupiah. Centang persetujuan pelanggan hanya setelah rincian benar.
- Pilih **Mulai siapkan**, lalu **Tandai siap diambil** atau **Tandai siap diantar**. Pilih **Selesaikan pesanan** sesudah pelanggan menerima pesanan. Periksa ringkasan sebelum menyetujui tiap perubahan.
- Periksa DP dan sisa tagihan pada bagian **Pembayaran**. Perubahan status tidak mengubah catatan kas. Jika ada sisa tagihan, sistem memberi peringatan sebelum melanjutkan. Pesanan selesai masuk laporan penjualan meski masih ada sisa tagihan.
- Untuk menutup permintaan pilih **Tolak permintaan** atau **Tandai kedaluwarsa**. Pembatalan tersedia sampai tahap siap. Ketiga tindakan memerlukan alasan dan bersifat final. Dana yang sudah diterima tetap tercatat. Periksa kebutuhan pengembalian secara terpisah.

Dasbor menampilkan jumlah pesanan terjadwal, jumlah yang selesai dan kas bersih hari ini. Tanggal penyerahan yang disepakati, waktu penyelesaian dan waktu pembayaran dapat berbeda. **Jadwal hari ini** memuat hingga enam pesanan aktif terdekat. Buka **Semua pesanan hari ini** untuk daftar lengkap.

## Bila ada gangguan

- Jika harga berubah saat mengisi pesanan manual, muat ulang katalog dan periksa subtotal serta varian sebelum menyimpan kembali.
- Bila hasil penyimpanan manual belum diketahui, periksa daftar di tab lain. Jika perlu, gunakan tombol coba lagi di formulir yang sama. Tombol ini memakai kunci dan isi semula. Setelah tab ditutup atau sesi berakhir, periksa antrean sebelum mengisi ulang. Isian privat tidak disimpan permanen di browser.
- Jika status berubah di tab lain atau respons konfirmasi terputus, muat ulang rincian dan baca **Riwayat** terlebih dahulu. Salin alasan yang masih diperlukan sebelum meninggalkan formulir.

## Untuk pengembang

[Kontrak pesanan](api-orders.md) dan [API pembayaran](api-finance.md) menjelaskan penulisan terpisah. Layar pesanan membaca pembayaran dan menggabungkannya ke riwayat berdasarkan versi. Formulir pencatatan pembayaran, koreksi dan pengembalian merupakan cakupan tahap Payment Management.

Komponen ada di `web/src/ui/admin/orders/`. Aturan kesepakatan dan status dipakai bersama oleh antarmuka serta server dari `web/src/modules/orders/domain/`. Server memvalidasi ulang dan menyimpan perubahan, riwayat serta audit dalam transaksi D1. Jalankan `npm run verify` dan `npm run test:e2e` dari `web/` sesuai [petunjuk proyek](../README.md).
