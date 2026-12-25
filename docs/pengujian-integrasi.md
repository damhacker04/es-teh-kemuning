# Pengujian integrasi dan E2E

[Menjalankan proyek](../README.md) · [Pengelolaan toko](produk.md) · [Kontrol keamanan](pengujian-keamanan.md) · [Aturan transaksi](transaksi.md)

## Menjalankan ulang

Dari `web/` dengan Node.js 24, npm 11 dan Chrome di Windows, gunakan PowerShell.

```powershell
npm ci
$env:PW_CHANNEL = 'chrome'
npm run test:integration
```

Untuk Chromium bawaan Playwright, kosongkan `PW_CHANNEL` lalu jalankan `npx playwright install chromium` sebelum tes. Perintah integrasi menjalankan semua tes Worker, membangun situs dan menjalankan semua tes Playwright. Gunakan `npm run security` untuk sekaligus menjalankan audit, tes unit, pemeriksaan arsitektur, templat, berkas publik dan pemulihan.

Pengujian Worker menggunakan binding lokal terpisah. Playwright menjalankan Worker di port 8788 dengan basis data baru di `.wrangler/e2e/run-*/`. Gunakan hanya data fiktif. Satu proses browser menjalankan skenario secara berurutan karena menggunakan toko uji yang sama. Jangan menjalankan dua rangkaian browser bersamaan atau membangun ulang aplikasi di tengah tes. Server pengembangan di port 8787 boleh tetap berjalan.

Untuk menyelidiki satu alur, pilih berkasnya. Jalankan build setelah mengubah antarmuka.

```powershell
npm run test:workers -- tests/integration/workflow-reconciliation.test.ts
npm run build
npm run test:e2e -- tests/e2e/counter-journey.spec.ts tests/e2e/catalog-journey.spec.ts tests/e2e/settings-journey.spec.ts tests/e2e/recovery-journey.spec.ts --reporter=list
```

## Bukti lintas tiga fase

