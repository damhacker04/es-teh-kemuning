# Membaca laporan dan mencatat biaya usaha

Masuk dengan akun pemilik dan buka [Laporan](http://127.0.0.1:8787/laporan). Di HP, pilih **Laporan** pada bilah bawah. Di komputer, buka menu yang sama di sebelah kiri. Gunakan data fiktif selama pengujian lokal.

## Membaca angka

Pilih **Harian**, **Bulanan**, atau **Tahunan**. Tombol panah menggeser satu periode. Pilih **Hari ini**, **Bulan ini**, atau **Tahun ini** untuk kembali ke periode berjalan. Semua jam, tanggal dan batas periode mengikuti WIB.

| Tampilan | Cara menghitung |
| --- | --- |
| Pesanan selesai atau omzet | Jumlah harga akhir termasuk ongkir saat pesanan selesai. Satu pesanan dihitung sekali, termasuk jika pembayarannya dicicil. |
| Kas masuk | Semua DP, pelunasan dan penerimaan tambahan berdasarkan waktu uang masuk yang dicatat. |
| Total pengeluaran | Biaya operasional yang sah ditambah uang yang dikembalikan kepada pelanggan. |
| Kas bersih | Kas masuk dikurangi total pengeluaran, lalu ditambah atau dikurangi koreksi pembayaran. Angka ini menunjukkan perubahan kas selama periode pilihan. |
| Estimasi laba bersih | Omzet pesanan selesai dikurangi biaya operasional yang dicatat pada periode pilihan. |
| Sisa tagihan | Semua tagihan yang masih aktif sampai sekarang, termasuk pesanan dari periode lain. Periksa juga dana pesanan batal dan kelebihan bayar. |

**Contoh lintas bulan**

Pelanggan membayar DP Rp125.000 pada 30 Desember, melunasi Rp125.000 pada 2 Januari, lalu menerima 50 cup pada 3 Januari. Om Agus mencatat biaya bahan Rp45.000 pada 1 Januari. Jika hanya ada transaksi tersebut, omzet Januari Rp250.000, kas masuk Rp125.000, kas bersih Rp80.000 dan estimasi laba Rp205.000. DP sudah masuk ke kas Desember.

Estimasi laba memakai biaya pada tanggal dibayar. Belanja stok bisa terjadi pada bulan berbeda dari penjualannya. Nilai pajak, ongkir yang dibayar ke kurir dan biaya layanan QRIS hanya diperhitungkan bila dimasukkan. Pengembalian QRIS mengurangi kas, sementara omzet tetap mengikuti nilai akhir pesanan selesai. Periksa terpisah jika ada retur yang benar-benar mengurangi nilai penjualan. Estimasi ini belum memperhitungkan persediaan atau penyusutan aset.

## Menelusuri angka

- Grafik harian menampilkan rincian per jam, grafik bulanan per hari dan grafik tahunan per bulan. Pilih **Kas bersih & laba** untuk melihat selisihnya. Gunakan **Lebih awal** atau **Lebih baru** untuk berpindah. Skala grafik memakai nilai terbesar pada periode itu.
- Di bagian **Pesanan selesai**, buka kode pesanan untuk melihat pembayaran lintas bulan dan saldonya. Pilih **Riwayat pembayaran** untuk semua transaksi. Bagian ini menampilkan hingga sepuluh mutasi terbaru per pesanan.
- Menu [Pembayaran](pembayaran.md) menunjukkan kas QRIS sebelum biaya usaha. Dasbor harian dan menu Laporan mengurangi biaya operasional dari angka tersebut.
- **Unduh CSV** menyimpan rincian waktu beserta total periode dalam rupiah. Gunakan pemisah titik koma jika aplikasi spreadsheet meminta pilihan. Berkas tidak memuat nama, kode pesanan, catatan biaya atau referensi merchant. Simpan di perangkat yang aman.

## Mencatat biaya sekali

1. Pilih **Catat pengeluaran** di bagian atas atau di bagian **Pengeluaran operasional**.
2. Pilih bahan baku, kemasan, transportasi, gaji, utilitas, biaya layanan atau lainnya. Teh, gula dan es termasuk bahan baku. Cup serta sedotan termasuk kemasan.
3. Masukkan jumlah rupiah bulat positif, misalnya `45.000`, dan waktu pembayaran sebenarnya dalam WIB. Isi keterangan singkat seperti “Gula pasir 3 kg”. Hindari nama pegawai, rekening, dan informasi pelanggan.
4. Periksa nominal lalu pilih **Simpan pengeluaran** satu kali. Jika tanggalnya di luar periode yang dilihat, laporan mengikuti tanggal pengeluaran. Periksa **Biaya per kategori** dan kas bersih.

Pengembalian dana pelanggan sudah dicatat dalam menu Pembayaran. Jangan mencatatnya lagi sebagai biaya usaha. Jika potongan QRIS dicatat sebagai biaya layanan, catat penerimaan awal sesuai nilai kotor supaya potongan dihitung satu kali.

## Menangani salah catat dan gangguan

- Pada catatan yang salah, pilih **Batalkan catatan**, periksa waktu dan nominal, lalu isi alasan dan konfirmasi. Catatan tetap ada beserta alasannya. Sistem mengeluarkannya dari hitungan periode asal. Untuk koreksi, masukkan catatan baru dengan data yang benar. Pembatalan tidak dapat diurungkan dan tidak memindahkan uang.
- Jika status penyimpanan belum diketahui, periksa daftar dan pertahankan formulir. **Coba lagi dengan data yang sama** memakai kunci pengiriman semula. Setelah sesi berakhir atau tab tertutup, periksa riwayat sebelum mencatat ulang.
- Jika angka gagal dimuat, periksa koneksi dan pilih **Coba lagi**. Unduhan baru tersedia setelah laporan berhasil dimuat.
