# Website pelanggan Dapoer Ibu17

Gunakan data fiktif selama pengujian. [Jalankan aplikasi lokal](../README.md#menjalankan-aplikasi-di-komputer-sendiri) dan buka pelanggan lewat `localhost`. Alamat `127.0.0.1` khusus dasbor pemilik.

## Coba dari Beranda sampai dasbor

1. Di [Beranda](http://localhost:8787/), pilih rasa dengan panah, titik, tombol arah keyboard atau geser gelas. Tekan **Pesan** di HP atau **Susun Pesanan** di desktop. Nama rasa pada tautan mengikuti pilihan terakhir.
2. Di [Susun Pesanan](http://localhost:8787/pesan?rasa=hijau), coba Hijau Medium 50 cup. Tekan **Tambah ke pesanan**, lalu **Lihat pesananmu**. Dengan katalog awal, subtotalnya Rp250.000. Ubah kuantitas, hapus pilihan atau tambah rasa lain bila perlu.
3. Pilih keperluan dan cara menerima. Isi tanggal sesuai kalender WIB. Catatan bersifat opsional. Sampaikan alamat lengkap dan rincian pembayaran hanya melalui chat.
4. Tekan **Periksa pesanan**. Baca jumlah cup, subtotal yang sudah diketahui, harga yang masih tertunda, peringatan jadwal, biaya tambahan dan data yang akan disimpan. Kembali dengan **Ubah pilihan** jika ada yang perlu diperbaiki.
5. **Simpan permintaan** mencatat permintaan ke server. Setelah muncul **Permintaan tercatat**, simpan kodenya. Periksa kode yang sama di [Pesanan](http://127.0.0.1:8787/pesanan) sebagai pemilik lokal. Status masih menunggu konfirmasi.
6. Jika kontak terbit, **Kirim kode lewat WhatsApp** membuka draf berisi kode. Hanya pelanggan yang dapat menekan kirim di WhatsApp. **Salin kode** dan **Salin ringkasan** juga tersedia. Keduanya mengabaikan catatan pribadi. Jika penyalinan otomatis ditolak, pilih teks secara manual.

[Ketentuan](http://localhost:8787/ketentuan) memuat enam topik dasar. Informasi tambahan dan angka kebijakan mengikuti data terbit. Tanpa JavaScript, panduan umum tetap bisa dibaca dan [kontak](http://localhost:8787/kontak) bisa diperiksa. Nomor tidak ditanam dalam aplikasi. Data awal sengaja mengosongkannya. [Pengaturan toko](api-management.md) mengatur publikasi nomor melalui akun pemilik.

## Mengatur gerakan

Tekan **Jeda animasi** di dekat gelas untuk menghentikan putaran dan gerakan dekorasi di Beranda. Panah dan geser tetap berfungsi. Pilih **Lanjutkan animasi** untuk mengaktifkannya kembali. Preferensi **Kurangi gerakan** pada perangkat berlaku juga di formulir dan Ketentuan. Saat aktif, tombol jeda disembunyikan.

Jika Om Agus menerbitkan foto produk, Beranda dan formulir mengutamakan foto itu. Gelas 3D di Beranda adalah ilustrasi kemasan Es Teh Kemuning. Formulir, keranjang dan mode kurangi gerakan memakai gambar diam dari model tiap rasa. [Panduan animasi dan 3D](animasi.md) menjelaskan pemuatan, pengujian dan penambahan rasa.

## Jika proses terhenti

| Keadaan | Tindakan pelanggan |
|---|---|
| Pindah ke Ketentuan atau memuat ulang halaman | Kembali ke formulir di tab yang sama. Periksa pilihan yang dipulihkan. Isi ulang catatan jika diperlukan. |
| Harga atau ukuran berubah saat menyimpan | Tinjau perbandingan nilai lama dan baru. Hapus pilihan yang ditarik. Periksa kembali sebelum menyimpan. |
| Respons simpan hilang | Gunakan **Coba lagi** di tab yang sama. Aplikasi mengirim kunci yang sama. Jika halaman sudah dimuat ulang, masukkan lagi catatan asli. |
| Rincian berbeda atau tidak ingat catatan | Cocokkan dengan Om Agus. **Mulai permintaan baru** tidak membatalkan permintaan terdahulu. |
| Tab sudah ditutup, penyimpanan browser diblokir, atau kode hilang | Tanyakan kepada Om Agus apakah permintaan sebelumnya sudah masuk sebelum memesan kembali. |
| Foto, WebGL atau animasi tidak tersedia | Gunakan ilustrasi pengganti dan tombol pemilih rasa. Pengaturan kurangi gerakan pada perangkat juga dihormati. |

Jika muncul **Pulihkan kode pesanan**, masukkan lagi catatan yang sama, lalu pilih **Coba lagi**. Kosongkan bila sebelumnya tidak ada catatan. Pemeriksaan ini hanya mencari bukti permintaan sebelumnya. Bila bukti belum ada, periksa kembali keranjang, harga, minimum dan tanggal sebelum menyetujui penyimpanan. Bila ragu, periksa dengan Om Agus lebih dahulu.

## Catatan pengembang

- [Halaman Astro](../web/src/pages/) dan [komponen pelanggan](../web/src/ui/storefront/) mengatur tampilan. [Pemilih Beranda](../web/src/ui/hero/picker.ts) meneruskan pilihan ke [pengendali animasi](../web/src/ui/hero/stage.ts). API toko menjadi sumber nama, foto, jadwal, harga, promo dan ketentuan.
- [Perhitungan keranjang](../web/src/modules/orders/domain/quote.ts) digunakan untuk pratinjau maupun pemeriksaan server. [Penyimpanan](../web/src/modules/orders/application/submit.ts) memeriksa kunci pengulangan sebelum menilai revisi harga. Lihat [kontrak HTTP](api-orders.md).
- `sessionStorage` menampung ID varian, jumlah valid, keperluan, cara menerima, tanggal dan nomor revisi. Penanda terpisah hanya menampung UUID pengiriman yang belum pasti. Harga, catatan, token verifikasi dan kode hasil tidak masuk penyimpanan ini. Data sementara dibersihkan setelah berhasil.
- Jalankan `npm run verify`, lalu `npm run test:e2e` di direktori `web/`. [Tes pemesanan](../web/tests/e2e/order-flow.spec.ts) menyimulasikan putus koneksi setelah penyimpanan di D1 dan memeriksa tautan WhatsApp tanpa mengirim pesan. [Tes navigasi](../web/tests/e2e/storefront.spec.ts) mencakup gerakan, keyboard, FAQ dan bantuan tanpa JavaScript.

Sebelum peluncuran, periksa harga dan foto aktual bersama pemilik, tujuan WhatsApp, lokasi, kebijakan yang masih ditandai, serta alur di HP fisik dan lingkungan staging.