| Alur | Hal yang harus tetap benar | Tes |
|---|---|---|
| Beranda hingga kas dan CSV | Pelanggan dan pemilik bekerja di dua konteks browser terpisah. Pesanan 50 cup, konfirmasi, DP, persiapan, pelunasan, serah terima dan biaya dicatat lewat UI. Angka tampilan dan unduhan cocok dengan perubahan saldo dari API. | [Operasi toko](../web/tests/e2e/counter-journey.spec.ts) |
| Perubahan katalog | Harga dan volume baru memerlukan tinjauan ulang. Penarikan salah satu rasa menjaga pilihan lain. Sesudah arsip, nama, ukuran dan harga pesanan lama masih sesuai saat disimpan. | [Revisi katalog](../web/tests/e2e/catalog-journey.spec.ts) |
| Profil dan kontak | Membatalkan tinjauan mempertahankan draf. Profil baru tampil pada halaman pelanggan sesudah diterbitkan. Perubahan WhatsApp memerlukan konfirmasi. Nomor yang dihapus tidak menjadi tujuan tautan. | [Profil toko](../web/tests/e2e/settings-journey.spec.ts) |
| Ketentuan dan FAQ | Ketentuan baru membatalkan tinjauan lama tanpa mencatat pesanan. Minimum 60 cup dan DP 40% menghasilkan DP Rp120.000 dari Rp300.000, termasuk bila pemilik telah mengubah lagi aturan setelah permintaan tersimpan. | [Ketentuan](../web/tests/e2e/settings-journey.spec.ts) · [Pratinjau](../web/tests/unit/content-fields.test.ts) |
| Jaringan dan sesi | Respons hilang setelah penyimpanan tidak menggandakan permintaan. Perubahan profil dari dua tab tidak saling menimpa. Sesi yang ditutup membersihkan tampilan data privat. | [Pemulihan pesanan](../web/tests/e2e/lifecycle.spec.ts) · [Konflik penerbitan](../web/tests/e2e/settings-journey.spec.ts) · [Sesi](../web/tests/e2e/session.spec.ts) |
| Pemulihan lintas revisi | Saat minimum naik dari 50 ke 60 cup setelah koneksi putus, permintaan yang sudah tersimpan tetap dapat dipulihkan. Permintaan yang belum tersimpan wajib ditinjau ulang. Pengecekan kode tidak menulis pesanan. | [Dua kemungkinan penyimpanan](../web/tests/e2e/recovery-journey.spec.ts) · [Kontrak API](api-orders.md#memeriksa-pengiriman-lama-sesudah-revisi) |
| Mutasi lintas bulan WIB | Pesanan web selesai dan pesanan stand batal direkonsiliasi bersama. Periksa DP, sisa tagihan, refund, koreksi dan pembatalan biaya terhadap laporan serta dasbor. | [Rekonsiliasi Worker](../web/tests/integration/workflow-reconciliation.test.ts) |
| Cakupan antarmuka | Halaman pelanggan dan kesembilan tampilan pemilik dapat dibuka di dua ukuran layar. Navigasi rasa, ketersediaan foto, promo, animasi dan mode tanpa WebGL memiliki tes sendiri. | [Halaman](../web/tests/e2e/smoke.spec.ts) · [Produk](../web/tests/e2e/products.spec.ts) · [Media](../web/tests/e2e/media.spec.ts) · [Promo](../web/tests/e2e/promotions.spec.ts) · [Animasi](../web/tests/e2e/hero-motion.spec.ts) |

## Acuan angka dan isolasi data

- Skenario browser membandingkan angka sebelum dan sesudah transaksi. Satu DP Rp125.000 dan satu pelunasan Rp125.000 menghasilkan tambahan penerimaan Rp250.000. Biaya Rp37.500 mengubah kas bersih sebesar Rp212.500. Omzet bertambah saat pesanan selesai. Tanggal penerimaan dan penyelesaian dapat berbeda jika skenario melewati tengah malam WIB.
- Pada skenario Worker yang terpisah, penjualan Rp260.000 mencakup ongkir. DP dibukukan pada bulan sebelumnya. Penerimaan Rp135.000 dikurangi pengembalian Rp9.000, koreksi pengembalian Rp1.000 dan biaya aktif Rp23.000 menghasilkan kas bersih Rp102.000 pada bulan penyelesaian. Estimasi laba Rp237.000 berasal dari omzet dikurangi biaya aktif.
- Produk uji memakai identitas unik. Tes mengarsipkannya saat selesai. Profil dan ketentuan dipulihkan lewat API menggunakan versi terbaru. Nomor revisi tetap bertambah. Pengujian transaksi mengambil kode pesanan dan versi dari respons aktual.

## Membaca hasil

Setiap kegagalan perlu ditelusuri dari langkah pertama yang berbeda dengan hasil acuan. Periksa metode, status HTTP, revisi dan tanggal WIB. Playwright menyimpan tangkapan layar dan jejak kegagalan di `web/test-results/`. Gunakan hasil terbaru sebelum menjalankan ulang karena direktori ini diperbarui setiap eksekusi. Simpan jejak dan kredensial simulasi di luar repositori publik.

Konfigurasi browser memeriksa desktop 1440 × 940 dan simulasi HP sentuh 390 × 844 dengan preferensi gerak minimal. Skenario utama memakai Worker dan basis data lokal. Beberapa tes lain sengaja mengganti respons untuk memeriksa gangguan jaringan, widget atau sesi. Tes hanya memeriksa tujuan tautan WhatsApp dan mencatat data pembayaran fiktif. Pengiriman chat, mutasi uang asli, Cloudflare Access, Turnstile, pemulihan D1 dan R2 resmi serta penerimaan langsung oleh pemilik tetap mengikuti [verifikasi staging](pengujian-keamanan.md#verifikasi-tersisa-sebelum-produksi) dan UAT.
