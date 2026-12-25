# Animasi dan gelas 3D

Di [Beranda lokal](http://localhost:8787/), tekan panah, pilih titik rasa atau geser gelas secara horizontal. Buka **Susun Pesanan** saat gelas masih berputar. Formulir harus langsung memilih rasa terakhir. Tidak ada pergantian otomatis.

## Perilaku pelanggan

| Kondisi | Tampilan |
|---|---|
| Foto produk terbit | Ilustrasi tampil selama foto dimuat. Foto yang berhasil dimuat diutamakan di Beranda dan Susun Pesanan. |
| Tanpa foto atau foto gagal | Jika tersedia, Beranda menggambar gelas dengan Three.js dan WebGL 2. Formulir menggunakan ilustrasi ringan. |
| WebGL gagal, koneksi ke modul 3D terputus, atau konteks GPU hilang | Ilustrasi SVG, harga dan tautan pesan tetap tersedia. Setelah peramban memulihkan konteks, model mengikuti pilihan terakhir. |
| Penghemat data terdeteksi saat membuka halaman | Lewati unduhan Three.js dan GSAP. Foto dari katalog dan kontrol tetap tersedia. |
| Jeda manual | Beranda menetapkan tampilan akhir rasa aktif. Pemilih tetap bisa dipakai tanpa putaran. Tombol lanjut mengaktifkan kembali gerakan. |
| Kurangi gerakan di perangkat | Gunakan foto atau ilustrasi statis. Lewati gerakan di Beranda, Susun Pesanan dan Ketentuan. Perubahan preferensi berlaku tanpa memuat ulang halaman. |
| Gelas di luar layar atau tab tersembunyi | Hentikan siklus render gelas, selesaikan transisi dan hormati jeda manual saat kembali. |

## Pembagian tanggung jawab

Perubahan aplikasi berada di lapisan tampilan. Harga, ketersediaan produk, perhitungan subtotal, penyimpanan permintaan dan status pembayaran tetap mengikuti katalog serta aturan bisnis yang sudah ada.

- [Pemilih](../web/src/ui/hero/picker.ts) menangani input dan memperbarui pilihan, judul, harga serta tautan dalam satu interaksi. [Pengendali](../web/src/ui/hero/stage.ts) mengoordinasikan foto, ilustrasi, gerakan dan visibilitas. Klik beruntun menggantikan transisi sebelumnya tanpa menumpuk antrean.
- [Perhitungan gerak](../web/src/ui/hero/turn.ts) mengubah waktu menjadi sudut putar, lengkungan, perpaduan warna dan posisi. Selama 1,4 detik gelas berputar 360° dan dua [latar](../web/src/ui/hero/scenery.ts) berjarak 45° mengitari titik di bawah layar. Pada 700 ms, label dan hiasan berpindah ketika sisi belakang gelas menghadap pelanggan. Salinan visual judul lama disembunyikan dari pembaca layar.
- [Pemuatan WebGL](../web/src/ui/hero/surface.ts) mengimpor [model](../web/src/ui/hero/model.ts) saat dibutuhkan. Model memakai geometri dan tekstur lokal. Buffer dibatasi hingga 1,2 juta piksel, dengan rasio piksel maksimum 2. Gerak ringan menargetkan maksimal 24 gambar per detik dan interaksi hingga 60, tergantung perangkat. Geometri, material dan tekstur dilepas saat tampilan 3D ditutup permanen.
- [Dekorasi Beranda](../web/src/ui/hero/story-motion.ts) memuat GSAP ketika ilustrasi masuk layar. [Transisi halaman](../web/src/ui/storefront/page-motion.css) memakai CSS di halaman tujuan. Navigasi tetap menggunakan tautan biasa.
- [Gerakan formulir](../web/src/ui/storefront/order-motion.ts) menggunakan Web Animations API dan CSS untuk perubahan rasa, ukuran, jumlah, subtotal dan penambahan ke keranjang. Saat berpindah ke tinjauan atau selesai, animasi sebelumnya dibersihkan. Tidak ada penyimpanan yang menunggu animasi selesai.

## Menambahkan rasa

Terbitkan produk dan variannya di dasbor. Pilihan baru otomatis memakai nama, harga dan foto dari API toko. Rasa tanpa tema khusus mendapat tema dasar. Untuk membuat tema khusus, gunakan slug yang sama pada [palet](../web/src/ui/hero/scenery.ts), [motif](../web/src/ui/hero/Scenery.astro), [warna dekorasi](../web/src/ui/hero/hero.css) dan [pratinjau formulir](../web/src/ui/storefront/order-picker.css). Tambahkan hiasan 3D bila diperlukan di [cup-garnish.ts](../web/src/ui/hero/cup-garnish.ts). Jangan menyalin harga ke berkas visual.

## Verifikasi

Dari direktori `web/`, jalankan `npm run verify`, lalu `npm run test:e2e`. Untuk mengulangi pemeriksaan khusus setelah build, gunakan `npm test -- tests/unit/hero-turn.test.ts` dan `npm run test:e2e -- tests/e2e/hero-motion.spec.ts tests/e2e/order-animation.spec.ts`. Tes WebGL memakai SwiftShader dan menguji hilangnya konteks, pemulihan, pembatasan piksel serta perubahan ukuran.

Sebelum peluncuran, periksa di HP Android dan iPhone fisik. Coba jaringan lambat, geser sambil menggulir, ubah orientasi, beralih tab, aktifkan kurangi gerakan dan buka formulir di tengah putaran. Pastikan pilihan, jumlah cup dan subtotal tetap sesuai. Periksa juga foto dan ilustrasi kemasan bersama pemilik.
